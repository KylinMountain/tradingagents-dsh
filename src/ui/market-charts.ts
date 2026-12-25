// The geometry of the market page's charts: columns for the sessions of a
// window and a line for an index's closes. Numbers in, numbers out; nothing
// here judges what a column or a line means.
import type {IndexCloses,MarketSession} from './market-api.ts'

/** A column of one session: what stands above the line and what hangs below it, in the same unit. */
export type Column=Readonly<{date:string;up?:number;down?:number;live?:string}>
/** The sessions that say at least one of the two; a session that says neither is no column. */
export function columns(sessions:readonly MarketSession[],up:(s:MarketSession)=>number|undefined,down?:(s:MarketSession)=>number|undefined):Column[]{
  return sessions.flatMap(s=>{
    const above=up(s), below=down?.(s)
    return above===undefined&&below===undefined?[]:[{date:s.date,...(above===undefined?{}:{up:above}),...(below===undefined?{}:{down:below}),...(s.live?{live:s.live}:{})}]
  })
}
/** A signed figure as a column: a rise above the line, a fall below it. */
export const signedColumn=(value:number|undefined)=>value===undefined?[undefined,undefined] as const:[Math.max(value,0),Math.max(-value,0)] as const

const leads=[1,1.2,1.5,2,2.5,3,4,5,6,8,10]
/** The top of a scale: the nearest figure at or over the value that reads as a round one, so the tallest column nearly fills the chart. */
export function roundTop(value:number):number{
  if(!(value>0))return 1
  const power=10**Math.floor(Math.log10(value)), lead=value/power
  return Number(((leads.find(step=>lead<=step+1e-9)??10)*power).toPrecision(12))
}
/** The top of the scale both sides of a chart share, so a column above the line and one below it of the same height are the same count. */
export const columnTop=(list:readonly Column[])=>roundTop(Math.max(0,...list.flatMap(column=>[column.up??0,column.down??0])))

/** The mean of the closed sessions' columns above the line: a snapshot of a session in progress is not a day's figure. */
export function closedMean(list:readonly Column[]):number|undefined{
  const closed=list.filter(column=>!column.live&&column.up!==undefined)
  return closed.length>1?closed.reduce((sum,column)=>sum+(column.up as number),0)/closed.length:undefined
}

/** An index's closes as the change in percent from the first of them, with one more point when a snapshot of a later day is given. */
export function rebased(index:IndexCloses,live?:Readonly<{date:string;price:number}>):Readonly<{date:string;close:number;pct:number;live?:boolean}>[]{
  const base=index.closes[0]?.close
  if(!base)return []
  const points=index.closes.map(point=>({...point,pct:(point.close/base-1)*100}))
  return live&&live.date>(index.closes.at(-1)?.date??'')?[...points,{date:live.date,close:live.price,pct:(live.price/base-1)*100,live:true}]:points
}
/** The range every index's line is drawn in, so the small charts beside each other are on one scale. Zero is always inside it. */
export function sharedRange(lines:readonly (readonly Readonly<{pct:number}>[])[]):readonly [number,number]{
  const all=lines.flatMap(line=>line.map(point=>point.pct))
  const low=Math.min(0,...all), high=Math.max(0,...all)
  return high-low<1e-9?[-1,1]:[low,high]
}
/** A line through the points in a box of the given size, the range's top at the box's top. */
export function linePath(points:readonly Readonly<{pct:number}>[],[low,high]:readonly [number,number],width:number,height:number):string{
  if(points.length<2)return ''
  const x=(i:number)=>i/(points.length-1)*width, y=(pct:number)=>(high-pct)/(high-low)*height
  return points.map((point,i)=>(i?'L':'M')+x(i).toFixed(2)+' '+y(point.pct).toFixed(2)).join('')
}
