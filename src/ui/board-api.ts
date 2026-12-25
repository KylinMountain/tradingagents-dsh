// The boards of the day and a board's members: the service's statistics, and how the panel words them.
// Everything here is a count, a median, a rank or a sum of what already happened.
import {DataRefusal} from './data-api.ts'
import type {SectorSpot,Spot} from './useSpot.ts'

export type Board={name:string;code?:string;count:number;upPct?:number;medianPct?:number;upBig?:number;median5?:number;median20?:number;
  rank5?:number;rank20?:number;mainNet5?:number;mainRank?:number;mainUp?:number;mainCount?:number;mainTop?:number;mainTopName?:string;
  peMedian?:number;pbMedian?:number;/** Members' turnover that session, 亿元. */amount?:number}
export type BoardList={date:string;sessions?:number;kind:'concept'|'industry';asOf?:string;boards:readonly Board[]}
export type Member={symbol:string;name:string;pct?:number;ret5?:number;ret20?:number;rank20?:number;mainNet5?:number;pe?:number;pb?:number}
export type BoardMembers={date:string;sessions?:number;kind:'concept'|'industry';asOf?:string;board:{name:string;code?:string};members:readonly Member[]}

const obj=(v:unknown):Record<string,unknown>|null=>v!==null&&typeof v==='object'&&!Array.isArray(v)?v as Record<string,unknown>:null
const str=(v:unknown):v is string=>typeof v==='string'&&v.length>0
const day=(v:unknown):v is string=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)
const num=(v:unknown)=>typeof v==='number'&&Number.isFinite(v)?v:undefined
const symbolPattern=/^\d{6}\.(?:SH|SZ)$/
const pick=<K extends string>(row:Record<string,unknown>,keys:readonly K[])=>
  Object.fromEntries(keys.flatMap(key=>num(row[key])===undefined?[]:[[key,num(row[key])]])) as Partial<Record<K,number>>
const head=(v:Record<string,unknown>)=>({date:v.date as string,...(num(v.sessions)===undefined?{}:{sessions:num(v.sessions)}),
  kind:v.kind==='concept'?'concept' as const:'industry' as const,...(day(v.asOf)?{asOf:v.asOf}:{})})

/** null when the Host has no boards for the day. */
export function parseBoards(raw:unknown):BoardList|null {
  const v=obj(obj(raw)?.boards)
  if(!v||!day(v.date)||!Array.isArray(v.boards))return null
  const boards=v.boards.flatMap(item=>{
    const b=obj(item), count=num(b?.count)
    if(!b||!str(b.name)||count===undefined)return []
    return [{name:b.name.slice(0,40),...(str(b.code)?{code:b.code}:{}),count,
      ...pick(b,['upPct','medianPct','upBig','median5','median20','rank5','rank20','mainNet5','mainRank','mainUp','mainCount','mainTop','peMedian','pbMedian','amount'] as const),
      ...(str(b.mainTopName)?{mainTopName:b.mainTopName.slice(0,20)}:{})}]
  })
  return {...head(v),boards}
}
export function parseMembers(raw:unknown):BoardMembers|null {
  const v=obj(obj(raw)?.board), b=obj(v?.board)
  if(!v||!b||!day(v.date)||!str(b.name)||!Array.isArray(v.members))return null
  const members=v.members.flatMap(item=>{
    const m=obj(item)
    if(!m||!str(m.symbol)||!symbolPattern.test(m.symbol))return []
    return [{symbol:m.symbol,name:str(m.name)?m.name.slice(0,20):m.symbol,...pick(m,['pct','ret5','ret20','rank20','mainNet5','pe','pb'] as const)}]
  })
  return {...head(v),board:{name:b.name.slice(0,40),...(str(b.code)?{code:b.code}:{})},members}
}

export type BoardSort='ret20'|'ret5'|'day'|'flow'
export const boardSorts:readonly {id:BoardSort;label:string}[]=[
  {id:'ret20',label:'近 20 日'},{id:'ret5',label:'近 5 日'},{id:'day',label:'当日'},{id:'flow',label:'主力净额'}]
const sortKey:Record<BoardSort,(b:Board)=>number|undefined>={ret20:b=>b.median20,ret5:b=>b.median5,day:b=>b.medianPct,flow:b=>b.mainNet5}
/** Largest first; a board without the figure goes last, and ties keep the service's order. */
export function sortBoards(boards:readonly Board[],by:BoardSort,filter=''):readonly Board[] {
  const key=sortKey[by], text=filter.trim().toLowerCase()
  return boards.map((b,i)=>({b,i,v:key(b)})).filter(x=>!text||x.b.name.toLowerCase().includes(text))
    .sort((x,y)=>x.v===undefined||y.v===undefined?Number(x.v===undefined)-Number(y.v===undefined)||x.i-y.i:y.v-x.v||x.i-y.i).map(x=>x.b)
}

/**
 * What a board's tile is as large as: the money its members turned over. Every
 * tile must be measured alike, so where any board lacks it all go by member count.
 */
export function boardSizes(boards:readonly Board[]):{area:string;weight:(b:Board)=>number} {
  const known=boards.length>0&&boards.every(b=>b.amount!==undefined&&b.amount>=0)
  return known?{area:'成交额',weight:b=>b.amount??0}:{area:'成分股数',weight:b=>b.count}
}

/**
 * The closed day's boards with the live figures laid over them. One without a live row stays, with
 * nothing for the day: what it did the session before is not today's.
 */
export function liveBoards(closed:readonly Board[],rows:readonly Pick<SectorSpot,'board'|'count'|'median_pct'|'up_pct'|'amount_yi'>[]):readonly Board[] {
  if(!rows.length)return closed
  const live=new Map(rows.map(s=>[s.board,s])), known=new Set(closed.map(b=>b.name))
  const now=(b:Board|undefined,s:typeof rows[number]):Board=>({...b,name:s.board,count:s.count,medianPct:s.median_pct,upPct:s.up_pct,upBig:undefined,amount:s.amount_yi})
  return [...closed.map(b=>{const s=live.get(b.name);return s?now(b,s):{...b,medianPct:undefined,upPct:undefined,upBig:undefined,amount:undefined}}),
    ...rows.filter(s=>!known.has(s.board)).map(s=>now(undefined,s))]
}
/** A board's members likewise: a suspended stock has no live quote and is still a member. */
export function liveMembers(closed:readonly Member[],quotes:readonly Pick<Spot,'ts_code'|'name'|'pct_chg'>[]):readonly Member[] {
  if(!quotes.length)return closed
  const live=new Map(quotes.map(q=>[q.ts_code,q])), known=new Set(closed.map(m=>m.symbol))
  return [...closed.map(m=>{const q=live.get(m.symbol);return {...m,name:q?.name??m.name,pct:q?.pct_chg}}),
    ...quotes.filter(q=>!known.has(q.ts_code)).map(q=>({symbol:q.ts_code,name:q.name,pct:q.pct_chg}))]
}

const bare=(text:string)=>text.normalize('NFKC').replace(/\s+/g,'').toLowerCase()
/** The stocks a search names, by name or code. The exchange pads short names (五 粮 液, 万 科Ａ); nobody types them so. */
export const findMembers=(members:readonly Member[],search:string):Member[]=>members.filter(m=>bare(m.name).includes(bare(search))||bare(m.symbol).includes(bare(search)))
export const signedPct=(value:number|undefined)=>value===undefined?'—':(value>0?'+':'')+value.toFixed(2)+'%'
/** 万元 as 亿元, signed. */
export const signedYi=(wan:number|undefined)=>wan===undefined?'—':(wan>0?'+':'')+(wan/10_000).toFixed(2)+' 亿'
export const tone=(value:number|undefined)=>value===undefined||value===0?undefined:value>0?'up':'down'
export const kindWord=(kind:'concept'|'industry')=>kind==='concept'?'概念':'行业'
/** Where the membership comes from and of when, so no one reads it as history. */
export function basisNote(view:{kind:'concept'|'industry';asOf?:string;date:string;sessions?:number}):string {
  return view.date+' 收盘的统计，窗口 '+(view.sessions??20)+' 个交易日。'
    +(view.kind==='concept'?'概念'+(view.asOf?'成分截至 '+view.asOf:'按当前成分'):'行业按当前分类')+'。'
}
/** The message the owner sends to the conversation to study a member. */
export const studyRequest=(member:{symbol:string;name:string})=>
  '分析一下 '+(member.name===member.symbol?member.symbol:member.name+' '+member.symbol.slice(0,6))

export function createBoardClient(request:typeof fetch=(url,options)=>fetch(url,options)) {
  async function get(query:string,signal?:AbortSignal):Promise<unknown> {
    const deadline=AbortSignal.timeout(35_000)
    const response=await request('/api/tradingagents/data?'+query,{credentials:'same-origin',cache:'no-store',
      signal:signal?AbortSignal.any([signal,deadline]):deadline})
    if(response.status===401||response.status===403)throw new DataRefusal(response.status===401?'UNAUTHORIZED':'FORBIDDEN')
    const raw=obj(await response.json().catch(()=>null))
    if(raw?.ok===false)throw new DataRefusal(str(raw.code)?raw.code:'')
    if(!response.ok||raw?.ok!==true)throw Error('暂时读不到板块数据。')
    return raw
  }
  return {
    boards:async(signal?:AbortSignal)=>parseBoards(await get('boards=1',signal)),
    members:async(name:string,signal?:AbortSignal)=>parseMembers(await get(new URLSearchParams({board:name}).toString(),signal)),
  }
}
