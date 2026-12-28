import { randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises'
import { isAbsolute, join } from 'node:path'
import { refusalCodes } from './allowance.mjs'
import { passingCodes } from './auto-evidence.mjs'
import { dayOf, shiftDay, validBaoSymbol, validDay } from './market-days.mjs'
import { watchedKinds } from './watchlist.mjs'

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
// Today's close never came: of a day known to have been a session, which the panel says, and of one with no sign of
// trading, a holiday as far as anybody knows, of which it says nothing.
const noClose='WATCH_NO_CLOSE', noSession='WATCH_NO_SESSION'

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
const instant=value=>typeof value==='string'&&Number.isFinite(Date.parse(value))
const isNews=row=>validBaoSymbol(row?.symbol)&&typeof row.name==='string'&&count(row.count)>0&&instant(row.at)&&typeof row.base==='string'
/** How far the checks have got, as far as the file is well formed. */
function stateOf(raw) {
  const run=validDay(raw?.run?.day)&&instant(raw.run.at)?raw.run:undefined
  const known=raw?.known&&typeof raw.known==='object'?raw.known:{}
  const day=value=>validDay(value)?value:''
  return {version:1,since:raw?.since,settled:day(raw?.settled),ran:day(raw?.ran),due:day(raw?.due),traded:day(raw?.traded),tries:count(raw?.tries),nextTry:count(raw?.nextTry),
    ...(run?{run:{day:run.day,at:run.at,total:count(run.total),done:run.done===true,
      checked:list(run.checked,validBaoSymbol),missed:list(run.missed,validBaoSymbol),...(typeof run.code==='string'?{code:run.code}:{})}}:{}),
    news:list(raw?.news,isNews),
    known:Object.fromEntries(Object.entries(known).filter(([symbol,row])=>validBaoSymbol(symbol)&&Array.isArray(row?.ids)))}
}

/**
 * Three small files in the private data directory, beside watchlist.json. The switch (watch-auto.json) and what the
 * owner has seen (watch-auto-seen.json) are written only by the owner's own actions, and a run writes only how far it
 * has got (watch-auto-run.json): with two DSHs on one directory, neither can turn the other's switch back on.
 * @param watchlist  the owner's list: view(), and change({action:'watch_check',symbol},signal,{after}), which is the button
 * @param lastSession(signal)  -> the newest session whose close the service has, 'YYYY-MM-DD'; costs no allowance
 * @param traded(signal)  -> whether the service has a live reading of today, so that today is a session; costs no allowance
 */
export function createWatchAuto({directory,watchlist,lastSession,traded,clock=Date.now}={}) {
  const usable=typeof directory==='string'&&isAbsolute(directory)
  let tail=Promise.resolve()
  const queued=work=>{const next=tail.then(work,work);tail=next.catch(()=>{});return next}
  let looking=false, checking=false
  async function load(name) {
    try{return JSON.parse(await readFile(join(directory,name+'.json'),'utf8'))}
    catch(error){if(error?.code==='ENOENT'||error instanceof SyntaxError)return undefined;throw error}
  }
  async function keep(name,value) {
    await mkdir(directory,{recursive:true,mode:0o700})
    const path=join(directory,name+'.json'), temp=path+'.'+randomUUID()+'.tmp'
    try{
      await writeFile(temp,JSON.stringify(value),{flag:'wx',mode:0o600})
      await rename(temp,path)
    }finally{await unlink(temp).catch(()=>{})}
  }
  /** Read from the file every time. Only a plain `true` is on. */
  async function choice() {
    const raw=await load('watch-auto')
    return {enabled:raw?.enabled===true&&instant(raw.since),since:raw?.since}
  }
  const seenUntil=async()=>{const at=(await load('watch-auto-seen'))?.at;return instant(at)?at:''}
  const save=state=>keep('watch-auto-run',state)
  const now=()=>new Date(clock()).toISOString()
  const listed=async()=>(await watchlist.view())?.watchlist?.items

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
  const blank=day=>({day,at:now(),total:0,done:false,checked:[],missed:[]})

  async function look(signal) {
    const {enabled,since}=await choice()
    if(!enabled)return
    const due=dueDay(clock()), from=Date.parse(since)
    if(checkAt(due)<from)return
    const state=stateOf(await load('watch-auto-run'))
    if(state.since!==since)Object.assign(state,{since,settled:'',due:''})
    if(state.settled>=due)return
    if(state.due!==due){state.due=due;state.tries=0;state.nextTry=0}
    if(clock()<state.nextTry)return
    let day=due
    // A run that was under way for this day knows it was a session.
    if(state.run?.day!==due||state.run.done){
      let code
      try{day=await lastSession(signal)}catch(error){day=undefined;code=error?.code}
      if(signal.aborted)return
      if(!validDay(day)){
        if(!stops(code)&&await later(state))return
        state.run=blank(due)
        return settle(state,stops(code)?code:'CLOUD_UNAVAILABLE')
      }
      // Today's close is not in yet, or today is a holiday: a live reading of today tells a session. Asked at each try
      // until there is one, for one that could not be read says nothing of the day.
      const waiting=day<due&&due===dayOf(clock())
      if(waiting&&state.traded!==due&&await Promise.resolve(traded?.(signal)).catch(()=>false))state.traded=due
      if(signal.aborted||waiting&&await later(state))return
      // Only the newest closed session is caught up with, only once, and none from before this was turned on.
      if(day>due||checkAt(day)<from||state.ran>=day){
        if(waiting)state.run=blank(due)
        return settle(state,!waiting?undefined:state.traded===due?noClose:noSession)
      }
    }
    await pass(state,day,signal)
  }

  async function pass(state,day,signal) {
    const items=await listed()
    if(!items)return
    const here=new Set(items.map(item=>item.symbol)), seen=await seenUntil()
    state.known=Object.fromEntries(Object.entries(state.known).filter(([symbol])=>here.has(symbol)))
    state.news=state.news.filter(row=>here.has(row.symbol)&&row.at>seen)
    const studied=items.filter(item=>item.last).map(item=>item.symbol)
    if(!studied.length)return settle(state)
    if(state.run?.day!==day||state.run.done)state.run=blank(day)
    const run=state.run, gone=new Set()
    run.total=studied.length
    // Written before anything is asked: a state that cannot be kept could spend the same day's allowance again and again.
    await save(state)
    const left=studied.filter(symbol=>!run.checked.includes(symbol))
      .sort((a,b)=>run.missed.includes(a)-run.missed.includes(b))
    checking=true
    let misses=0
    for(const symbol of left){
      // The switch as it is now, wherever it was pressed. Turned off and on again it begins with the next close, so this run is over.
      const wish=await choice()
      if(signal.aborted||!wish.enabled||wish.since!==state.since)return
      const item=(await listed())?.find(item=>item.symbol===symbol)
      // What a check by hand listed the owner has read. Kept before this check takes its place; what an earlier one of these left there may not have been told yet.
      if(item?.check&&!item.check.auto&&learn(state,symbol,item.check))await save(state)
      const got=item&&await watchlist.change({action:'watch_check',symbol},AbortSignal.any([signal,AbortSignal.timeout(90_000)]),{after:checkAt(day)}).catch(()=>undefined)
      if(signal.aborted)return
      if(!item||got?.ok===false){
        // Taken off the list meanwhile.
        gone.add(symbol)
        run.total--
        continue
      }
      const check=got?.watchlist.items.find(row=>row.symbol===symbol)?.check
      const fresh=check?learn(state,symbol,check):0
      if(fresh)state.news.push({symbol,name:item.name,count:fresh,base:check.baseRunId,
        // Later than all before it and than what the owner has put away, whatever the computer's clock did.
        at:new Date(Math.max(clock(),(Date.parse(state.news.at(-1)?.at??seen)||0)+1)).toISOString()})
      run.at=now()
      if(stops(check?.code)){
        state.ran=day
        return settle(state,check.code)
      }
      if(!check||passingCodes.has(check.code)||check.cutOff?.length){
        if(!run.missed.includes(symbol))run.missed.push(symbol)
        // One kind that did not come is that kind's trouble; nothing at all is the service's.
        const nothing=!check?.items||check.cutOff?.length&&check.missing?.length===watchedKinds.length
        misses=nothing?misses+1:0
        if(misses>=missesAllowed)break
      }else{
        run.checked.push(symbol)
        misses=0
      }
      await save(state)
    }
    const whole=studied.every(symbol=>gone.has(symbol)||run.checked.includes(symbol))
    if(!whole&&await later(state))return
    state.ran=day
    await settle(state,whole?undefined:'CLOUD_UNAVAILABLE')
  }

  /**
   * Adds a check's findings to those known of the stock, and says how many were not. A check lists everything since
   * the study, so a stock studied weeks ago has findings every day; only those no earlier check had are news.
   */
  function learn(state,symbol,check) {
    const base=check.baseRunId, held=state.known[symbol], had=held?.base===base?held.ids:[]
    const fresh=(check.items??[]).map(item=>item.id).filter(id=>!had.includes(id))
    state.known[symbol]={base,ids:[...had,...fresh].slice(-knownPerStock)}
    return fresh.length
  }

  /** Looks whether a check is due and makes it. Never rejects, and never runs beside itself. */
  async function tick(signal=new AbortController().signal) {
    if(!usable||looking)return
    looking=true
    try{await look(signal)}
    catch{/* the next look tries again */}
    finally{looking=checking=false}
  }
  async function view() {
    if(!usable)return {ok:false,code:'DATA_NOT_CONFIGURED'}
    const [{enabled},raw,seen,items]=await Promise.all([choice(),load('watch-auto-run'),seenUntil(),listed().then(items=>items??[])])
    const {run,news}=stateOf(raw), rows=new Map()
    // Until it is opened or put away, however many checks come after. A stock taken off the list, or studied since, has none.
    const unseen=news.filter(row=>row.at>seen&&items.some(item=>item.symbol===row.symbol&&item.last?.runId===row.base))
    for(const {symbol,name,count} of unseen)rows.set(symbol,{symbol,name,count:count+(rows.get(symbol)?.count??0)})
    return {ok:true,auto:{enabled,stocks:items.filter(item=>item.last).length,running:checking,
      ...(unseen.length?{news:{at:unseen.at(-1).at,stocks:[...rows.values()]}}:{}),
      ...(run?{run:{day:run.day,at:run.at,done:run.done,total:run.total,checked:run.checked.length,...(run.code?{code:run.code}:{})}}:{})}}
  }
  return {
    tick,view,
    /**
     * {action:'watch_auto',enabled}: turned on, it begins with the next close; what is past is checked by hand.
     * {action:'watch_auto_seen',at}: the owner has seen the news up to that time, as view() dated it.
     */
    async change(value) {
      if(!usable)return {ok:false,code:'DATA_NOT_CONFIGURED'}
      const keys=value&&typeof value==='object'?Object.keys(value).sort().join():''
      if(value?.action==='watch_auto'&&keys==='action,enabled'&&typeof value.enabled==='boolean')
        await queued(async()=>{
          const was=await choice()
          if(was.enabled!==value.enabled)await keep('watch-auto',{version:1,enabled:value.enabled,since:value.enabled?now():was.since})
        })
      else if(value?.action==='watch_auto_seen'&&keys==='action,at'&&instant(value.at))
        await queued(async()=>{
          // No later than the news there is, so that none to come is put away unseen.
          const newest=stateOf(await load('watch-auto-run')).news.at(-1)?.at
          if(newest===undefined)return
          const at=new Date(value.at).toISOString(), until=at<newest?at:newest
          if(until>await seenUntil())await keep('watch-auto-seen',{version:1,at:until})
        })
      else return {ok:false,code:'INVALID_INPUT'}
      return view()
    },
    /** Looks every minute rather than once at the hour: a computer that slept through it wakes to a look. The first waits until the app has started. */
    start({first=45_000,every=60_000,look=tick}={}) {
      const stop=new AbortController(), due=()=>void look(stop.signal)
      const soon=setTimeout(due,first), timer=setInterval(due,every)
      soon.unref();timer.unref()
      return ()=>{stop.abort();clearTimeout(soon);clearInterval(timer)}
    },
  }
}
