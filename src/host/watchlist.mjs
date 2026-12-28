import { randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises'
import { isAbsolute, join } from 'node:path'
import { movePct } from './auto-evidence.mjs'
import { refusalOf } from './allowance.mjs'
import { dayOf, validBaoSymbol, validDay } from './market-days.mjs'

// The owner's watched stocks, and for each one what has been published since
// its last finished study. A check gathers the day's evidence the way a new
// study would and compares it with that study: reports, announcements and
// news dated after its research date, and how far the close has moved. It
// starts no study and draws no conclusion; the owner decides what to update.
export const maxWatched=30
// The kinds a check watches for, as the evidence gatherer names them.
export const watchedKinds=['fundamentals','announcements','news']
const kindOf=id=>/^(fin|notice|news)-/.exec(id)?.[1]
const clip=(text,max)=>text.length>max?text.slice(0,max-1)+'…':text
const stances=['bullish','neutral','bearish']
const refusals=['CLOUD_QUOTA_EXHAUSTED','CLOUD_AUTH_FAILED','CLOUD_DEVICE_LIMIT','CLOUD_NOT_CONFIGURED','CLOUD_UNAVAILABLE','CLOUD_RATE_LIMITED','CLOUD_BLOCKED']

/**
 * What changed for one stock since its last study.
 * @param base   {asOf, evidenceIds, spot} of that study, or undefined when there is none; spot is the session's snapshot it froze, if any
 * @param items  evidence gathered now: {id, publishedOn, summary}
 * @param bars   daily bars through today, oldest first
 * @param exRights  the ex-rights days among them, when known, so a dividend is not read as a fall
 */
export function changesSince(base,items,bars,exRights) {
  const fresh=!base?[]:(Array.isArray(items)?items:[]).filter(item=>{
    if(!kindOf(item?.id)||!validDay(item.publishedOn))return false
    // Published after the study's date, or on it without the study having had it.
    return item.publishedOn>base.asOf||item.publishedOn===base.asOf&&!base.evidenceIds.has(item.id)
    // The list already says the kind and the date; the item's own "公告（date）：" lead is dropped, and its link.
  }).map(item=>({id:item.id,kind:kindOf(item.id),date:item.publishedOn,
    text:clip(String(item.summary??'').replace(/^(?:公告|新闻)（[^）]*）：/,'').replace(/。原文：https?:\/\/\S+$/,''),160)}))
    .sort((a,b)=>b.date.localeCompare(a.date))
  let price
  const rows=Array.isArray(bars)?bars.filter(b=>validDay(b?.date)&&Number.isFinite(b.close)&&b.close>0):[]
  // A study made during a session never saw that session's close: the move is counted from the price it did see,
  // which is stated against the same previous close.
  const spot=Number.isFinite(base?.spot?.pct)&&base.spot.pct>-100?base.spot:undefined
  const start=base?rows.findLastIndex(b=>spot?b.date<base.asOf:b.date<=base.asOf):-1, from=rows[start], to=rows.at(-1)
  if(from&&to&&to.date>from.date&&(!spot||to.date>=base.asOf)){
    const move=movePct(rows,start,rows.length-1,exRights)
    price={from:spot?base.asOf:from.date,to:to.date,pct:Math.round((spot?((1+move/100)/(1+spot.pct/100)-1)*100:move)*100)/100,sessions:rows.length-1-start}
  }
  return {changed:fresh.length>0,items:fresh,...(price?{price}:{})}
}

/**
 * @param directory  private data directory; the list is watchlist.json in it
 * @param deps.resolve(query)            -> [{symbol,name}] stocks a text names
 * @param deps.history()                 -> studies, oldest first: {runId,symbol,asOf,status}
 * @param deps.read(runId)               -> a study's view: {asOf,evidence,report,outcome,mode}
 * @param deps.lastClose(symbol)         -> {date,close} of the newest session kept on this computer; asks nobody
 * @param deps.chart({symbol,asOf},signal), deps.evidence({symbol,asOf,chart,everyNews},signal), deps.cloudStatus()
 */
export function createWatchlist({directory,clock=Date.now,...deps}={}) {
  const usable=typeof directory==='string'&&isAbsolute(directory)
  const path=usable?join(directory,'watchlist.json'):undefined
  let tail=Promise.resolve()
  const queued=work=>{const next=tail.then(work,work);tail=next.catch(()=>{});return next}
  // One check at a time, beside the list's own queue: gathering takes seconds, and the page is not kept waiting for it.
  let checks=Promise.resolve()
  const inTurn=work=>{const next=checks.then(work,work);checks=next.catch(()=>{});return next}
  async function load() {
    if(!path)return {version:1,items:[]}
    try{
      const value=JSON.parse(await readFile(path,'utf8'))
      const items=Array.isArray(value?.items)?value.items.filter(item=>validBaoSymbol(item?.symbol)).slice(0,maxWatched):[]
      return {version:1,items}
    }catch(error){if(error?.code==='ENOENT'||error instanceof SyntaxError)return {version:1,items:[]};throw error}
  }
  async function save(db) {
    await mkdir(directory,{recursive:true,mode:0o700})
    const temp=path+'.'+randomUUID()+'.tmp'
    try{
      await writeFile(temp,JSON.stringify(db),{flag:'wx',mode:0o600})
      await rename(temp,path)
    }finally{await unlink(temp).catch(()=>{})}
  }
  /** The latest finished study of each stock, and whether one is under way. */
  async function studies() {
    const done=new Map(), running=new Set()
    for(const row of await deps.history?.()??[]){
      if(!validBaoSymbol(row?.symbol)||typeof row.runId!=='string')continue
      if(row.status==='completed')done.set(row.symbol,row)
      else if(['queued','starting','running','in_progress'].includes(row.status))running.add(row.symbol)
    }
    return {done,running}
  }
  async function studyOf(row) {
    if(!row)return undefined
    const view=await deps.read?.(row.runId)
    if(!view||!validDay(view.asOf))return undefined
    const stance=view.report?.proposal?.stance
    return {runId:row.runId,asOf:view.asOf,...(view.spot?{spot:view.spot}:{}),...(stances.includes(stance)?{stance}:{}),
      ...(typeof view.outcome==='string'?{outcome:view.outcome}:{}),...(typeof view.mode==='string'?{mode:view.mode}:{}),
      evidenceIds:new Set((view.evidence??[]).map(item=>item?.id))}
  }
  async function view() {
    if(!usable)return {ok:false,code:'DATA_NOT_CONFIGURED'}
    const db=await load(), {done,running}=await studies()
    let dirty=false
    const items=[]
    for(const item of db.items){
      const latest=done.get(item.symbol)
      // The stance is read once per study and kept beside the stock.
      if(latest?.runId!==item.last?.runId){
        const study=await studyOf(latest).catch(()=>undefined)
        const {evidenceIds:_,...last}=study??{}
        if(study)item.last=last;else delete item.last
        dirty=true
      }
      // A check answers "what is new since that study"; a newer study retires it.
      const check=item.check&&item.check.baseRunId===(item.last?.runId??null)?item.check:null
      const held=await Promise.resolve().then(()=>deps.lastClose?.(item.symbol)).catch(()=>undefined)
      items.push({symbol:item.symbol,name:item.name,addedAt:item.addedAt,last:item.last??null,check,...(held?{close:held}:{}),...(running.has(item.symbol)?{running:true}:{})})
    }
    if(dirty)await save(db).catch(()=>{})
    return {ok:true,watchlist:{items,max:maxWatched}}
  }
  async function add(value) {
    let symbol=value?.symbol, name
    if(typeof value?.query==='string'){
      const matches=await deps.resolve?.(value.query)??[]
      const valid=matches.filter(row=>validBaoSymbol(row?.symbol)), sure=valid.filter(row=>!row.loose)
      const known=sure.length?sure:valid
      if(!known.length)return {ok:false,code:'WATCH_UNKNOWN_STOCK'}
      if(known.length>1)return {ok:false,code:'WATCH_AMBIGUOUS',matches:known.slice(0,8).map(({symbol,name})=>({symbol,name:name??symbol}))}
      symbol=known[0].symbol;name=known[0].name
    }else if(validBaoSymbol(symbol)){
      name=(await deps.resolve?.(symbol.slice(0,6))??[]).find(row=>row?.symbol===symbol)?.name
    }else return {ok:false,code:'WATCH_UNKNOWN_STOCK'}
    const db=await load()
    if(!db.items.some(item=>item.symbol===symbol)){
      if(db.items.length>=maxWatched)return {ok:false,code:'WATCH_FULL'}
      db.items.push({symbol,name:typeof name==='string'&&name!==symbol?name:symbol,addedAt:new Date(clock()).toISOString()})
      await save(db)
    }
    return view()
  }
  async function remove(symbol) {
    const db=await load()
    const kept=db.items.filter(item=>item.symbol!==symbol)
    if(kept.length!==db.items.length)await save({...db,items:kept})
    return view()
  }
  /** after: for the check that makes itself, which must see what has come out by then. Its result says so, for only a check by hand was read by the owner. */
  async function check(symbol,signal,after) {
    const unknown={ok:false,code:'WATCH_UNKNOWN_STOCK'}
    if(!(await queued(load)).items.some(item=>item.symbol===symbol))return unknown
    const asOf=dayOf(clock()), startedAt=clock()
    const base=await studyOf((await studies()).done.get(symbol)).catch(()=>undefined)
    let chart=null, auto
    try{chart=await deps.chart?.({symbol,asOf},signal)??null}catch{/* the bars are part of what may be missing */}
    try{auto=await deps.evidence?.({symbol,asOf,chart,everyNews:true,...(after===undefined?{}:{after})},signal)}catch{auto=undefined}
    // Broken off because the Host stops, not because the time was up: that says nothing of the stock.
    if(signal?.aborted&&signal.reason?.name!=='TimeoutError')signal.throwIfAborted()
    const cloud=deps.cloudStatus?.()
    const failed=cloud?.state==='error'&&refusals.includes(cloud.code)&&
      (cloud.code==='CLOUD_NOT_CONFIGURED'||Date.parse(cloud.at)>=startedAt)?cloud.code:refusalOf(auto,cloud)
    const at=new Date(clock()).toISOString()
    const head={at,asOf,baseRunId:base?.runId??null,...(base?{baseAsOf:base.asOf}:{}),...(after===undefined?{}:{auto:true})}
    let result
    if(!auto?.items?.length)result={...head,code:failed??'WATCH_NO_DATA'}
    else{
      // A kind that could not be fetched may hide something new; the check says so.
      const missing=(auto.collection??[]).filter(step=>watchedKinds.includes(step.kind)&&step.status==='unavailable').map(step=>step.kind)
      // Those of them another try may bring; a kind the service does not offer is not one.
      const cutOff=(auto.cutOff??[]).filter(kind=>watchedKinds.includes(kind))
      result={...head,...changesSince(base,auto.items,chart?.bars,auto.exRights),...(missing.length?{missing}:{}),...(cutOff.length?{cutOff}:{}),...(failed?{code:failed}:{})}
    }
    return queued(async()=>{
      const db=await load(), item=db.items.find(item=>item.symbol===symbol)
      if(!item)return unknown
      item.check=result
      if(base){const {evidenceIds:_,...last}=base;item.last=last}
      await save(db)
      return view()
    })
  }
  return {
    configured:()=>usable,
    view:()=>queued(view),
    /** {action:'watch',symbol|query} | {action:'unwatch',symbol} | {action:'watch_check',symbol}; after is the Host's own, for the check after the close. */
    change(value,signal,{after}={}){
      const keys=value&&typeof value==='object'?Object.keys(value).sort().join():''
      if(!usable)return Promise.resolve({ok:false,code:'DATA_NOT_CONFIGURED'})
      if(value?.action==='watch'&&(keys==='action,symbol'||keys==='action,query'))return queued(()=>add(value))
      if(value?.action==='unwatch'&&keys==='action,symbol'&&validBaoSymbol(value.symbol))return queued(()=>remove(value.symbol))
      if(value?.action==='watch_check'&&keys==='action,symbol'&&validBaoSymbol(value.symbol))return inTurn(()=>check(value.symbol,signal,after))
      return Promise.resolve({ok:false,code:'INVALID_INPUT'})
    },
  }
}
export const watchActions=['watch','unwatch','watch_check']
