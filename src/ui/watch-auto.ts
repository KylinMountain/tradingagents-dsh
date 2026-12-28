// The watched stocks' own check after the close: what the Host keeps of it, and how the panel words it.
import {DataRefusal} from './data-api.ts'
import {checkFailure} from './watch-api.ts'

/** One stock with documents no earlier check had, and how many. */
export type AutoFresh={symbol:string;name:string;count:number}
/** at: when its last stock was checked. checked of total stocks; code: why it stopped short. */
export type AutoRun={day:string;at:string;done:boolean;total:number;checked:number;code?:string}
/** What the owner has not seen yet, from one check or several; at: when the newest of it was found. */
export type AutoNews={at:string;stocks:readonly AutoFresh[]}
/** stocks: how many of the watched have a study, so how many a check takes. */
export type WatchAuto={enabled:boolean;stocks:number;running:boolean;run?:AutoRun;news?:AutoNews}

const obj=(v:unknown):Record<string,unknown>|null=>v!==null&&typeof v==='object'&&!Array.isArray(v)?v as Record<string,unknown>:null
const instant=(v:unknown):v is string=>typeof v==='string'&&Number.isFinite(Date.parse(v))
const count=(v:unknown)=>Number.isSafeInteger(v)&&(v as number)>0?v as number:0

export function parseWatchAuto(raw:unknown):WatchAuto|null {
  const auto=obj(obj(raw)?.auto)
  if(!auto||typeof auto.enabled!=='boolean')return null
  const r=obj(auto.run)
  const run=r&&typeof r.day==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(r.day)&&instant(r.at)
    ?{day:r.day,at:r.at,done:r.done===true,total:count(r.total),checked:count(r.checked),...(typeof r.code==='string'?{code:r.code}:{})}:undefined
  const n=obj(auto.news), stocks=(Array.isArray(n?.stocks)?n.stocks:[]).flatMap(value=>{
    const row=obj(value)
    return row&&typeof row.symbol==='string'&&typeof row.name==='string'&&count(row.count)?[{symbol:row.symbol,name:row.name,count:count(row.count)}]:[]
  })
  return {enabled:auto.enabled,stocks:count(auto.stocks),running:auto.running===true,...(run?{run}:{}),...(instant(n?.at)&&stocks.length?{news:{at:n!.at as string,stocks}}:{})}
}

export function createAutoClient(request:typeof fetch=(url,options)=>fetch(url,options)) {
  async function call(action?:{action:'watch_auto';enabled:boolean}|{action:'watch_auto_seen';at:string}):Promise<WatchAuto> {
    const response=await request('/api/tradingagents/data'+(action?'':'?watchAuto=1'),{credentials:'same-origin',cache:'no-store',
      signal:AbortSignal.timeout(15_000),
      ...(action?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(action)}:{})})
    const raw=obj(await response.json().catch(()=>null)), auto=response.ok&&raw?.ok===true?parseWatchAuto(raw):null
    if(!auto)throw typeof raw?.code==='string'?new DataRefusal(raw.code):new Error('DSH 未确认这次操作。')
    return auto
  }
  return {read:()=>call(),turn:(enabled:boolean)=>call({action:'watch_auto',enabled}),
    /** at: the news on screen when it was opened or put away; what came since stays. */
    seen:(at:string)=>call({action:'watch_auto_seen',at})}
}

/** Beside the switch: when it checks, and what that takes. */
export const autoCost=(stocks:number)=>'每个交易日 16:15'+(stocks?'，占 '+stocks+' 个研究额度':'，每只研究过的股票占一个研究额度')

const beijing=(at:number)=>new Date(at+28_800_000).toISOString()
/** 今天 16:16, or 12-26 16:16. */
export function checkedAt(at:string,now=Date.now()):string {
  const then=beijing(Date.parse(at))
  return (then.slice(0,10)===beijing(now).slice(0,10)?'今天':then.slice(5,10))+' '+then.slice(11,16)
}

/** Why the last check by itself stopped short, in the words a stock's own row has for it; nothing when it did not. */
export function autoTrouble(auto:WatchAuto|undefined,now=Date.now()):string|null {
  const run=auto?.run
  if(!auto?.enabled||!run?.done||!run.code)return null
  // A close that never came, or a holiday: which, nobody has said.
  if(run.code==='WATCH_NO_CLOSE')return run.day.slice(5)+' 没有收盘数据，没有自动检查'
  return checkedAt(run.at,now)+(run.checked?' 自动检查了 '+run.checked+' / '+run.total+' 只':' 没能自动检查')+'，'+checkFailure(run.code).replace(/，没能检查$/,'')
}

/** The line above every page, for as long as the owner has not opened the list or put it away. */
export const autoAlert=(auto:WatchAuto|undefined):string|null=>auto?.news?'自选股有 '+auto.news.stocks.length+' 只出了新资料':null

const namesShown=3
/** The system's notification: names and counts, once for a check that found something, and only when that check is over. notified: the news it last told of. */
export function autoNotification(auto:WatchAuto|undefined,notified:string):{at:string;title:string;body:string}|null {
  const title=autoAlert(auto), news=auto?.news
  if(!title||!news||!auto?.run?.done||news.at<=notified)return null
  return {at:news.at,title,body:news.stocks.slice(0,namesShown).map(row=>row.name+' '+row.count+' 条').join('、')+(news.stocks.length>namesShown?'等 '+news.stocks.length+' 只':'')}
}
