// A strategy's paper book as the Host keeps it: read, worded and laid out for its page. The Host answers for it only
// to an installation whose licence carries the book; the figures are worked out where the conversation's are.
import {bookFigures,bookLine} from '../host/book-figures.mjs'
import {defaultSettings,maxNames,readSettings} from '../host/book-rules.mjs'
import {DataRefusal} from './data-api.ts'
import {linePath,sharedRange} from './market-charts.ts'
import {signed,toneOf,type Stat} from './market-api.ts'

/** hold: sessions, 0 for no limit; stop and trail: percent, 0 for off. */
export type BookSettings=Readonly<{capital:number;names:number;hold:number;leave:boolean;stop:number;trail:number}>
export type BookMark=Readonly<{session:string;cash:number;value:number;equity:number;ewPct:number|null;stale:number}>
export type BookHolding=Readonly<{code:string;name:string;shares:number;cost:number;bought:string;held:number;high:number;last:number;traded:boolean}>
export type BookOrder=Readonly<{id:number;side:'buy'|'sell';code:string;name:string;decided:string;reason:string;state:string;why?:string;budget?:number}>
export type BookTrade=Readonly<{order:number;session:string;side:'buy'|'sell';code:string;name:string;price:number;shares:number;amount:number;commission:number;stamp:number;transfer:number;slippage:number;cash:number;reason:string;decided:string}>
export type BookPick=Readonly<{code:string;name:string;state?:string;why?:string}>
export type BookList=Readonly<{session:string;recordedAt:string;late:boolean;ruleChanged?:true;stocks:readonly BookPick[]}>
/** Money in yuan. trades and lists come with one account read by itself; orders are then all of them, else those that wait. */
export type BookAccount=Readonly<{id:string;strategy:string;name:string;settings:BookSettings;opened:string;closed?:string;closedWhy?:string;frozen?:string;waiting?:Readonly<{session:string;since:string}>
  cash:number;value:number;equity:number;session?:string;marks:readonly BookMark[];holdings:readonly BookHolding[];orders:readonly BookOrder[];trades?:readonly BookTrade[];lists?:readonly BookList[]}>
export type Books=Readonly<{defaults:BookSettings;accounts:readonly BookAccount[];/** The account just opened. */opened?:string}>

const obj=(v:unknown):Record<string,unknown>|undefined=>v!==null&&typeof v==='object'&&!Array.isArray(v)?v as Record<string,unknown>:undefined
const list=(v:unknown):readonly unknown[]=>Array.isArray(v)?v:[]
const str=(v:unknown):v is string=>typeof v==='string'
const num=(v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v)
const day=(v:unknown):v is string=>str(v)&&/^\d{4}-\d\d-\d\d$/.test(v)
const side=(v:unknown):v is 'buy'|'sell'=>v==='buy'||v==='sell'
const rows=<T>(raw:unknown,read:(row:Record<string,unknown>)=>T|undefined):T[]=>list(raw).flatMap(item=>{const row=obj(item), made=row&&read(row);return made?[made]:[]})

export function parseAccount(raw:unknown):BookAccount|undefined{
  const v=obj(raw), settings=v&&readSettings(v.settings) as BookSettings|undefined, waiting=obj(v?.waiting)
  if(!v||!settings||!str(v.id)||!str(v.strategy)||!str(v.name)||!str(v.opened)||!num(v.cash)||!num(v.value)||!num(v.equity))return undefined
  const orders=rows<BookOrder>(v.orders,o=>num(o.id)&&side(o.side)&&str(o.code)&&str(o.name)&&day(o.decided)&&str(o.reason)&&str(o.state)
    ?{id:o.id,side:o.side,code:o.code,name:o.name,decided:o.decided,reason:o.reason,state:o.state,...(str(o.why)?{why:o.why}:{}),...(num(o.budget)?{budget:o.budget}:{})}:undefined)
  return {id:v.id,strategy:v.strategy,name:v.name,settings,opened:v.opened,...(str(v.closed)?{closed:v.closed,...(str(v.closedWhy)?{closedWhy:v.closedWhy}:{})}:{}),...(str(v.frozen)?{frozen:v.frozen}:{}),
    ...(waiting&&day(waiting.session)&&str(waiting.since)?{waiting:{session:waiting.session,since:waiting.since}}:{}),cash:v.cash,value:v.value,equity:v.equity,...(day(v.session)?{session:v.session}:{}),
    marks:rows<BookMark>(v.marks,m=>day(m.session)&&num(m.cash)&&num(m.value)&&num(m.equity)?{session:m.session,cash:m.cash,value:m.value,equity:m.equity,ewPct:num(m.ewPct)?m.ewPct:null,stale:num(m.stale)?m.stale:0}:undefined),
    holdings:rows<BookHolding>(v.holdings,h=>str(h.code)&&str(h.name)&&num(h.shares)&&num(h.cost)&&h.cost>0&&day(h.bought)&&num(h.held)&&num(h.high)&&num(h.last)
      ?{code:h.code,name:h.name,shares:h.shares,cost:h.cost,bought:h.bought,held:h.held,high:h.high,last:h.last,traded:h.traded!==false}:undefined),
    orders,
    ...(Array.isArray(v.trades)?{trades:rows<BookTrade>(v.trades,t=>num(t.order)&&day(t.session)&&side(t.side)&&str(t.code)&&str(t.name)&&str(t.reason)&&day(t.decided)&&
      [t.price,t.shares,t.amount,t.commission,t.stamp,t.transfer,t.slippage,t.cash].every(num)?t as unknown as BookTrade:undefined)}:{}),
    ...(Array.isArray(v.lists)?{lists:rows<BookList>(v.lists,l=>day(l.session)&&str(l.recordedAt)?{session:l.session,recordedAt:l.recordedAt,late:l.late===true,...(l.ruleChanged?{ruleChanged:true as const}:{}),
      stocks:rows<BookPick>(l.stocks,s=>str(s.code)&&str(s.name)?{code:s.code,name:s.name,...(str(s.state)?{state:s.state}:{}),...(str(s.why)?{why:s.why}:{})}:undefined)}:undefined)}:{})}
}
export function parseBooks(raw:unknown):Books|undefined{
  const top=obj(raw), v=obj(top?.book)
  if(!v||!Array.isArray(v.accounts))return undefined
  return {defaults:(readSettings(obj(v.defaults)?.settings) as BookSettings|undefined)??defaultSettings,accounts:rows(v.accounts,parseAccount),...(str(top?.opened)?{opened:top.opened}:{})}
}

/** The open account of a strategy, if it has one. */
export const bookOf=(books:Books|undefined,strategy:string)=>books?.accounts.find(account=>account.strategy===strategy&&!account.closed)
/** Those still kept first, then the closed, each the newest first. */
export const inOrder=(accounts:readonly BookAccount[])=>[...accounts].sort((a,b)=>Number(!!a.closed)-Number(!!b.closed)||(a.opened<b.opened?1:-1))

const short=(date:string)=>date.slice(5)
export const money=(value:number,digits=2)=>value.toLocaleString('en-US',{minimumFractionDigits:digits,maximumFractionDigits:digits})
const wan=(value:number)=>value>=10_000&&value%10_000===0?value/10_000+' 万':money(value,0)
/** A moment as the clock in Beijing shows it: 03-10 18:05. */
export const stamp=(at:string)=>{const ms=Date.parse(at);return Number.isFinite(ms)?new Date(ms+8*3_600_000).toISOString().slice(5,16).replace('T',' '):''}

const reasons:Record<string,string>={list:'进入名单',stop:'止损',trail:'高点回撤',hold:'持有到期',leave:'不再符合策略'}
export const reasonText=(reason:string)=>Object.hasOwn(reasons,reason)?reasons[reason]:reason
const whys:Record<string,string>={no_trade:'当日无成交',lot:'不足一手',cash:'现金不足',held:'已持有',not_held:'已不持有'}
const whyText=(why:string|undefined,sale:boolean)=>why==='limit'?sale?'开盘跌停':'开盘涨停':why&&Object.hasOwn(whys,why)?whys[why]:why??''
/** Where an order stands. */
export const orderText=(order:Pick<BookOrder,'side'|'state'|'why'>)=>order.state==='blocked'?whyText(order.why,order.side==='sell')+'，顺延':order.state==='waiting'?'待成交'
  :order.state==='done'?'已成交':'已取消'+(order.why?' · '+whyText(order.why,order.side==='sell'):'')
/** What became of a stock on a day's list. */
export const pickText=(pick:BookPick)=>pick.state==='done'?'已买入':pick.state==='cancelled'?'未买入'+(pick.why?' · '+whyText(pick.why,false):''):pick.state?'待成交':'未下单'
const frozen:Record<string,string>={TRADE_BEFORE_ORDER:'成交早于下单',CASH_NOT_REBUILT:'现金与成交记录对不上',CASH_NEGATIVE:'现金为负',SHARES_NOT_REBUILT:'持股与成交记录对不上',EQUITY_NOT_REBUILT:'净值与持仓对不上'}
/** The state an account is in when it is not simply running: what it waits for and since when, why it stopped, why it was closed. */
export function stateOf(account:BookAccount):Readonly<{kind:'closed'|'frozen'|'waiting';label:string;text:string}>|undefined{
  if(account.closed)return {kind:'closed',label:'已关闭',text:stamp(account.closed).slice(0,5)+' · '+(account.closedWhy==='strategy_removed'?'策略已删除':'手动关闭')}
  if(account.frozen)return {kind:'frozen',label:'已冻结',text:Object.hasOwn(frozen,account.frozen)?frozen[account.frozen]:account.frozen}
  if(account.waiting)return {kind:'waiting',label:'等数据',text:'等 '+short(account.waiting.session)+' 的收盘数据 · 自 '+stamp(account.waiting.since)}
  return undefined
}
/** The settings an account was opened with, each in a few words. */
export const settingsText=(s:BookSettings)=>['本金 '+wan(s.capital),'最多 '+s.names+' 只',s.hold?'持有 '+s.hold+' 个交易日卖出':'持有不限期',
  ...(s.leave?['不再符合策略时卖出']:[]),...(s.stop?['止损 '+s.stop+'%']:[]),...(s.trail?['高点回撤 '+s.trail+'%']:[])].join(' · ')

/** The figures of an account. Those of its closed trades stand with their count, however many there are. */
export function figureStats(account:BookAccount):readonly Stat[]{
  const f=bookFigures({settings:account.settings,marks:account.marks,trades:account.trades??[]}), over='已平仓 '+f.closed+' 笔'
  const points=(value:number)=>(value>0?'+':'')+value.toFixed(2)
  return [{label:'收益',value:signed(f.pct),tone:toneOf(f.pct)},{label:'同期等权',value:signed(f.ew),tone:toneOf(f.ew)},
    {label:'超额',value:points(f.excess),tone:toneOf(f.excess),note:'百分点'},{label:'最大回撤',value:(f.drawdown?'-':'')+f.drawdown.toFixed(2)+'%'},
    ...(account.trades?[{label:'成交',value:f.trades+' 笔',note:over},{label:'盈利占比',value:f.gained===undefined?'—':f.gained.toFixed(0)+'%',note:over},
      {label:'平均持有',value:f.held===undefined?'—':f.held.toFixed(1)+' 日',note:over}]:[]),
    {label:'运行交易日',value:String(f.sessions),...(account.marks[0]?{note:'自 '+short(account.marks[0].session)}:{})}]
}

export type BookPoint=Readonly<{session:string;pct:number;ew:number;equity:number}>
/** The chart in a box as wide as it has sessions and 100 high: the account's line and the equal-weight market's on one scale, nought always inside it. */
export const plot={top:5,line:90}
const apart=8
export function bookChart(account:Pick<BookAccount,'settings'|'marks'>){
  const points:BookPoint[]=bookLine(account.marks,account.settings.capital).map((point:{session:string;pct:number;ew:number},i:number)=>({...point,equity:account.marks[i].equity}))
  const own=points.map(p=>({pct:p.pct})), ew=points.map(p=>({pct:p.ew})), range=sharedRange([own,ew])
  const y=(pct:number)=>plot.top+(range[1]-pct)/(range[1]-range[0])*plot.line, base=y(0)
  const ends=[range[1],range[0]].filter(level=>Math.abs(y(level)-base)>=apart)
  return {points,y,base,own:linePath(own,range,points.length-1,plot.line),ew:linePath(ew,range,points.length-1,plot.line),
    marks:[{text:'0%',at:base},...ends.map(level=>({text:signed(level),at:y(level)}))]}
}

export type SettingsDraft=Readonly<{capital:string;names:string;hold:string;leave:boolean;stop:string;trail:string}>
const plain=(value:number)=>value?String(value):''
/** The settings as the form first shows them: what is off or without limit is left empty. */
export const draftOf=(s:BookSettings):SettingsDraft=>({capital:String(s.capital),names:String(s.names),hold:plain(s.hold),leave:s.leave,stop:plain(s.stop),trail:plain(s.trail)})
/** What was typed, as settings, or what is wrong with it. An empty limit, stop or trail is none. */
export function typedSettings(draft:SettingsDraft):BookSettings|string{
  const read=(text:string)=>{const bare=text.replace(/[\s,，]/g,'');return !bare?0:/^\d+(?:\.\d+)?$/.test(bare)?Number(bare):NaN}
  const [capital,names,hold,stop,trail]=[draft.capital,draft.names,draft.hold,draft.stop,draft.trail].map(read)
  if([capital,names,hold,stop,trail].some(Number.isNaN))return '请填数字。'
  if(capital<10_000||capital>1_000_000_000)return '本金在 1 万到 10 亿之间。'
  if(!Number.isInteger(names)||names<1||names>maxNames)return '持有只数在 1 到 '+maxNames+' 之间。'
  if(!Number.isInteger(hold)||hold>250)return '持有期限是不超过 250 的整数，不填为不限。'
  if(stop>50||trail>50)return '止损和回撤不超过 50%。'
  return (readSettings({capital,names,hold,leave:draft.leave,stop,trail}) as BookSettings|undefined)??'设置填得不对。'
}

const messages:Record<string,string>={BOOK_NEEDS_DAILY:'先打开这条策略的每天自动筛选。',BOOK_OPEN_ALREADY:'这条策略已经有模拟持仓了。',BOOK_NOT_FOUND:'这个模拟持仓已经不在了。',SCREEN_NOT_FOUND:'这条策略已经不在了。',INVALID_INPUT:'设置填得不对。'}
export class BookRefusal extends Error {readonly code:string
  constructor(code:string){super(Object.hasOwn(messages,code)?messages[code]:new DataRefusal(code).message);this.code=code}
}
// Told of the books each time one is opened or closed: the page of the strategies and the page of the books show the same.
const listeners=new Set<(books:Books)=>void>()
export const onBooks=(tell:(books:Books)=>void)=>{listeners.add(tell);return ()=>{listeners.delete(tell)}}
export function createBookClient(request:typeof fetch=(url,options)=>fetch(url,options)){
  async function call(query:string,action?:unknown,signal?:AbortSignal):Promise<Record<string,unknown>>{
    const deadline=AbortSignal.timeout(20_000)
    const response=await request('/api/tradingagents/data'+query,{credentials:'same-origin',cache:'no-store',signal:signal?AbortSignal.any([signal,deadline]):deadline,
      ...(action?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(action)}:{})})
      .catch(error=>{throw signal?.aborted?error:new Error('DSH 没有响应，请稍后再试。')})
    if(response.status===401||response.status===403)throw new BookRefusal(response.status===401?'UNAUTHORIZED':'FORBIDDEN')
    const raw=obj(await response.json().catch(()=>null))
    if(raw?.ok!==true)throw new BookRefusal(str(raw?.code)?raw.code:'')
    return raw
  }
  const books=(raw:unknown)=>{const value=parseBooks(raw);if(!value)throw new Error('DSH 未确认这次操作。');return value}
  const told=(now:Books)=>{listeners.forEach(tell=>tell(now));return now}
  return {
    async read(signal?:AbortSignal){return books(await call('?book=1',undefined,signal))},
    /** One account with all of its record. */
    async one(id:string,signal?:AbortSignal):Promise<BookAccount>{
      const account=parseAccount((await call('?'+new URLSearchParams({book:id}),undefined,signal)).account)
      if(!account)throw new Error('DSH 未确认这次操作。')
      return account
    },
    async open(strategy:string,settings:BookSettings,signal?:AbortSignal){return told(books(await call('',{action:'book_open',strategy,settings},signal)))},
    async close(id:string,signal?:AbortSignal){return told(books(await call('',{action:'book_close',id},signal)))},
  }
}
