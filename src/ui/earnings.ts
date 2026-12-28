// What the watchlist says of the companies' reports. Dates and the companies'
// own figures; a planned day is worded as a plan.
import {pctRange,reportName,signedPct,wanRange,yuan} from '../host/earnings.mjs'

type Planned={period:string;on:string;before?:string}
export type Earnings={next?:readonly Planned[];
  forecast?:{period:string;published:string;type?:string;change?:readonly number[];profit?:readonly number[];revised?:boolean}
  express?:{period:string;published:string;revenue?:number;profit?:number;profitYoY?:number}}

const obj=(v:unknown):Record<string,unknown>|null=>v!==null&&typeof v==='object'&&!Array.isArray(v)?v as Record<string,unknown>:null
const day=(v:unknown):v is string=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)
const ends=(v:unknown)=>Array.isArray(v)&&v.length>0&&v.length<=2&&v.every(Number.isFinite)?v as number[]:undefined
const figure=(v:unknown)=>typeof v==='number'&&Number.isFinite(v)?v:undefined

export function parseEarnings(raw:unknown):Earnings|undefined {
  const e=obj(raw)
  if(!e)return undefined
  const next=(Array.isArray(e.next)?e.next:[]).flatMap(value=>{
    const x=obj(value)
    return x&&day(x.period)&&day(x.on)?[{period:x.period,on:x.on,...(day(x.before)?{before:x.before}:{})}]:[]
  })
  const f=obj(e.forecast), q=obj(e.express)
  return {...(next.length?{next}:{}),
    ...(f&&day(f.period)&&day(f.published)?{forecast:{period:f.period,published:f.published,...(typeof f.type==='string'?{type:f.type}:{}),
      change:ends(f.change),profit:ends(f.profit),revised:f.revised===true}}:{}),
    ...(q&&day(q.period)&&day(q.published)?{express:{period:q.period,published:q.published,revenue:figure(q.revenue),profit:figure(q.profit),profitYoY:figure(q.profitYoY)}}:{})}
}

/** The reports planned for the soonest day: a year and a first quarter are often published together. */
function soonest(e:Earnings|undefined,today:string):{on:string;name:string;before?:string}|undefined {
  const ahead=(e?.next??[]).filter(x=>x.on>=today).sort((a,b)=>a.on.localeCompare(b.on)||a.period.localeCompare(b.period))
  const same=ahead.filter(x=>x.on===ahead[0].on)
  return ahead.length?{on:ahead[0].on,name:same.map(x=>reportName(x.period)).join('、'),...(ahead[0].before?{before:ahead[0].before}:{})}:undefined
}

export const beijingToday=(ms=Date.now())=>new Date(ms+8*3_600_000).toISOString().slice(0,10)
const stripDays=14
export type Due={symbol:string;name:string;on:string;report:string}
/** The watched stocks with a report planned in the next 14 days, today included, by date. */
export function dueSoon(items:readonly {symbol:string;name:string;earnings?:Earnings}[],today=beijingToday()):Due[] {
  const last=new Date(Date.parse(today)+stripDays*86_400_000).toISOString().slice(0,10)
  return items.flatMap(item=>{
    const next=soonest(item.earnings,today)
    return next&&next.on<=last?[{symbol:item.symbol,name:item.name,on:next.on,report:next.name}]:[]
  }).sort((a,b)=>a.on.localeCompare(b.on))
}

/** The next planned day: 年报 预约 01-08 披露（原定 03-30）. */
export function planText(e:Earnings|undefined,today=beijingToday()):string|null {
  const next=soonest(e,today)
  return next?next.name+' 预约 '+next.on.slice(5)+' 披露'+(next.before?'（原定 '+next.before.slice(5)+'）':''):null
}

/** The latest of the forecast and the preliminary result, in the company's words and figures. */
export function resultText(e:Earnings|undefined):string|null {
  const f=e?.forecast, q=e?.express
  if(q&&(!f||q.published>=f.published)){
    const parts=[q.revenue!==undefined&&'营业收入 '+yuan(q.revenue),q.profit!==undefined&&'净利润 '+yuan(q.profit),q.profitYoY!==undefined&&'同比 '+signedPct(q.profitYoY)]
    return reportName(q.period)+'业绩快报 '+parts.filter(Boolean).join(' ')+' · '+q.published.slice(5)+' 公告'
  }
  if(!f)return null
  const range=f.change?pctRange(f.change):f.profit?'净利润 '+wanRange(f.profit):''
  return [reportName(f.period)+'业绩预告'+(f.revised?'（修正）':''),f.type,range].filter(Boolean).join(' ')+' · '+f.published.slice(5)+' 公告'
}
