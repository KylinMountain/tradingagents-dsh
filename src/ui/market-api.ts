// The market at its last closed session, for the strip above every page and
// for the market page: the main indices and the market's own figures. Counts
// and closes of what already happened, and how far each stands from its own
// recent sessions; nothing here is about one stock, and nothing is called
// strong or weak.
import {DataRefusal} from './data-api.ts'

const moveKeys=['pct','ret5','ret20','ret60','vsMa20','vsMa60','offHigh60'] as const
const figureKeys=['count','advances','declines','flat','upPct','medianPct','upBig','downBig','upPct5','ret5','ret20','vsMa20','median5','median20',
  'amount','amountAvg5','amountAvg20','limitUp','limitDown','limitBroken','limitUpPrev','limitDownPrev','streak2','streak3','streakMax',
  'prevUpCount','prevUpAvg','prevUpUpPct'] as const
/** pct is the day's change; the rest are the close against 5, 20 and 60 sessions earlier, its 20 and 60 session means and the highest close of 60 sessions, all in percent. */
export type IndexQuote={name:string;date:string;close:number}&{[key in typeof moveKeys[number]]?:number}
/** Percentages in percent, turnover in 亿元; the returns are those of all stocks weighted alike. */
export type MarketFigures={[key in typeof figureKeys[number]]?:number}
/** One session of the market: counts of stocks, the median change in percent, turnover in 亿元. live is the time of a snapshot taken before the close. */
export type MarketSession={date:string;advances:number;declines:number;flat:number;medianPct?:number;amount?:number;limitUp?:number;limitDown?:number;limitBroken?:number;live?:string}
/** An index's closes, the oldest first. */
export type IndexCloses={name:string;closes:readonly Readonly<{date:string;close:number}>[]}
/** The state the service's fixed rule gives the closes up to date, how many sessions it has held, and the rule in words. band: the change of the mean, in percent, under which it counts as flat. atLeast: the run reaches the oldest session a state can be read on, so sessions is a floor. */
export type MarketState={date:string;name:string;sessions:number;since:string;rule:string;band?:number;atLeast?:true}
/**
 * sessions: how many the longer window is (20). streakTop: the stock with the longest run of limit-up closes.
 * series and indexSeries are the sessions before the date, for the charts; a service from before them sends neither.
 * stateHistory: what followed the state in past sessions, in the Host's words, as a count of history with its sample.
 */
export type MarketView={date:string;indices:readonly IndexQuote[];figures?:MarketFigures;sessions?:number;streakTop?:string;facts:readonly string[];
  series?:readonly MarketSession[];indexSeries?:readonly IndexCloses[];
  state?:MarketState;stateHistory?:readonly string[]}

const obj=(v:unknown):Record<string,unknown>|null=>v!==null&&typeof v==='object'&&!Array.isArray(v)?v as Record<string,unknown>:null
const day=(v:unknown):v is string=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)
const num=(v:unknown)=>typeof v==='number'&&Number.isFinite(v)?v:undefined

/** null when the Host has no market for the day, or sent one that says nothing. */
export function parseMarket(raw:unknown):MarketView|null {
  const v=obj(obj(raw)?.market)
  if(!v||!day(v.date))return null
  const indices=(Array.isArray(v.indices)?v.indices:[]).flatMap(item=>{
    const x=obj(item), close=num(x?.close)
    if(!x||typeof x.name!=='string'||!x.name||!day(x.date)||close===undefined)return []
    return [{name:x.name.slice(0,20),date:x.date,close,...Object.fromEntries(moveKeys.flatMap(key=>num(x[key])===undefined?[]:[[key,num(x[key])]]))}]
  }).slice(0,10)
  const given=obj(v.figures)
  const figures=given?Object.fromEntries(figureKeys.flatMap(key=>num(given[key])===undefined?[]:[[key,num(given[key])]])) as MarketFigures:undefined
  const facts=(Array.isArray(v.facts)?v.facts:[]).filter((fact):fact is string=>typeof fact==='string'&&!!fact.trim()).slice(0,12).map(fact=>fact.slice(0,200))
  if(!indices.length&&!facts.length)return null
  const sessions=num(v.sessions), top=typeof v.streakTop==='string'?v.streakTop.trim().slice(0,40):''
  const series=sessionRows(v.series), indexSeries=closeRows(v.indexSeries)
  const state=stateOf(v.state), history=state&&Array.isArray(v.stateHistory)?v.stateHistory.filter((line):line is string=>typeof line==='string'&&!!line.trim()).slice(0,6).map(line=>line.slice(0,300)):[]
  return {date:v.date,indices,...(figures&&Object.keys(figures).length?{figures,...(sessions?{sessions}:{}),...(top?{streakTop:top}:{})}:{}),facts,
    ...(series.length>1?{series}:{}),...(indexSeries.length?{indexSeries}:{}),
    ...(state?{state}:{}),...(history.length?{stateHistory:history}:{})}
}
function stateOf(raw:unknown):MarketState|undefined{
  const x=obj(raw), sessions=count(x?.sessions), band=num(x?.band)
  if(!x||!day(x.date)||!day(x.since)||!sessions||typeof x.name!=='string'||!x.name||typeof x.rule!=='string'||!x.rule)return undefined
  return {date:x.date,name:x.name.slice(0,10),sessions,since:x.since,rule:x.rule.slice(0,300),...(band===undefined?{}:{band}),...(x.atLeast===true?{atLeast:true as const}:{})}
}
const count=(v:unknown)=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0?v:undefined
/** Sessions in order, each with its three counts; one out of order or without them is left out, and so is a figure not sent. */
function sessionRows(raw:unknown):MarketSession[]{
  let last=''
  return (Array.isArray(raw)?raw:[]).flatMap(item=>{
    const x=obj(item), advances=count(x?.advances), declines=count(x?.declines), flat=count(x?.flat)
    if(!x||!day(x.date)||x.date<=last||advances===undefined||declines===undefined||flat===undefined)return []
    last=x.date
    const rest={medianPct:num(x.medianPct),amount:num(x.amount),limitUp:count(x.limitUp),limitDown:count(x.limitDown),limitBroken:count(x.limitBroken)}
    return [{date:x.date,advances,declines,flat,...Object.fromEntries(Object.entries(rest).filter(([,value])=>value!==undefined))}]
  }).slice(-120)
}
function closeRows(raw:unknown):IndexCloses[]{
  return (Array.isArray(raw)?raw:[]).flatMap(item=>{
    const x=obj(item)
    if(!x||typeof x.name!=='string'||!x.name)return []
    let last=''
    const closes=(Array.isArray(x.closes)?x.closes:[]).flatMap(point=>{
      const p=obj(point), close=num(p?.close)
      if(!p||!day(p.date)||p.date<=last||close===undefined||!(close>0))return []
      last=p.date
      return [{date:p.date,close}]
    }).slice(-120)
    return closes.length>1?[{name:x.name.slice(0,20),closes}]:[]
  }).slice(0,10)
}

/** A change in percent with its sign, to two places. */
export const signed=(value:number)=>(value>0?'+':'')+value.toFixed(2)+'%'
/** An index's change of the day, signed; nothing when the service sent none. */
export const quoteChange=(quote:IndexQuote)=>quote.pct===undefined?undefined:signed(quote.pct)
export const quoteTone=(quote:IndexQuote)=>!quote.pct?undefined:quote.pct>0?'up' as const:'down' as const
/** An index named in as few characters as say which it is: the strip is one line. */
export const shortIndexName=(name:string)=>name.replace(/^(上证|深证)(指数|成指)$/,'$1')

/**
 * The day in one line, each figure with its own label: the share of stocks
 * that rose, the median change, the turnover and the stocks at their limit.
 */
export function marketLine(figures:MarketFigures|undefined):readonly {label:string;value:string;tone?:'up'|'down'}[] {
  if(!figures)return []
  const {upPct,medianPct,amount,limitUp,limitDown}=figures
  return [
    figures.advances!==undefined&&{label:'上涨',value:String(figures.advances),tone:'up' as const},
    figures.declines!==undefined&&{label:'下跌',value:String(figures.declines),tone:'down' as const},
    figures.flat!==undefined&&{label:'平盘',value:String(figures.flat)},
    upPct!==undefined&&{label:'上涨家数占比',value:upPct.toFixed(1)+'%'},
    medianPct!==undefined&&{label:'涨跌中位数',value:signed(medianPct),tone:medianPct>0?'up' as const:medianPct<0?'down' as const:undefined},
    amount!==undefined&&{label:'成交额',value:Math.round(amount).toLocaleString('en-US')+' 亿'},
    limitUp!==undefined&&{label:'涨停',value:String(limitUp),tone:'up' as const},
    limitDown!==undefined&&{label:'跌停',value:String(limitDown),tone:'down' as const},
  ].filter(item=>!!item)
}

export type Stat=Readonly<{label:string;value:string;tone?:'up'|'down';note?:string}>
export const toneOf=(value:number)=>value>0?'up' as const:value<0?'down' as const:undefined
const move=(label:string,value:number|undefined,note?:string):Stat|false=>value!==undefined&&{label,value:signed(value),tone:toneOf(value),...(note?{note}:{})}
const said=(stats:readonly (Stat|false)[])=>stats.filter(stat=>!!stat)
/** A turnover in 亿元, to the whole 亿. */
export const yi=(value:number)=>Math.round(value).toLocaleString('en-US')+' 亿'

/** How many rose and fell: the three counts as shares of a bar, the widest first to be read. Nothing when the service sent no counts. */
export function breadthBar(figures:MarketFigures|undefined):readonly Readonly<{label:string;count:number;share:number;tone?:'up'|'down'}>[]{
  const {advances,declines,flat}=figures??{}
  if(advances===undefined||declines===undefined||flat===undefined||!(advances+declines+flat>0))return []
  const all=advances+declines+flat
  return [{label:'上涨',count:advances,share:advances/all*100,tone:'up'},{label:'平盘',count:flat,share:flat/all*100},{label:'下跌',count:declines,share:declines/all*100,tone:'down'}]
}
/** The day's breadth beside its counts: the share that rose, the median change, the large moves and the share over five sessions. */
export function breadthStats(figures:MarketFigures|undefined):readonly Stat[]{
  if(!figures)return []
  const {upPct,medianPct,upBig,downBig,upPct5}=figures
  return said([
    upPct!==undefined&&{label:'上涨家数占比',value:upPct.toFixed(1)+'%'},
    move('涨跌中位数',medianPct),
    upBig!==undefined&&{label:'涨幅不低于 9.8%',value:upBig+' 只',tone:'up' as const},
    downBig!==undefined&&{label:'跌幅不低于 9.8%',value:downBig+' 只',tone:'down' as const},
    upPct5!==undefined&&{label:'近 5 日平均上涨占比',value:upPct5.toFixed(1)+'%'},
  ])
}
/**
 * What is usually read as the market's mood, as counts: the closes at the
 * price limit and the day before's, the limit-ups that did not hold, the
 * runs of limit-up closes, how the day before's limit-ups fared and the
 * turnover against its own means. The share that held is the one ratio
 * worked out here, and says how.
 */
export function moodStats(view:Pick<MarketView,'figures'|'sessions'|'streakTop'>):readonly Stat[]{
  const f=view.figures
  if(!f)return []
  const before=(value:number|undefined)=>value===undefined?undefined:'前一交易日 '+value
  const against=(label:string,mean:number|undefined)=>f.amount!==undefined&&!!mean&&move(label,(f.amount/mean-1)*100)
  return said([
    f.limitUp!==undefined&&{label:'涨停',value:f.limitUp+' 只',tone:'up' as const,note:before(f.limitUpPrev)},
    f.limitDown!==undefined&&{label:'跌停',value:f.limitDown+' 只',tone:'down' as const,note:before(f.limitDownPrev)},
    f.limitBroken!==undefined&&{label:'炸板',value:f.limitBroken+' 只',note:'盘中触及涨停、收盘未封住'},
    f.limitUp!==undefined&&f.limitBroken!==undefined&&f.limitUp+f.limitBroken>0&&
      {label:'封板率',value:(f.limitUp/(f.limitUp+f.limitBroken)*100).toFixed(1)+'%',note:'涨停 ÷（涨停 + 炸板）'},
    f.streak2!==undefined&&{label:'连板 2 天及以上',value:f.streak2+' 只',note:f.streak3===undefined?undefined:'其中 3 天及以上 '+f.streak3+' 只'},
    f.streakMax!==undefined&&f.streakMax>=2&&{label:'最高连板',value:f.streakMax+' 天',note:view.streakTop},
    f.prevUpAvg!==undefined&&!!f.prevUpCount&&move('前一日涨停股当日平均',f.prevUpAvg,
      f.prevUpCount+' 只有成交'+(f.prevUpUpPct===undefined?'':'，'+f.prevUpUpPct.toFixed(1)+'% 上涨')),
    f.amount!==undefined&&{label:'两市成交额',value:yi(f.amount)},
    against('成交额较近 5 日均值',f.amountAvg5),
    against('成交额较近 '+(view.sessions??20)+' 日均值',f.amountAvg20),
  ])
}
/** Where all stocks, weighted alike, stand against their own recent sessions. */
export function trendStats(view:Pick<MarketView,'figures'|'sessions'>):readonly Stat[]{
  const f=view.figures, n=view.sessions??20
  if(!f)return []
  return said([
    move('全市场等权 近 5 日',f.ret5),move('全市场等权 近 '+n+' 日',f.ret20),
    move('等权收盘较 '+n+' 日均值',f.vsMa20),
    move('个股中位数 近 5 日',f.median5),move('个股中位数 近 '+n+' 日',f.median20),
  ])
}
/** How the states are told apart, one to a line: what the mean did, where the close is, the name. */
export const stateRules:readonly (readonly [mean:string,close:string,name:string])[]=[['向上','均线上方','上升'],['向上','均线下方','回落'],
  ['走平','不论上下','震荡'],['向下','均线上方','反弹'],['向下','均线下方','下跌']]
/** The spans the index table states, and each index's move over them; a span no index states is left out. */
const spans:readonly (readonly [string,typeof moveKeys[number]])[]=[['当日','pct'],['近 5 日','ret5'],['近 20 日','ret20'],['近 60 日','ret60'],
  ['较 20 日均线','vsMa20'],['较 60 日均线','vsMa60'],['较 60 日最高收盘','offHigh60']]
export function indexTable(indices:readonly IndexQuote[]):Readonly<{spans:readonly string[];rows:readonly Readonly<{name:string;date:string;close:string;moves:readonly (Readonly<{text:string;value:number;heat:number}>|undefined)[]}>[]}>{
  const kept=spans.filter(([,key])=>indices.some(quote=>quote[key]!==undefined))
  const most=kept.map(([,key])=>Math.max(...indices.map(quote=>Math.abs(quote[key]??0)),1e-9))
  return {spans:kept.map(([name])=>name),rows:indices.map(quote=>({name:quote.name,date:quote.date,close:quote.close.toFixed(2),
    moves:kept.map(([,key],i)=>{
      const value=quote[key]
      return value===undefined?undefined:{text:signed(value),value,heat:Math.round(12+Math.abs(value)/most[i]*48)}
    })}))}
}

/** The session in progress, as snapshots taken before its close: the indices' prices and the market's counts at their own times. */
export type LiveMarket=Readonly<{stamp:string;quotes:ReadonlyMap<string,Readonly<{price:number;pct:number}>>;session?:MarketSession}>
type LiveQuote=Readonly<{trade_time:string;name:string;price:number;pct_chg:number}>
type LiveBreadth=Readonly<{trade_time:string;advances:number;declines:number;flat:number;median_pct:number;amount_yi:number;limit_up?:number|null;limit_down?:number|null}>
/**
 * What the snapshots add to the closed view: nothing unless they are of a day
 * after its session, since a session that has been synced is final and its
 * snapshots are not. The counts become one more session, marked with the
 * time they were taken.
 */
export function liveMarket(view:Pick<MarketView,'date'>,quotes:readonly LiveQuote[],broad:LiveBreadth|undefined):LiveMarket|undefined{
  // The snapshots are read like anything else the service sends: a row without its time or its figures is no row.
  const stamped=(row:unknown):row is {trade_time:string}=>typeof (row as {trade_time?:unknown}|null)?.trade_time==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test((row as {trade_time:string}).trade_time)
  const whole=(value:unknown):value is number=>typeof value==='number'&&Number.isSafeInteger(value)&&value>=0
  const real=(value:unknown):value is number=>typeof value==='number'&&Number.isFinite(value)
  const fresh=quotes.filter(quote=>stamped(quote)&&quote.trade_time.slice(0,10)>view.date&&typeof quote.name==='string'&&real(quote.price)&&real(quote.pct_chg))
  const counted=stamped(broad)&&broad.trade_time.slice(0,10)>view.date&&whole(broad.advances)&&whole(broad.declines)&&whole(broad.flat)?broad:undefined
  const stamp=[...fresh.map(quote=>quote.trade_time),...(counted?[counted.trade_time]:[])].sort().at(-1)
  if(!stamp)return undefined
  return {stamp,quotes:new Map(fresh.map(quote=>[quote.name,{price:quote.price,pct:quote.pct_chg}])),
    ...(counted?{session:{date:counted.trade_time.slice(0,10),advances:counted.advances,declines:counted.declines,flat:counted.flat,
      ...(real(counted.median_pct)?{medianPct:counted.median_pct}:{}),...(real(counted.amount_yi)&&counted.amount_yi>=0?{amount:counted.amount_yi}:{}),
      ...(whole(counted.limit_up)?{limitUp:counted.limit_up}:{}),...(whole(counted.limit_down)?{limitDown:counted.limit_down}:{}),live:counted.trade_time.slice(11,16)}}:{})}
}
/**
 * What a snapshot taken at this time of day is called. After the close it is
 * the day's last snapshot and no longer 盘中, though still not the synced
 * close: one word for it wherever the page shows it.
 */
export const livePhase=(time:string)=>time>='15:00'?'收盘快照':'盘中'
/** The same with the time, where there is room for it. */
export const liveLabel=(time:string)=>time>='15:00'?'收盘快照':'盘中 '+time

export function createMarketClient(request:typeof fetch=(url,options)=>fetch(url,options)) {
  return {
    async market(signal?:AbortSignal):Promise<MarketView|null> {
      const deadline=AbortSignal.timeout(25_000)
      const response=await request('/api/tradingagents/data?market=1',{credentials:'same-origin',cache:'no-store',
        signal:signal?AbortSignal.any([signal,deadline]):deadline})
      if(response.status===401||response.status===403)throw new DataRefusal(response.status===401?'UNAUTHORIZED':'FORBIDDEN')
      const raw=obj(await response.json().catch(()=>null))
      if(!response.ok||raw?.ok!==true)throw Error('暂时读不到市场数据。')
      return parseMarket(raw)
    },
  }
}
