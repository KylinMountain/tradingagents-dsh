// The watched stocks' own check after the close: what the Host keeps of it, and how the panel words it.
import {DataRefusal} from './data-api.ts'
import {checkFailure} from './watch-api.ts'

export type AutoFresh={symbol:string;name:string;count:number}
/** at: when its last stock was checked. checked of total stocks; code: why it stopped short. */
export type AutoRun={day:string;at:string;done:boolean;total:number;checked:number;fresh:readonly AutoFresh[];code?:string}
/** stocks: how many of the watched have a study, so how many a check takes. */
export type WatchAuto={enabled:boolean;stocks:number;running:boolean;run?:AutoRun}

const obj=(v:unknown):Record<string,unknown>|null=>v!==null&&typeof v==='object'&&!Array.isArray(v)?v as Record<string,unknown>:null
const count=(v:unknown)=>Number.isSafeInteger(v)&&(v as number)>0?v as number:0

export function parseWatchAuto(raw:unknown):WatchAuto|null {
  const auto=obj(obj(raw)?.auto)
  if(!auto||typeof auto.enabled!=='boolean')return null
  const r=obj(auto.run)
  const run=r&&typeof r.day==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(r.day)&&typeof r.at==='string'&&Number.isFinite(Date.parse(r.at))
    ?{day:r.day,at:r.at,done:r.done===true,total:count(r.total),checked:count(r.checked),
      fresh:(Array.isArray(r.fresh)?r.fresh:[]).flatMap(value=>{
        const row=obj(value)
        return row&&typeof row.symbol==='string'&&typeof row.name==='string'&&count(row.count)?[{symbol:row.symbol,name:row.name,count:count(row.count)}]:[]
      }),...(typeof r.code==='string'?{code:r.code}:{})}:undefined
  return {enabled:auto.enabled,stocks:count(auto.stocks),running:auto.running===true,...(run?{run}:{})}
}

export function createAutoClient(request:typeof fetch=(url,options)=>fetch(url,options)) {
  async function call(enabled?:boolean):Promise<WatchAuto> {
    const response=await request('/api/tradingagents/data'+(enabled===undefined?'?watchAuto=1':''),{credentials:'same-origin',cache:'no-store',
      signal:AbortSignal.timeout(15_000),
      ...(enabled===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'watch_auto',enabled})})})
    const raw=obj(await response.json().catch(()=>null)), auto=response.ok&&raw?.ok===true?parseWatchAuto(raw):null
    if(!auto)throw typeof raw?.code==='string'?new DataRefusal(raw.code):new Error('DSH 未确认这次操作。')
    return auto
  }
  return {read:()=>call(),turn:(enabled:boolean)=>call(enabled)}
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
  return checkedAt(run.at,now)+(run.checked?' 自动检查了 '+run.checked+' / '+run.total+' 只':' 没能自动检查')+'，'+checkFailure(run.code).replace(/，没能检查$/,'')
}

/** What names a check's news, so that one put away stays away and one that grew comes back. */
const markOf=(run:AutoRun)=>run.day+' '+run.fresh.reduce((sum,row)=>sum+row.count,0)
export type AutoAlert={mark:string;at:string;text:string}
/** The line above every page: which check found something new the owner has not seen. Silent while the check goes on. */
export function autoAlert(auto:WatchAuto|undefined,seen:string):AutoAlert|null {
  const run=auto?.run
  if(!run?.fresh.length||auto!.running||markOf(run)===seen)return null
  return {mark:markOf(run),at:run.at,text:'自选股有 '+run.fresh.length+' 只出了新资料'}
}

const namesShown=3
/** The system's notification: names and counts, once for a day's check and only when that is over. */
export function autoNotification(auto:WatchAuto|undefined,seen:string,notified:string):{day:string;title:string;body:string}|null {
  const alert=autoAlert(auto,seen), run=auto?.run
  if(!alert||!run?.done||run.day<=notified)return null
  return {day:run.day,title:alert.text,
    body:run.fresh.slice(0,namesShown).map(row=>row.name+' '+row.count+' 条').join('、')+(run.fresh.length>namesShown?'等 '+run.fresh.length+' 只':'')}
}
