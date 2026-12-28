import { randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises'
import { isAbsolute, join } from 'node:path'
import { refusalCodes } from './allowance.mjs'
import { dayOf, shiftDay, validBaoSymbol, validDay } from './market-days.mjs'

// The watched stocks checked by themselves once a trading day, after the close.
// It presses the watchlist's own 检查变化 for one studied stock after another,
// so what it finds, costs and shows is what the button's check does. DSH's own
// automation tasks deliver an instruction to an agent, which is a model call,
// so the time is kept here. Off until the owner turns it on: every stock takes
// a unit of the day's allowance.

// The service starts on the day's close at 16:00 Beijing time; a quarter of an hour later it is normally in.
export const checkTime='16:15'
// The close may be late, or the service out of reach: how long to wait before each further try, in minutes. Then the day is let go.
export const retryMinutes=[10,20,30,60,60,60]
// Two stocks in a row that could not be asked about: the service is out of reach, and the rest would fail the same way.
const missesAllowed=2
const knownPerStock=500
// The service declines this installation or account, or there is none: asking on is no use today.
const stops=code=>refusalCodes.has(code)||code==='CLOUD_NOT_CONFIGURED'
// It could not be asked: what came back is not the whole answer.
const passing=new Set(['CLOUD_UNAVAILABLE','CLOUD_RATE_LIMITED'])

const checkAt=day=>Date.parse(day+'T'+checkTime+':00+08:00')
/** The newest weekday whose check time has passed. Whether it was a session, the service's own newest close says. */
export function dueDay(now) {
  let day=dayOf(now)
  if(now<checkAt(day))day=shiftDay(day,-1)
  while([0,6].includes(new Date(day+'T00:00:00Z').getUTCDay()))day=shiftDay(day,-1)
  return day
}

const list=(value,keep)=>Array.isArray(value)?value.filter(keep):[]
const count=value=>Number.isSafeInteger(value)&&value>=0?value:0
/** What the file holds, as far as it is well formed. Only a plain `true` is on. */
function stateOf(raw) {
  const run=validDay(raw?.run?.day)?raw.run:undefined
  const known=raw?.known&&typeof raw.known==='object'?raw.known:{}
  return {version:1,enabled:raw?.enabled===true&&Number.isFinite(Date.parse(raw.since)),since:raw?.since,
    settled:validDay(raw?.settled)?raw.settled:'',due:validDay(raw?.due)?raw.due:'',tries:count(raw?.tries),nextTry:count(raw?.nextTry),
    ...(run?{run:{day:run.day,at:String(run.at),total:count(run.total),done:run.done===true,
      checked:list(run.checked,validBaoSymbol),missed:list(run.missed,validBaoSymbol),
      fresh:list(run.fresh,row=>validBaoSymbol(row?.symbol)&&typeof row.name==='string'&&count(row.count)>0),
      ...(typeof run.code==='string'?{code:run.code}:{})}}:{}),
    known:Object.fromEntries(Object.entries(known).filter(([symbol,row])=>validBaoSymbol(symbol)&&Array.isArray(row?.ids)))}
}

/**
 * @param directory  private data directory; the state is watch-auto.json in it, beside watchlist.json
 * @param watchlist  the owner's list: view(), and change({action:'watch_check',symbol},signal), which is the button
 * @param lastSession(signal)  -> the newest session whose close the service has, 'YYYY-MM-DD'; costs no allowance
 */
export function createWatchAuto({directory,watchlist,lastSession,clock=Date.now}={}) {
  const usable=typeof directory==='string'&&isAbsolute(directory)
  const path=usable?join(directory,'watch-auto.json'):undefined
  let tail=Promise.resolve()
  const queued=work=>{const next=tail.then(work,work);tail=next.catch(()=>{});return next}
  // While a look is under way its own copy is the state; otherwise the file is.
  let current, looking=false, checking=false
  async function read() {
    try{return stateOf(JSON.parse(await readFile(path,'utf8')))}
    catch(error){if(error?.code==='ENOENT'||error instanceof SyntaxError)return stateOf();throw error}
  }
  async function write(state) {
    await mkdir(directory,{recursive:true,mode:0o700})
    const temp=path+'.'+randomUUID()+'.tmp'
    try{
      await writeFile(temp,JSON.stringify(state),{flag:'wx',mode:0o600})
      await rename(temp,path)
    }finally{await unlink(temp).catch(()=>{})}
  }
  const save=state=>queued(()=>write(state))
  const now=()=>new Date(clock()).toISOString()

  /** Puts the day off for a while; false when it has been put off as often as it may be. */
  async function later(state) {
    if(state.tries>=retryMinutes.length)return false
    state.nextTry=clock()+retryMinutes[state.tries++]*60_000
    await save(state)
    return true
  }
  /** The day is over with: nothing more is asked until the next one is due. */
  async function settle(state,code) {
    if(state.run&&!state.run.done){
      state.run.done=true
      if(code)state.run.code=code
    }
    state.settled=state.due
    await save(state)
  }
  const blank=day=>({day,at:now(),total:0,done:false,checked:[],missed:[],fresh:[]})

  async function look(state,signal) {
    if(!state.enabled)return
    const due=dueDay(clock()), since=Date.parse(state.since)
    if(state.settled>=due||checkAt(due)<since)return
    if(state.due!==due){state.due=due;state.tries=0;state.nextTry=0}
    if(clock()<state.nextTry)return
    let day=due
    // A run that was under way for this day knows it was a session.
    if(state.run?.day!==due||state.run.done){
      let code
      try{day=await lastSession(signal)}catch(error){day=undefined;code=error?.code}
      if(signal.aborted)return
      if(!validDay(day)){
        day=undefined
        if(!stops(code)&&await later(state))return
        state.run=blank(due)
        return settle(state,stops(code)?code:'CLOUD_UNAVAILABLE')
      }
      // Today's close is not in yet, or today is a holiday; which, only waiting tells.
      if(day<due&&due===dayOf(clock())&&await later(state))return
      // Only the newest closed session is caught up with, only once, and none from before this was turned on.
      if(day>due||checkAt(day)<since||state.run&&(state.run.day>day||state.run.day===day&&state.run.done))return settle(state)
    }
    await pass(state,day,signal)
  }

  async function pass(state,day,signal) {
    const items=(await watchlist.view())?.watchlist?.items
    if(!items)return
    const studied=items.filter(item=>item.last)
    if(!studied.length)return settle(state)
    if(state.run?.day!==day||state.run.done)state.run=blank(day)
    const run=state.run
    const gone=new Set()
    run.total=studied.length
    // Written before anything is asked: a state that cannot be kept could spend the same day's allowance again and again.
    await save(state)
    const left=studied.filter(item=>!run.checked.includes(item.symbol))
      .sort((a,b)=>run.missed.includes(a.symbol)-run.missed.includes(b.symbol))
    checking=true
    let misses=0
    for(const item of left){
      if(signal.aborted||!state.enabled)return
      const {symbol}=item
      // Checked by hand since the close: the owner has seen it.
      if(item.check&&!item.check.code&&Date.parse(item.check.at)>=checkAt(day)){
        learn(state,symbol,item.check,item.check)
        run.checked.push(symbol)
        await save(state)
        continue
      }
      const got=await watchlist.change({action:'watch_check',symbol},AbortSignal.any([signal,AbortSignal.timeout(90_000)])).catch(()=>undefined)
      if(signal.aborted)return
      if(got?.ok===false){
        // Taken off the list meanwhile.
        gone.add(symbol)
        run.total--
        continue
      }
      const check=got?.watchlist.items.find(row=>row.symbol===symbol)?.check
      const fresh=check?learn(state,symbol,check,item.check):0
      if(fresh){
        const row=run.fresh.find(row=>row.symbol===symbol)
        if(row)row.count+=fresh
        else run.fresh.push({symbol,name:item.name,count:fresh})
      }
      run.at=now()
      if(stops(check?.code))return settle(state,check.code)
      if(!check||passing.has(check.code)){
        if(!run.missed.includes(symbol))run.missed.push(symbol)
        if(++misses>=missesAllowed)break
      }else{
        run.checked.push(symbol)
        misses=0
      }
      await save(state)
    }
    if(studied.every(({symbol})=>gone.has(symbol)||run.checked.includes(symbol)))return settle(state)
    if(!await later(state))await settle(state,'CLOUD_UNAVAILABLE')
  }

  /**
   * How many of a check's findings the owner has not been told of. A check lists everything since the study, so a
   * stock studied weeks ago has findings every day; only those no earlier check of the same study had are news.
   */
  function learn(state,symbol,check,before) {
    const base=check.baseRunId, held=state.known[symbol]
    const had=new Set([...(held?.base===base?held.ids:[]),...(before?.baseRunId===base?before.items??[]:[]).map(item=>item.id)])
    const fresh=(check.items??[]).filter(item=>!had.has(item.id))
    state.known[symbol]={base,ids:[...had,...fresh.map(item=>item.id)].slice(-knownPerStock)}
    return fresh.length
  }

  /** Looks whether a check is due and makes it. Never rejects, and never runs beside itself. */
  async function tick(signal=new AbortController().signal) {
    if(!usable||looking)return
    looking=true
    try{
      const state=await queued(async()=>current=await read())
      await look(state,signal)
    }catch{/* the next look tries again */}
    finally{
      await queued(()=>{current=undefined;checking=false})
      looking=false
    }
  }
  async function view() {
    if(!usable)return {ok:false,code:'DATA_NOT_CONFIGURED'}
    const {enabled,run}=await queued(()=>current??read())
    const items=(await watchlist.view())?.watchlist?.items??[]
    return {ok:true,auto:{enabled,stocks:items.filter(item=>item.last).length,running:checking,
      ...(run?{run:{day:run.day,at:run.at,done:run.done,total:run.total,checked:run.checked.length,fresh:run.fresh,...(run.code?{code:run.code}:{})}}:{})}}
  }
  return {
    tick,view,
    /** {action:'watch_auto',enabled}. Turned on, it begins with the next close: what is past is checked by hand. */
    async change(value) {
      if(!usable)return {ok:false,code:'DATA_NOT_CONFIGURED'}
      if(value?.action!=='watch_auto'||Object.keys(value).sort().join()!=='action,enabled'||typeof value.enabled!=='boolean')return {ok:false,code:'INVALID_INPUT'}
      await queued(async()=>{
        const state=current??await read()
        if(state.enabled!==value.enabled){
          state.enabled=value.enabled
          if(value.enabled)Object.assign(state,{since:now(),settled:'',due:''})
          await write(state)
        }
      })
      return view()
    },
    /** Looks every minute rather than once at the hour: a computer that slept through it wakes to a look. The first waits until the app has started. */
    start({first=45_000,every=60_000}={}) {
      const stop=new AbortController(), look=()=>void tick(stop.signal)
      const soon=setTimeout(look,first), timer=setInterval(look,every)
      soon.unref();timer.unref()
      return ()=>{stop.abort();clearTimeout(soon);clearInterval(timer)}
    },
  }
}
