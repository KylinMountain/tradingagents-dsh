// The owner's own trades as the Host keeps them: read, worded and laid out for their page. The Host works out what is
// held, what is closed and what is wrong with a row; nothing here asks for a price of the market.
import {DataRefusal} from './data-api.ts'
import {signed,toneOf,type Stat} from './market-api.ts'

export type TradeSide='buy'|'sell'
/** DUPLICATE: the rows that say the same; SHORT: more sold than was held, a purchase missing after `after` and before `before`. The rest is wrong with the row by itself. */
export type TradeProblem=Readonly<{kind:string;same?:readonly number[];shares?:number;after?:string;before?:string}>
/** date: YYYYMMDD. fees in yuan, for the whole trade. */
export type TradeRow=Readonly<{id:number;date:string;code:string;name:string;side:TradeSide;price:number;shares:number;fees?:number;note?:string;source:string;problems?:readonly TradeProblem[]}>
export type TradeHeld=Readonly<{code:string;name:string;shares:number;cost:number;each:number;since:string}>
export type TradeClosed=Readonly<{buy:number;sell:number;code:string;name:string;bought:string;buyPrice:number;sold:string;sellPrice:number;shares:number;days:number;fees:number;gain:number;pct:number}>
export type TradeFigures=Readonly<{rows:number;held:number;cost:number;closed:number;gained:number;gain:number}>
export type Trades=Readonly<{rows:readonly TradeRow[];held:readonly TradeHeld[];closed:readonly TradeClosed[];figures:TradeFigures}>
export type TradeMatch=Readonly<{symbol:string;name:string}>
/** A trade as it is sent to be kept: the stock by its name or its code. */
export type TradeInput=Readonly<{date:string;stock:string;side:TradeSide;price:number;shares:number;fees?:number;note?:string}>
/** open: whether the service does the review yet; with it, its answer as it came. */
export type Review=Readonly<{open:false}|{open:true;review:unknown}>

const obj=(v:unknown):Record<string,unknown>|undefined=>v!==null&&typeof v==='object'&&!Array.isArray(v)?v as Record<string,unknown>:undefined
const list=(v:unknown):readonly unknown[]=>Array.isArray(v)?v:[]
const str=(v:unknown):v is string=>typeof v==='string'
const num=(v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v)
const day=(v:unknown):v is string=>str(v)&&/^\d{8}$/.test(v)
const side=(v:unknown):v is TradeSide=>v==='buy'||v==='sell'
const rows=<T>(raw:unknown,read:(row:Record<string,unknown>)=>T|undefined):T[]=>list(raw).flatMap(item=>{const row=obj(item), made=row&&read(row);return made?[made]:[]})

export function parseTrades(raw:unknown):Trades|undefined{
  const v=obj(obj(raw)?.trades), f=obj(v?.figures)
  if(!v||!Array.isArray(v.rows)||!f||![f.rows,f.held,f.cost,f.closed,f.gained,f.gain].every(num))return undefined
  return {figures:f as unknown as TradeFigures,
    rows:rows<TradeRow>(v.rows,r=>num(r.id)&&day(r.date)&&str(r.code)&&str(r.name)&&side(r.side)&&num(r.price)&&num(r.shares)
      ?{id:r.id,date:r.date,code:r.code,name:r.name,side:r.side,price:r.price,shares:r.shares,...(num(r.fees)?{fees:r.fees}:{}),...(str(r.note)?{note:r.note}:{}),source:str(r.source)?r.source:'typed',
        ...(Array.isArray(r.problems)?{problems:rows<TradeProblem>(r.problems,p=>str(p.kind)?{kind:p.kind,...(Array.isArray(p.same)?{same:p.same.filter(num)}:{}),...(num(p.shares)?{shares:p.shares}:{}),
          ...(day(p.after)?{after:p.after}:{}),...(day(p.before)?{before:p.before}:{})}:undefined)}:{})}:undefined),
    held:rows<TradeHeld>(v.held,h=>str(h.code)&&str(h.name)&&day(h.since)&&[h.shares,h.cost,h.each].every(num)?h as unknown as TradeHeld:undefined),
    closed:rows<TradeClosed>(v.closed,c=>str(c.code)&&str(c.name)&&day(c.bought)&&day(c.sold)&&[c.buy,c.sell,c.buyPrice,c.sellPrice,c.shares,c.days,c.fees,c.gain,c.pct].every(num)?c as unknown as TradeClosed:undefined)}
}

export const money=(value:number,digits=2)=>value.toLocaleString('en-US',{minimumFractionDigits:digits,maximumFractionDigits:digits})
export const signedMoney=(value:number)=>(value>0?'+':'')+money(value)
/** 20261203 as 2026-12-03, and without its year. */
export const dashed=(date:string)=>date.slice(0,4)+'-'+date.slice(4,6)+'-'+date.slice(6)
export const short=(date:string)=>date.slice(4,6)+'-'+date.slice(6)
/** The day with its year only where the record spans more than one. */
export const dayText=(date:string,years:boolean)=>years?dashed(date):short(date)
export const sideText=(value:TradeSide)=>value==='buy'?'买入':'卖出'
export const price=(value:number)=>value.toFixed(Math.abs(value*100-Math.round(value*100))<1e-6?2:3)

const wrong:Record<string,string>={DATE:'日期不对',FUTURE:'日期在今天之后',WEEKEND:'日期是周末',SIDE:'方向不对',STOCK:'不是沪深 A 股',PRICE:'价格要大于 0',SHARES:'股数是大于 0 的整数',
  LOT:'买入股数不是整手',FEES:'费用不能为负',NOTE:'备注最多 300 字'}
/** What is wrong with a row, in a few words: a row entered twice, a purchase missing with the stock and the two days it lies between, or the row's own fault. */
export function problemText(problem:TradeProblem,row:Pick<TradeRow,'name'>):string{
  if(problem.kind==='DUPLICATE')return '同一笔记了 '+((problem.same?.length??1)+1)+' 次'
  if(problem.kind==='SHORT'&&problem.before)return row.name+' 多卖 '+(problem.shares??0)+' 股，'+(problem.after?short(problem.after)+' 到 '+short(problem.before)+' 之间':short(problem.before)+' 之前')+'少一笔买入'
  return Object.hasOwn(wrong,problem.kind)?wrong[problem.kind]:problem.kind
}

/** The figures of the record, each with what it is of. */
export function tradeStats(f:TradeFigures):readonly Stat[]{
  return [{label:'持仓',value:f.held+' 只',note:'成本 '+money(f.cost)},{label:'已平仓',value:f.closed+' 笔'},
    {label:'已平仓盈亏',value:f.closed?signedMoney(f.gain):'—',tone:toneOf(f.gain),note:'按录入的价格和费用'},
    {label:'盈利笔数',value:f.closed?f.gained+' / '+f.closed:'—'}]
}
export const gainText=(closed:TradeClosed)=>({money:signedMoney(closed.gain),pct:signed(closed.pct),tone:toneOf(closed.gain)})

export type TradeDraft=Readonly<{date:string;stock:string;side:TradeSide;price:string;shares:string;fees:string;note:string}>
/** Today in Beijing, as a date field holds it. */
export const todayField=(now=Date.now())=>new Date(now+8*3_600_000).toISOString().slice(0,10)
export const emptyDraft=(now?:number):TradeDraft=>({date:todayField(now),stock:'',side:'buy',price:'',shares:'',fees:'',note:''})
/** A row as the form shows it for changing: its stock by its code, so that the same stock is meant. */
export const draftOf=(row:TradeRow):TradeDraft=>({date:dashed(row.date),stock:row.code,side:row.side,price:String(row.price),shares:String(row.shares),fees:row.fees?String(row.fees):'',note:row.note??''})
/** What was typed, as a trade, or what is wrong with it. Empty fees and an empty note are none. */
export function typedTrade(draft:TradeDraft):TradeInput|string{
  const bare=(text:string)=>text.replace(/[\s,，]/g,''), figure=(text:string)=>/^\d+(?:\.\d+)?$/.test(bare(text))?Number(bare(text)):NaN
  const stock=draft.stock.trim(), note=draft.note.trim(), cost=figure(draft.price), count=figure(draft.shares), fees=bare(draft.fees)?figure(draft.fees):0
  if(!/^\d{4}-\d\d-\d\d$/.test(draft.date))return '请选成交日期。'
  if(!stock)return '请填股票名称或代码。'
  if(!(cost>0))return '请填成交价格。'
  if(!Number.isInteger(count)||count<=0)return '股数是大于 0 的整数。'
  if(Number.isNaN(fees))return '费用请填数字，不填也可以。'
  if(note.length>300)return '备注最多 300 字。'
  return {date:draft.date.replaceAll('-',''),stock,side:draft.side,price:cost,shares:count,...(fees?{fees}:{}),...(note?{note}:{})}
}

const messages:Record<string,string>={TRADE_UNKNOWN_STOCK:'没找到这只股票，请填 6 位代码。',TRADE_AMBIGUOUS:'不止一只股票符合，请选一只。',TRADE_DUPLICATE:'记录里已有相同的一笔。',TRADE_NOT_FOUND:'这一笔已经不在了。',
  TRADE_FULL:'记录已满。',TRADE_INVALID:'这一笔填得不对。',REVIEW_NO_TRADES:'还没有可分析的交易。',REVIEW_UNAVAILABLE:'云端数据服务暂时连不上，请稍后再试。',INVALID_INPUT:'这一笔填得不对。'}
/** A refusal to keep a trade: with the stocks to choose from, the rows that say the same, or what is wrong with it. */
export class TradeRefusal extends Error {readonly code:string;readonly matches:readonly TradeMatch[];readonly same:readonly number[]
  constructor(code:string,raw:Record<string,unknown>={}){
    const problems=list(raw.problems).filter(str).map(kind=>Object.hasOwn(wrong,kind)?wrong[kind]:kind)
    super(code==='TRADE_INVALID'&&problems.length?problems.join('；')+'。':Object.hasOwn(messages,code)?messages[code]:new DataRefusal(code).message)
    this.code=code
    this.matches=rows<TradeMatch>(raw.matches,m=>str(m.symbol)&&str(m.name)?{symbol:m.symbol,name:m.name}:undefined)
    this.same=list(raw.same).filter(num)
  }
}
export function createTradeClient(request:typeof fetch=(url,options)=>fetch(url,options)){
  async function call(query:string,action?:unknown,signal?:AbortSignal):Promise<Record<string,unknown>>{
    const deadline=AbortSignal.timeout(40_000)
    const response=await request('/api/tradingagents/data'+query,{credentials:'same-origin',cache:'no-store',signal:signal?AbortSignal.any([signal,deadline]):deadline,
      ...(action?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(action)}:{})})
      .catch(error=>{throw signal?.aborted?error:new Error('DSH 没有响应，请稍后再试。')})
    if(response.status===401||response.status===403)throw new TradeRefusal(response.status===401?'UNAUTHORIZED':'FORBIDDEN')
    const raw=obj(await response.json().catch(()=>null))
    if(raw?.ok!==true)throw new TradeRefusal(str(raw?.code)?raw.code:'',raw)
    return raw
  }
  const trades=(raw:unknown)=>{const value=parseTrades(raw);if(!value)throw new Error('DSH 未确认这次操作。');return value}
  return {
    async read(signal?:AbortSignal){return trades(await call('?trades=1',undefined,signal))},
    /** again: a row that says what another says is meant. */
    async add(trade:TradeInput,again:boolean,signal?:AbortSignal){return trades(await call('',{action:'trade_add',trade,...(again?{again:true}:{})},signal))},
    async edit(id:number,trade:TradeInput,signal?:AbortSignal){return trades(await call('',{action:'trade_edit',id,trade},signal))},
    async remove(id:number,signal?:AbortSignal){return trades(await call('',{action:'trade_delete',id},signal))},
    /** Asks the service for the review. Only this sends the trades anywhere, and only when the owner asks. */
    async review(signal?:AbortSignal):Promise<Review>{
      const raw=await call('',{action:'trade_review'},signal)
      return raw.open===true?{open:true,review:raw.review}:{open:false}
    },
  }
}
