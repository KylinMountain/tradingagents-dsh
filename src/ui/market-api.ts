// The market at its last closed session, for the strip above every page: the
// main indices and the market's own figures. Counts and closes of what
// already happened; nothing here is about one stock.
import {DataRefusal} from './data-api.ts'

export type IndexQuote={name:string;date:string;close:number;pct?:number}
export type MarketFigures={advances?:number;declines?:number;flat?:number;upPct?:number;medianPct?:number;amount?:number;limitUp?:number;limitDown?:number}
export type MarketView={date:string;indices:readonly IndexQuote[];figures?:MarketFigures;facts:readonly string[]}

const obj=(v:unknown):Record<string,unknown>|null=>v!==null&&typeof v==='object'&&!Array.isArray(v)?v as Record<string,unknown>:null
const day=(v:unknown):v is string=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)
const num=(v:unknown)=>typeof v==='number'&&Number.isFinite(v)?v:undefined
const figureKeys=['advances','declines','flat','upPct','medianPct','amount','limitUp','limitDown'] as const

/** null when the Host has no market for the day, or sent one that says nothing. */
export function parseMarket(raw:unknown):MarketView|null {
  const v=obj(obj(raw)?.market)
  if(!v||!day(v.date))return null
  const indices=(Array.isArray(v.indices)?v.indices:[]).flatMap(item=>{
    const x=obj(item), close=num(x?.close)
    if(!x||typeof x.name!=='string'||!x.name||!day(x.date)||close===undefined)return []
    return [{name:x.name.slice(0,20),date:x.date,close,...(num(x.pct)===undefined?{}:{pct:num(x.pct)})}]
  }).slice(0,10)
  const given=obj(v.figures)
  const figures=given?Object.fromEntries(figureKeys.flatMap(key=>num(given[key])===undefined?[]:[[key,num(given[key])]])) as MarketFigures:undefined
  const facts=(Array.isArray(v.facts)?v.facts:[]).filter((fact):fact is string=>typeof fact==='string'&&!!fact.trim()).slice(0,12).map(fact=>fact.slice(0,200))
  if(!indices.length&&!facts.length)return null
  return {date:v.date,indices,...(figures&&Object.keys(figures).length?{figures}:{}),facts}
}

const signed=(value:number)=>(value>0?'+':'')+value.toFixed(2)+'%'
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
