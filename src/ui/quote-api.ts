// One stock's quote: what the Host serves, and how the panel words it. Prices,
// changes and dates of what happened; nothing about what comes next.
import {blockedText,refusalDetail,usedUp,wayOn} from '../host/allowance.mjs'
import {DataRefusal,type AllowanceDetail,type Pool} from './data-api.ts'
import type {ChartBar} from './terminal-model.ts'
import type {Spot} from './useSpot.ts'

export type QuoteSubject=Readonly<{symbol:string;name:string}>
/** What may still be looked at, by the pool that ends first; the month's beside it from a service that has one. */
export type QuoteAllowance=Readonly<Pool&{month?:Pool}>
export type QuotePoint=Readonly<{price:number;date:string}>
export type Quote=Readonly<{symbol:string;name?:string;/** The newest closed session, and its change. */date:string;pct?:number;source:string;adjustment:string
  bars:readonly ChartBar[];moves:readonly {sessions:number;pct:number}[];high:QuotePoint;low:QuotePoint;exRights:readonly string[]
  /** Today's price when the day has no closed bar yet. */latest?:Spot;allowance?:QuoteAllowance}>
/** The quote was refused: `detail` says which allowance ended, and `way` what can be done about it. */
export class QuoteRefusal extends Error {readonly code:string;readonly detail:AllowanceDetail;readonly way?:string
  constructor(code:string,detail:AllowanceDetail={}){
    super(quoteRefusalText(code,detail));this.code=code;this.detail=detail
    this.way=code==='CLOUD_AUTH_FAILED'||code==='CLOUD_BLOCKED'&&detail.signIn?'sign-in':code==='CLOUD_QUOTES_USED_UP'?wayOn(detail):undefined
  }
  /** Whether another try soon may do. */
  get passing(){return this.code==='CLOUD_UNAVAILABLE'||this.code==='CLOUD_RATE_LIMITED'}
}

const obj=(v:unknown):Record<string,unknown>|null=>v!==null&&typeof v==='object'&&!Array.isArray(v)?v as Record<string,unknown>:null
const num=(v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v)
const day=(v:unknown):v is string=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)
const time=(v:unknown):v is string=>typeof v==='string'&&Number.isFinite(Date.parse(v))
export const quotable=(symbol:string)=>/^\d{6}\.(?:SH|SZ)$/.test(symbol)

/** 12-29 00:00, in Beijing. */
const clock=(value:string)=>new Date(Date.parse(value)+28800000).toISOString().slice(5,16).replace('T',' ')
export function quoteRefusalText(code:string,detail:AllowanceDetail={}):string{
  if(code==='CLOUD_BLOCKED')return blockedText(detail)
  if(code==='CLOUD_QUOTES_USED_UP'&&detail.period){
    const said=usedUp(detail,{kind:'quote'})
    return said.what+'，'+said.back+'。'+(said.way?said.way+(wayOn(detail)==='buy'?'，在“设置 → 数据服务”里开通':'')+'。':'')
  }
  if(code==='CLOUD_QUOTES_USED_UP')return '今天能看的个股行情用完了'+(time(detail.resetAt)?'，'+clock(detail.resetAt)+' 恢复':'')+(detail.signIn?'；登录后每天能看更多股票。':'。')
  if(code==='CLOUD_NOT_OFFERED')return '数据服务暂时没有提供个股行情。'
  if(code==='CLOUD_RATE_LIMITED')return '看得太快了，请稍后再试。'
  if(code==='CLOUD_UNAVAILABLE')return '暂时读不到行情，请稍后再试。'
  return new DataRefusal(code).message
}

const pool=(p:Record<string,unknown>|null):Pool|undefined=>p&&num(p.limit)&&num(p.remaining)&&time(p.resetAt)?{limit:p.limit,remaining:p.remaining,resetAt:p.resetAt}:undefined

/** null when the service has no session of the stock in the window; undefined when the reply cannot be read. */
export function parseQuote(raw:unknown,symbol:string):Quote|null|undefined{
  const body=obj(raw)
  if(body?.ok!==true||!Object.hasOwn(body,'quote'))return undefined
  if(body.quote===null)return null
  const q=obj(body.quote), high=obj(q?.high), low=obj(q?.low)
  if(!q||q.symbol!==symbol||!day(q.date)||!Array.isArray(q.bars)||!high||!low||!num(high.price)||!day(high.date)||!num(low.price)||!day(low.date))return undefined
  const bars=q.bars.flatMap(value=>{
    const b=obj(value)
    return b&&day(b.date)&&[b.open,b.high,b.low,b.close,b.volume].every(num)
      ?[{date:b.date,open:b.open,high:b.high,low:b.low,close:b.close,volume:b.volume} as ChartBar]:[]
  })
  if(!bars.length||bars.length!==q.bars.length)return undefined
  const name=typeof q.name==='string'&&q.name?q.name:undefined
  const now=obj(q.latest), left=obj(q.allowance)
  const latest=now&&time(now.at)&&day(now.at.slice(0,10))&&[now.price,now.pct,now.open,now.high,now.low,now.volume,now.amount].every(num)
    ?{trade_time:now.at,ts_code:symbol,name:name??symbol,price:now.price,pct_chg:now.pct,open:now.open,high:now.high,low:now.low,volume:now.volume,amount_yi:now.amount} as Spot:undefined
  return {symbol,...(name?{name}:{}),date:q.date,...(num(q.pct)?{pct:q.pct}:{}),bars,
    source:typeof q.source==='string'?q.source:'',adjustment:typeof q.adjustment==='string'?q.adjustment:'unadjusted',
    moves:(Array.isArray(q.moves)?q.moves:[]).flatMap(value=>{const m=obj(value);return m&&num(m.sessions)&&num(m.pct)?[{sessions:m.sessions,pct:m.pct}]:[]}),
    high:{price:high.price,date:high.date},low:{price:low.price,date:low.date},exRights:(Array.isArray(q.exRights)?q.exRights:[]).filter(day),
    ...(latest?{latest}:{}),
    ...(pool(left)?{allowance:{...pool(left)!,...(pool(obj(left?.month))?{month:pool(obj(left?.month))}:{})}}:{})}
}

/** The price to show: today's while the day has no closed bar, whichever source has the later one; else the last close. */
export function quotePrice(quote:Quote,spot?:Spot):{price:number;pct?:number;live?:Spot}{
  const live=[spot,quote.latest].filter((x):x is Spot=>!!x&&x.trade_time.slice(0,10)>quote.date).sort((a,b)=>a.trade_time<b.trade_time?1:-1)[0]
  return live?{price:live.price,pct:live.pct_chg,live}:{price:quote.bars.at(-1)!.close,...(quote.pct===undefined?{}:{pct:quote.pct})}
}
/**
 * The newest live price of one stock, kept while its panel is open. A poll that failed, or the end of the session,
 * brings none and takes away none: an older price is never shown after a newer one.
 */
export function newestLive():(spot?:Spot)=>Spot|undefined{
  let held:Spot|undefined
  return spot=>{
    if(spot&&(!held||spot.trade_time>held.trade_time))held=spot
    return held
  }
}
const settleEvery=10*60_000, settleTries=18
export type Tried=Readonly<{times:number;at:number}>
const beijingDay=(at:number)=>Math.floor((at+28800000)/86400000)
const triesOn=(tried:Tried,now:number)=>beijingDay(tried.at)===beijingDay(now)?tried.times:0
/** One more reading, counted in its own day. */
export const triedAgain=(tried:Tried,now:number):Tried=>({times:triesOn(tried,now)+1,at:now})
/**
 * Whether to read the quote again: the session has closed and its bar is not in the quote yet. The bar is in as a rule
 * minutes after 16:00, so one reading does; until it is, another every ten minutes, for three hours. On a weekday with
 * no price of its own, perhaps a holiday, one reading is all. A panel that slept through that evening wakes with the price
 * of a day gone by: its bar is due at any hour, weekends too. tried: how often it was read for this, and when last;
 * each day has its own count.
 */
export function settleDue(quote:Quote,live:Spot|undefined,now:number,tried:Tried):boolean{
  const local=new Date(now+28800000), today=local.toISOString().slice(0,10), minute=local.getUTCHours()*60+local.getUTCMinutes()
  const priced=[live,quote.latest].map(x=>x?.trade_time.slice(0,10)??'').sort().at(-1)!, missed=priced>quote.date&&priced<today
  if(!missed&&(quote.date>=today||[0,6].includes(local.getUTCDay())||minute<965))return false
  return triesOn(tried,now)<(missed||priced===today?settleTries:1)&&now-tried.at>=settleEvery
}
/** Said where the prices themselves may mislead: they are as traded, the changes allow for the restated close. */
export const exRightsNote=(days:readonly string[])=>days.length?days.slice(-3).map(d=>d.slice(5)).join('、')+(days.length>3?' 等 '+days.length+' 天':' ')+'除权除息，涨跌幅已按除权后的昨收计算。':''

export function createQuoteClient(request:typeof fetch=(url,options)=>fetch(url,options)){
  return {async quote(symbol:string,signal?:AbortSignal):Promise<Quote|null>{
    const deadline=AbortSignal.timeout(25_000)
    let response:Response
    try{response=await request('/api/tradingagents/data?'+new URLSearchParams({quote:symbol}),{credentials:'same-origin',cache:'no-store',signal:signal?AbortSignal.any([signal,deadline]):deadline})}
    catch(error){if(signal?.aborted)throw error;throw new QuoteRefusal('CLOUD_UNAVAILABLE')}
    if(response.status===401||response.status===403)throw new QuoteRefusal(response.status===401?'UNAUTHORIZED':'FORBIDDEN')
    const raw=obj(await response.json().catch(()=>null))
    if(raw?.ok===false&&typeof raw.code==='string')throw new QuoteRefusal(raw.code,refusalDetail(raw))
    const quote=response.ok?parseQuote(raw,symbol):undefined
    if(quote===undefined)throw new QuoteRefusal('CLOUD_UNAVAILABLE')
    return quote
  }}
}
