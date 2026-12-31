import { randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises'
import { isAbsolute, join } from 'node:path'
import { refusalCodes } from './allowance.mjs'
import { dayOf, shiftDay, validDay } from './market-days.mjs'
import { closeTime, nextMorning, olderFigures } from './screen-rule.mjs'

// The owner's saved rules run by themselves once a trading day, each at the
// time its owner chose, over that day's closed session. It presses the page's
// own 重新筛选, so what it finds is what the button finds; no model is called and
// no unit is spent. What it tells is a fact for its owner to read: how many
// stocks a rule found, and how many came and went.

// The day's figures may be late, or the service out of reach: how long to wait before each further try, in minutes. Then the day is let go.
export const retryMinutes=[10,10,20,20,30,60,60,60]
// Later than this after its time, a rule was not run on time: DSH was closed, or the computer asleep.
const lateAfter=10*60_000
// The service takes 20 rules a minute.
const rateWait=61_000
const noClose='SCREEN_NO_CLOSE'
// No figures of that day, and nothing to tell a holiday from figures that never came.
const noFigures='SCREEN_NO_FIGURES'
// What the service says no to until its owner signs in, buys or waits for another day: trying again today does not mend it.
const stops=code=>refusalCodes.has(code)||['CLOUD_NOT_CONFIGURED','CLOUD_NOT_OFFERED','CLOUD_PLAN_REQUIRED'].includes(code)
// What a try that may be made again failed with, told by its own name when the tries run out.
const failed=code=>/^(?:CLOUD|SCREEN)_[A-Z_]{1,40}$/.test(code??'')?code:'CLOUD_UNAVAILABLE'
// Trouble of the one rule, which trying again does not mend.
const ofRule=code=>code==='SCREEN_BAD_RULE'||code==='SCREEN_NO_WATCHLIST'

const at=(day,time)=>Date.parse(day+'T'+time+':00+08:00')
const weekday=day=>{while([0,6].includes(new Date(day+'T00:00:00Z').getUTCDay()))day=shiftDay(day,-1);return day}
/** The newest time a rule was due, and the session it was due to tell of: weekdays only, for whether one was a session the service says. */
export function dueAt(time,now){
  const clock=time==='close'?closeTime:time
  let day=dayOf(now)
  if(now<at(day,clock))day=shiftDay(day,-1)
  day=weekday(day)
  return {slot:at(day,clock),session:nextMorning(time)?weekday(shiftDay(day,-1)):day}
}

const count=value=>Number.isSafeInteger(value)&&value>=0?value:0
const instant=value=>typeof value==='string'&&Number.isFinite(Date.parse(value))
const list=value=>Array.isArray(value)?value:[]
const runOf=run=>instant(run?.at)?{run:{at:run.at,...(validDay(run.session)?{session:run.session,total:count(run.total)}:{}),...(run.late===true?{late:true}:{}),...(typeof run.code==='string'?{code:run.code}:{})}}:{}
const newsOf=row=>typeof row?.id==='string'&&instant(row.at)&&validDay(row.session)
  ?[{id:row.id,at:row.at,session:row.session,total:count(row.total),...(Number.isSafeInteger(row.entered)?{entered:count(row.entered),left:count(row.left)}:{}),...(row.cut===true?{cut:true}:{}),...(row.late===true?{late:true}:{}),...(typeof row.older==='string'&&row.older?{older:row.older}:{}),...(instant(row.rule)?{rule:row.rule}:{})}]:[]
/** How far each rule has got, as far as the file is well formed. */
function stateOf(raw){
  const rules=raw?.rules!==null&&typeof raw?.rules==='object'?raw.rules:{}
  return {version:1,news:list(raw?.news).flatMap(newsOf),rules:Object.fromEntries(Object.entries(rules).filter(([,row])=>instant(row?.since)).map(([id,row])=>
    [id,{since:row.since,settled:count(row.settled),slot:count(row.slot),tries:count(row.tries),nextTry:count(row.nextTry),ran:validDay(row.ran)?row.ran:'',...(validDay(row.traded)?{traded:row.traded}:{}),...(row.late===true?{late:true}:{}),...runOf(row.run)}]))}
}

/**
 * Two small files beside screens.json: how far the runs have got (screen-auto-run.json) and what the owner has seen
 * (screen-auto-seen.json). The switch of a rule is kept with the rule, and only its owner's own action writes it.
 * @param screens             the rules: view(), and change({action:'screen_rerun',id},signal), which is the button
 * @param figures(signal)     -> the session the service screens now, 'YYYY-MM-DD', asked for anew; throws with a code
 * @param lastSession(signal) -> the newest session whose close the service has
 * @param traded(signal)      -> whether the service has a live reading of today, so that today is a session
 * @param settled()           called, and not waited for, when a rule has run for a session: what hangs on its list looks then
 */
export function createScreenAuto({directory,screens,figures,lastSession,traded,settled,clock=Date.now,wait=pause}={}){
  const usable=typeof directory==='string'&&isAbsolute(directory)
  let tail=Promise.resolve(), looking=false
  const queued=work=>{const next=tail.then(work,work);tail=next.catch(()=>{});return next}
  async function load(name){
    try{return JSON.parse(await readFile(join(directory,name+'.json'),'utf8'))}
    catch(error){if(error?.code==='ENOENT'||error instanceof SyntaxError)return undefined;throw error}
  }
  async function keep(name,value){
    await mkdir(directory,{recursive:true,mode:0o700})
    const path=join(directory,name+'.json'), temp=path+'.'+randomUUID()+'.tmp'
    try{
      await writeFile(temp,JSON.stringify(value),{flag:'wx',mode:0o600})
      await rename(temp,path)
    }finally{await unlink(temp).catch(()=>{})}
  }
  const seenUntil=async()=>{const seen=(await load('screen-auto-seen'))?.at;return instant(seen)?seen:''}
  const kept=async()=>(await screens.view())?.screens?.items
  const now=()=>new Date(clock()).toISOString()
  const asked=async work=>{try{return {value:await work()}}catch(error){return {code:error?.code??'CLOUD_UNAVAILABLE'}}}

  /** Over with until it is due again. code: why it was not run. */
  const settle=(row,code,session)=>{
    row.settled=row.slot
    if(code)row.run={at:now(),...(session?{session,total:0}:{}),code}
  }
  /** Puts a rule off for a while; past the last try it is let go with the code. */
  const later=(row,code)=>{
    if(row.tries>=retryMinutes.length)return settle(row,code)
    row.nextTry=clock()+retryMinutes[row.tries++]*60_000
  }

  async function look(signal){
    const on=(await kept())?.filter(item=>item.auto)
    if(!on?.length)return
    const state=stateOf(await load('screen-auto-run')), due=[]
    for(const {id,auto:{time,since}} of on){
      // Another time of the day begins anew, but for the session it has told of already.
      if(state.rules[id]?.since!==since)state.rules[id]={since,settled:0,slot:0,tries:0,nextTry:0,ran:state.rules[id]?.ran??''}
      const row=state.rules[id], {slot,session}=dueAt(time,clock())
      if(slot<Date.parse(since)||row.settled>=slot||row.ran>=session)continue
      if(row.slot!==slot)Object.assign(row,{slot,tries:0,nextTry:0,late:false})
      if(clock()<row.nextTry)continue
      row.late||=clock()-(row.nextTry||slot)>lateAfter
      due.push({id,row,session,since:Date.parse(since)})
    }
    if(!due.length)return
    const save=()=>keep('screen-auto-run',{...state,rules:Object.fromEntries(Object.entries(state.rules).filter(([id])=>on.some(item=>item.id===id)))})
    const {value:day,code}=await asked(()=>figures(signal))
    if(signal.aborted)return
    if(!validDay(day)){
      for(const {row} of due)if(stops(code))settle(row,code);else later(row,failed(code))
      return save()
    }
    // Asked only when the figures are of an earlier session than the one due, and then once for all.
    const today=dayOf(clock()), behind=due.filter(one=>day<one.session)
    const open=behind.some(one=>one.session===today)&&!!(await asked(()=>traded?.(signal))).value
    const closed=behind.length?(await asked(()=>lastSession(signal))).value:undefined
    if(signal.aborted)return
    const run=[]
    for(const one of due){
      const {row,session,since}=one
      if(day===session)run.push(one)
      // Its figures are gone already: those of the newer session are told at their own time.
      else if(day>session)settle(row)
      else{
        // Known on the day only, and kept for the tries that go on past midnight.
        if(session===today&&open)row.traded=session
        const held=validDay(closed)&&closed>=session||row.traded===session
        // Not known to be a session: a holiday, or figures that are late everywhere. The session before it is caught up with
        // when it was missed and closed after the switch was turned on, and the wait for this one goes on all the same.
        const missed=!held&&session!==today&&validDay(closed)&&row.ran<day&&at(day,closeTime)>=since
        if(missed)run.push({...one,missed})
        else if(row.tries<retryMinutes.length)later(row)
        else if(held)settle(row,noClose)
        // No live reading of today by now: a holiday, of which there is nothing to say.
        else if(session===today){
          if(row.ran<day&&at(day,closeTime)>=since)run.push({...one,missed:true,over:true})
          else settle(row)
        }else settle(row,noFigures,session)
      }
    }
    // Written before any is run: a state that cannot be kept would have the same rules run again every minute.
    await save()
    const told=[]
    let ran=false
    for(const {id,row,since,missed,over} of run){
      const press=()=>screens.change({action:'screen_rerun',id},AbortSignal.any([signal,AbortSignal.timeout(35_000)])).catch(()=>undefined)
      let got=await press()
      if(got?.code==='CLOUD_RATE_LIMITED'){
        await wait(rateWait,signal)
        if(!signal.aborted)got=await press()
      }
      if(signal.aborted)return
      if(got?.code==='SCREEN_NOT_FOUND')continue
      if(!got?.ok){
        if(stops(got?.code)||ofRule(got?.code))settle(row,got.code);else later(row,failed(got?.code))
        continue
      }
      const {auto,result,change,savedAt}=got.screens.items.find(item=>item.id===id)??{}
      // Turned off meanwhile, or on again for another time.
      if(Date.parse(auto?.since)!==since)continue
      // Changed while it ran, or the service went on to another session.
      if(result?.date!==day){later(row,'CLOUD_UNAVAILABLE');continue}
      const late=missed||row.late, cut=result.total>result.rows.length, older=olderFigures(result)
      if(missed&&!over)later(row);else settle(row)
      row.ran=day
      ran=true
      row.run={at:now(),session:day,total:result.total,...(late?{late:true}:{})}
      // Nothing to compare with, or a list too long to compare: the number it found is all there is to tell.
      if(auto.daily||(change?change.entered.length:result.total))
        told.push({id,session:day,total:result.total,...(change?{entered:change.entered.length,left:change.left.length}:{}),...(cut?{cut:true}:{}),...(late?{late:true}:{}),...(older?{older}:{}),...(instant(savedAt)?{rule:savedAt}:{})})
    }
    if(told.length){
      // One time for all that were due together, later than all before it and than what the owner has put away, whatever the computer's clock did.
      const stamp=new Date(Math.max(clock(),(Date.parse(state.news.at(-1)?.at??await seenUntil())||0)+1)).toISOString()
      state.news=[...state.news.filter(row=>!told.some(one=>one.id===row.id)),...told.map(one=>({...one,at:stamp}))].slice(-60)
    }
    await save()
    if(ran)try{settled?.()}catch{/* its own to mend */}
  }

  async function view(){
    if(!usable)return {ok:false,code:'DATA_NOT_CONFIGURED'}
    const [raw,seen,items]=await Promise.all([load('screen-auto-run'),seenUntil(),kept().then(items=>items??[],()=>[])])
    const {rules,news}=stateOf(raw), named=new Map(items.map(item=>[item.id,item]))
    // rule: when the rule that found it was written. One whose conditions were changed since has news of another rule.
    const unseen=news.filter(row=>row.at>seen&&named.has(row.id)&&(!row.rule||row.rule===named.get(row.id).savedAt))
    return {ok:true,auto:{runs:items.filter(item=>item.auto&&rules[item.id]?.since===item.auto.since&&rules[item.id].run).map(({id})=>({id,...rules[id].run})),
      ...(unseen.length?{news:{at:unseen.at(-1).at,rules:unseen.map(({rule:_,...row})=>({...row,name:named.get(row.id).name}))}}:{})}}
  }
  return {
    view,
    /** Looks whether a rule is due and runs it. Never rejects, and never runs beside itself. */
    async tick(signal=new AbortController().signal){
      if(!usable||looking)return
      looking=true
      try{await look(signal)}
      catch{/* the next look tries again */}
      finally{looking=false}
    },
    /** {action:'screen_auto_seen',at}: the owner has seen the news up to that time, as view() dated it. */
    async change(value){
      if(!usable)return {ok:false,code:'DATA_NOT_CONFIGURED'}
      if(value?.action!=='screen_auto_seen'||Object.keys(value).sort().join()!=='action,at'||!instant(value.at))return {ok:false,code:'INVALID_INPUT'}
      await queued(async()=>{
        // No later than the news there is, so that none to come is put away unseen.
        const newest=stateOf(await load('screen-auto-run')).news.at(-1)?.at
        if(newest===undefined)return
        const until=[new Date(value.at).toISOString(),newest].sort()[0]
        if(until>await seenUntil())await keep('screen-auto-seen',{version:1,at:until})
      })
      return view()
    },
    /** Looks every minute rather than once at the hour: a computer that slept through it wakes to a look. */
    start({first=50_000,every=60_000}={}){
      const stop=new AbortController(), look=()=>void this.tick(stop.signal)
      const soon=setTimeout(look,first), timer=setInterval(look,every)
      soon.unref();timer.unref()
      return ()=>{stop.abort();clearTimeout(soon);clearInterval(timer)}
    },
  }
}
const pause=(ms,signal)=>new Promise(done=>{
  const over=()=>{clearTimeout(timer);signal.removeEventListener('abort',over);done()}, timer=setTimeout(over,ms)
  signal.addEventListener('abort',over)
})
