// What the watchlist says of the companies' reports. Dates and the companies'
// own figures; a planned day is worded as a plan.
import {pctRange,reportName,signedPct,wanRange,yuan} from '../host/earnings.mjs'

type Range={min?:number;max?:number}
type Planned={period:string;on:string;before?:string}
export type Earnings={next?:readonly Planned[];
  forecast?:{period:string;published:string;type?:string;change?:Range;profit?:Range;revised?:boolean}
  express?:{period:string;published:string;revenue?:number;profit?:number;profitYoY?:number}}

const obj=(v:unknown):Record<string,unknown>|null=>v!==null&&typeof v==='object'&&!Array.isArray(v)?v as Record<string,unknown>:null
const day=(v:unknown):v is string=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)
const figure=(v:unknown)=>typeof v==='number'&&Number.isFinite(v)?v:undefined
const range=(v:unknown):Range|undefined=>{
  const r=obj(v), min=figure(r?.min), max=figure(r?.max)
  return min===undefined&&max===undefined?undefined:{...(min===undefined?{}:{min}),...(max===undefined?{}:{max})}
}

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
      change:range(f.change),profit:range(f.profit),revised:f.revised===true}}:{}),
    ...(q&&day(q.period)&&day(q.published)?{express:{period:q.period,published:q.published,revenue:figure(q.revenue),profit:figure(q.profit),profitYoY:figure(q.profitYoY)}}:{})}
}

/** The reports still to come, by day; those of one day together: a year and a first quarter often are. */
function byDay(e:Earnings|undefined,today:string):{on:string;reports:readonly Planned[]}[] {
  const ahead=(e?.next??[]).filter(x=>x.on>=today).sort((a,b)=>a.on.localeCompare(b.on)||a.period.localeCompare(b.period))
  return [...new Set(ahead.map(x=>x.on))].map(on=>({on,reports:ahead.filter(x=>x.on===on)}))
}

export const beijingToday=(ms=Date.now())=>new Date(ms+8*3_600_000).toISOString().slice(0,10)
const stripDays=14
export type Due={symbol:string;name:string;on:string;report:string}
/** Every report the watched stocks plan for the next 14 days, today included, by date. */
export function dueSoon(items:readonly {symbol:string;name:string;earnings?:Earnings}[],today=beijingToday()):Due[] {
  const last=new Date(Date.parse(today)+stripDays*86_400_000).toISOString().slice(0,10)
  return items.flatMap(item=>byDay(item.earnings,today).filter(d=>d.on<=last)
    .map(d=>({symbol:item.symbol,name:item.name,on:d.on,report:d.reports.map(x=>reportName(x.period)).join('、')}))).sort((a,b)=>a.on.localeCompare(b.on))
}

/** The next planned day: 年报 预约 01-08 披露（原定 03-30）. Of two reports that day, the one that moved says so itself. */
export function planText(e:Earnings|undefined,today=beijingToday()):string|null {
  const next=byDay(e,today)[0]
  if(!next)return null
  const was=(x:Planned)=>x.before?'（原定 '+x.before.slice(5)+'）':''
  const shared=next.reports.every(x=>x.before===next.reports[0].before)
  return next.reports.map(x=>reportName(x.period)+(shared?'':was(x))).join('、')+' 预约 '+next.on.slice(5)+' 披露'+(shared?was(next.reports[0]):'')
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
