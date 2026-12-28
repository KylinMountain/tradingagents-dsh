// One board session by session: the index chained from its members' median
// change of the day, what it is drawn from, and the figures beside it. The
// service works the series out; here it is read, worded and laid out.
import {DataRefusal} from './data-api.ts'
import {linePath,roundTop,sharedRange} from './market-charts.ts'
import {liveLabel,signed,toneOf,yi,type Stat} from './market-api.ts'

/** One session: index is 100 at the first, pct the median member's change, upPct the share that rose, count those that traded, amount in 亿元. live is the time of a snapshot of a session under way. */
export type BoardDay={date:string;index:number;pct:number;upPct?:number;count:number;amount?:number;live?:string}
/** date is the last closed session, which ret5, ret20 and ret60 are of: the medians of the members' own changes, as the board list has them. */
export type BoardSeries={board:string;date:string;kind:'concept'|'industry';asOf?:string;members?:number;ret5?:number;ret20?:number;ret60?:number;days:readonly BoardDay[]}

const obj=(v:unknown):Record<string,unknown>|null=>v!==null&&typeof v==='object'&&!Array.isArray(v)?v as Record<string,unknown>:null
const day=(v:unknown):v is string=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)
const num=(v:unknown)=>typeof v==='number'&&Number.isFinite(v)?v:undefined
const given=<T extends object>(value:T)=>Object.fromEntries(Object.entries(value).filter(([,v])=>v!==undefined)) as T

/** null when the Host has no series of the board: a service from before them, or a board it does not summarise. */
export function parseBoardSeries(raw:unknown):BoardSeries|null{
  const v=obj(obj(raw)?.series)
  if(!v||typeof v.board!=='string'||!v.board||!day(v.date))return null
  let last=''
  const days=(Array.isArray(v.days)?v.days:[]).flatMap(item=>{
    const x=obj(item), index=num(x?.index), pct=num(x?.pct), count=num(x?.count)
    if(!x||!day(x.date)||x.date<=last||index===undefined||!(index>0)||pct===undefined||!count)return []
    last=x.date
    return [given({date:x.date,index,pct,upPct:num(x.upPct),count,amount:num(x.amount),live:typeof x.live==='string'&&/^\d{2}:\d{2}$/.test(x.live)?x.live:undefined}) as BoardDay]
  }).slice(-121)
  if(days.length<2)return null
  return given({board:v.board.slice(0,40),date:v.date,kind:v.kind==='concept'?'concept' as const:'industry' as const,asOf:day(v.asOf)?v.asOf:undefined,
    members:num(v.members),ret5:num(v.ret5),ret20:num(v.ret20),ret60:num(v.ret60),days}) as BoardSeries
}

const short=(date:string)=>date.slice(5)
/** What the board did, as figures: the newest session, and the windows up to the last close. */
export function trendFigures(view:BoardSeries):readonly Stat[]{
  const now=view.days.at(-1) as BoardDay, when=now.live?liveLabel(now.live):undefined
  const over=(label:string,value:number|undefined):readonly Stat[]=>value===undefined?[]:
    [{label,value:signed(value),tone:toneOf(value),...(now.live?{note:short(view.date)+' 收盘'}:{})}]
  return [{label:'当日',value:signed(now.pct),tone:toneOf(now.pct),...(when?{note:when}:{})},
    ...over('5 日',view.ret5),...over('20 日',view.ret20),...over('60 日',view.ret60),
    ...(now.upPct===undefined?[]:[{label:'当日上涨占比',value:now.upPct.toFixed(1)+'%',...(when?{note:when}:{})}])]
}
/** One session in words, for the line over the chart and for a screen reader. */
export function dayReading(d:BoardDay):readonly Stat[]{
  return [{label:'点位',value:d.index.toFixed(2)},{label:'当日',value:signed(d.pct),tone:toneOf(d.pct)},
    ...(d.upPct===undefined?[]:[{label:'上涨',value:d.upPct.toFixed(0)+'%'}]),
    ...(d.amount===undefined?[]:[{label:d.live?'截至快照成交':'成交',value:d.amount<10?d.amount.toFixed(1)+' 亿':yi(d.amount)}])]
}
/** What the line, the members and the figures are, each said once. */
export function trendNote(view:BoardSeries):string{
  const windows=[['5',view.ret5],['20',view.ret20],['60',view.ret60]].filter(([,value])=>value!==undefined).map(([label])=>label)
  return '按当前成分股回算，'+(view.asOf?'成分截至 '+view.asOf:'成分按当前分类')+(view.members?'，共 '+view.members+' 只':'')+'。'
    +'走势线从 '+short(view.days[0].date)+' 的 100 起，每天按成分股涨跌的中位数连乘。'
    +(windows.length?windows.join('、')+' 日的涨跌是成分股各自区间涨跌的中位数，不等于走势线上同一段的涨跌。':'')
}

/** The chart in a box as wide as it has sessions and 100 high: the line above, the turnover below, each session a column of one. */
export const plot={top:3,line:66,bars:78}
const apart=8 // two marks nearer than this would run into each other
export function trendGeometry(days:readonly BoardDay[]){
  const points=days.map(d=>({pct:d.index-100})), range=sharedRange([points])
  const amounts=days.map(d=>d.amount??0), most=Math.max(0,...amounts), top=roundTop(most)
  const y=(index:number)=>plot.top+(range[1]-(index-100))/(range[1]-range[0])*plot.line
  const base=y(100), levels=points.map(p=>p.pct+100), ends=[Math.max(...levels),Math.min(...levels)].filter(level=>Math.abs(y(level)-base)>=apart)
  return {path:linePath(points,range,days.length-1,plot.line),base,y,bars:amounts.map(amount=>amount/top*(100-plot.bars)),
    marks:[{text:'100',at:base},...ends.map(level=>({text:level.toFixed(1),at:y(level)})),...(most>0?[{text:top.toLocaleString('en-US')+' 亿',at:plot.bars}]:[])]}
}

export function createSeriesClient(request:typeof fetch=(url,options)=>fetch(url,options)){
  return async(board:string,signal?:AbortSignal):Promise<BoardSeries|null>=>{
    const deadline=AbortSignal.timeout(35_000)
    const response=await request('/api/tradingagents/data?'+new URLSearchParams({boardSeries:board}),{credentials:'same-origin',cache:'no-store',
      signal:signal?AbortSignal.any([signal,deadline]):deadline})
    if(response.status===401||response.status===403)throw new DataRefusal(response.status===401?'UNAUTHORIZED':'FORBIDDEN')
    const raw=obj(await response.json().catch(()=>null))
    if(!response.ok||raw?.ok!==true)throw Error('暂时读不到这个板块的走势。')
    return parseBoardSeries(raw)
  }
}
