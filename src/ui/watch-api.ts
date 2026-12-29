// The owner's watched stocks: what the Host stores, and how the panel words it.
import {refusalCodes} from '../host/allowance.mjs'
import {spotSnapshot} from './client-api.ts'
import {DataRefusal} from './data-api.ts'
import {parseEarnings,type Earnings} from './earnings.ts'
import type {SpotSnapshot} from './terminal-model.ts'

export type WatchFinding={id:string;kind:'fin'|'notice'|'news';date:string;text:string}
export type WatchCheck={at:string;asOf:string;baseRunId:string|null;baseAsOf?:string;changed:boolean;items:readonly WatchFinding[];
  price?:{from:string;to:string;pct:number;sessions:number};missing:readonly string[];code?:string}
export type WatchStudy={runId:string;asOf:string;spot?:SpotSnapshot;stance?:'bullish'|'neutral'|'bearish';mode?:string}
export type WatchItem={symbol:string;name:string;last:WatchStudy|null;check:WatchCheck|null;running:boolean;/** The newest close kept on this computer. */close?:{date:string;close:number};earnings?:Earnings}
export type Watchlist={items:readonly WatchItem[];max:number}
export type WatchAction={action:'watch';symbol:string}|{action:'watch';query:string}|{action:'unwatch';symbol:string}|{action:'watch_check';symbol:string}
export type WatchMatch={symbol:string;name:string}

/** The text named more than one stock; the owner picks. */
export class WatchAmbiguous extends Error {readonly matches:readonly WatchMatch[]
  constructor(matches:readonly WatchMatch[]){super('匹配到多只股票，请选一只。');this.matches=matches}
}

const obj=(v:unknown):Record<string,unknown>|null=>v!==null&&typeof v==='object'&&!Array.isArray(v)?v as Record<string,unknown>:null
const str=(v:unknown):v is string=>typeof v==='string'&&v.length>0
const day=(v:unknown):v is string=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)
const symbolPattern=/^\d{6}\.(?:SH|SZ)$/
const kinds=['fin','notice','news']
const stances=['bullish','neutral','bearish']

function parseCheck(value:unknown):WatchCheck|null {
  const c=obj(value)
  if(!c||!str(c.at)||!day(c.asOf))return null
  const items=(Array.isArray(c.items)?c.items:[]).flatMap(item=>{
    const row=obj(item)
    return row&&str(row.id)&&kinds.includes(row.kind as string)&&day(row.date)&&str(row.text)
      ?[{id:row.id,kind:row.kind as WatchFinding['kind'],date:row.date,text:row.text}]:[]
  })
  const p=obj(c.price)
  const price=p&&day(p.from)&&day(p.to)&&Number.isFinite(p.pct)&&Number.isSafeInteger(p.sessions)
    ?{from:p.from,to:p.to,pct:p.pct as number,sessions:p.sessions as number}:undefined
  return {at:c.at,asOf:c.asOf,baseRunId:str(c.baseRunId)?c.baseRunId:null,...(day(c.baseAsOf)?{baseAsOf:c.baseAsOf}:{}),
    changed:items.length>0,items,...(price?{price}:{}),missing:(Array.isArray(c.missing)?c.missing:[]).filter(str),...(str(c.code)?{code:c.code}:{})}
}

export function parseWatchlist(raw:unknown):Watchlist|null {
  const list=obj(obj(raw)?.watchlist)
  if(!list||!Array.isArray(list.items))return null
  const items=list.items.flatMap(value=>{
    const row=obj(value)
    if(!row||!str(row.symbol)||!symbolPattern.test(row.symbol))return []
    const s=obj(row.last)
    const last=s&&str(s.runId)&&day(s.asOf)?{runId:s.runId,asOf:s.asOf,...spotSnapshot(s.spot),
      ...(stances.includes(s.stance as string)?{stance:s.stance as WatchStudy['stance']}:{}),...(str(s.mode)?{mode:s.mode}:{})}:null
    const held=obj(row.close), earnings=parseEarnings(row.earnings)
    return [{symbol:row.symbol,name:str(row.name)?row.name:row.symbol,last,check:parseCheck(row.check),running:row.running===true,
      ...(held&&day(held.date)&&Number.isFinite(held.close)?{close:{date:held.date,close:held.close as number}}:{}),...(earnings?{earnings}:{})}]
  })
  return {items,max:Number.isSafeInteger(list.max)?list.max as number:items.length}
}

const failures:Record<string,string>={
  CLOUD_QUOTA_EXHAUSTED:'研究额度用完了，没能检查',CLOUD_BLOCKED:'数据服务暂停了，没能检查',CLOUD_AUTH_FAILED:'数据服务登录已失效，没能检查',
  CLOUD_DEVICE_LIMIT:'这个账号的设备数已满，没能检查',CLOUD_NOT_CONFIGURED:'数据服务还没有设置',
  CLOUD_RATE_LIMITED:'请求太频繁，稍后再检查',WATCH_NO_DATA:'这次没取到资料',
}
const kindLabels:Record<string,string>={fin:'财报',notice:'公告',news:'新闻'}
const gathered:Record<string,string>={fundamentals:'财报',announcements:'公告',news:'新闻'}
export const findingLabel=(kind:string)=>Object.hasOwn(kindLabels,kind)?kindLabels[kind]:kind
const signed=(value:number)=>(value>=0?'+':'')+value.toFixed(2)+'%'

/** Why a check could not be made. */
export const checkFailure=(code:string)=>Object.hasOwn(failures,code)?failures[code]:'数据服务暂时不可用，没能检查'

export type WatchTone='new'|'quiet'|'never'|'unchecked'|'failed'|'running'
/** One line on where a watched stock stands, and how much attention it wants. */
export function watchState(item:WatchItem):{tone:WatchTone;text:string} {
  if(item.running)return {tone:'running',text:'正在研究'}
  const check=item.check
  // A check that gathered nothing says why, and so does one the service refused, though the bars kept here gave a move;
  // one that gathered part still reports what it found.
  if(check?.code&&(refusalCodes.has(check.code)||!check.items.length&&!check.price))
    return {tone:'failed',text:checkFailure(check.code)}
  if(!item.last)return {tone:'never',text:'还没研究过'}
  if(!check)return {tone:'unchecked',text:'还没检查'}
  return check.items.length?{tone:'new',text:'有 '+check.items.length+' 条新资料'}:{tone:'quiet',text:'没有新资料'}
}
/** What the check could not see, so "没有新资料" is not read as more than it is. */
export function watchCaveat(check:WatchCheck|null):string|null {
  const names=(check?.missing??[]).map(kind=>Object.hasOwn(gathered,kind)?gathered[kind]:kind)
  return names.length?names.join('、')+'这次没取到，可能有遗漏。':null
}
export function watchPrice(check:WatchCheck|null):string|null {
  const p=check?.price
  return p?'此后 '+p.sessions+' 个交易日，收盘 '+signed(p.pct):null
}
/**
 * The message the owner sends to the conversation to study the stock again. It
 * names today as the cutoff: a date beside 截至 is what the Host takes a study's
 * date from, and the last study's is only background.
 */
export function updateRequest(item:WatchItem):string {
  const subject=item.name===item.symbol?item.symbol:item.name+' '+item.symbol.slice(0,6)
  return item.last?'更新研究 '+subject+'，截至今天；上次研究的日期是 '+item.last.asOf+'，重点看这之后的变化':'分析一下 '+subject
}

const messages:Record<string,string>={WATCH_UNKNOWN_STOCK:'没找到这只股票，请用股票名或 6 位代码。',WATCH_FULL:'自选股已满，请先移除一些。',
  INVALID_INPUT:'提交内容无效。'}
export class WatchRefusal extends Error {readonly code:string
  constructor(code:string){super(Object.hasOwn(messages,code)?messages[code]:new DataRefusal(code).message);this.code=code}
}

export function createWatchClient(request:typeof fetch=(url,options)=>fetch(url,options)) {
  async function call(action:WatchAction|undefined,signal?:AbortSignal):Promise<Watchlist> {
    // A check gathers a stock's evidence for today before it answers.
    const deadline=AbortSignal.timeout(action?.action==='watch_check'?95_000:15_000)
    const response=await request('/api/tradingagents/data'+(action?'':'?watchlist=1'),{credentials:'same-origin',cache:'no-store',
      signal:signal?AbortSignal.any([signal,deadline]):deadline,
      ...(action?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(action)}:{})})
    if(response.status===401||response.status===403)throw new WatchRefusal(response.status===401?'UNAUTHORIZED':'FORBIDDEN')
    const raw=obj(await response.json().catch(()=>null))
    if(raw?.ok===false){
      if(raw.code==='WATCH_AMBIGUOUS'){
        const matches=(Array.isArray(raw.matches)?raw.matches:[]).flatMap(value=>{
          const row=obj(value)
          return row&&str(row.symbol)&&symbolPattern.test(row.symbol)?[{symbol:row.symbol,name:str(row.name)?row.name:row.symbol}]:[]
        })
        if(matches.length)throw new WatchAmbiguous(matches)
      }
      throw new WatchRefusal(str(raw.code)?raw.code:'')
    }
    const list=response.ok?parseWatchlist(raw):null
    if(!list)throw new Error('DSH 未确认这次操作。')
    return list
  }
  return {read:(signal?:AbortSignal)=>call(undefined,signal),act:(action:WatchAction,signal?:AbortSignal)=>call(action,signal)}
}

/** The one line on live prices the day's allowance left out. */
export const leftOutText=(left:{count:number;signIn:boolean})=>left.signIn?'还有 '+left.count+' 只没有实时价，登录后可以看更多。':'今天能看的实时价到上限了，还有 '+left.count+' 只没有实时价。'
