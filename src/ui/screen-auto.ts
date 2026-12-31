// The saved rules' own daily run: what the Host keeps of it, and how the panel words it.
import type {Note} from './auto-store.ts'
import {DataRefusal} from './data-api.ts'
import {ScreenRefusal} from './screen-api.ts'
import {checkedAt} from './watch-auto.ts'

/** One rule's news. entered and left are missing when there was nothing to compare with; cut: it found more than one answer lists; late: caught up with after its time. */
export type ScreenNews=Readonly<{id:string;name:string;at:string;session:string;total:number;entered?:number;left?:number;cut?:true;late?:true;/** The figures it rests on that are of an earlier day. */older?:string}>
/** A rule's last run by itself; code: why it was not run. */
export type ScreenRun=Readonly<{id:string;at:string;session?:string;late?:true;code?:string}>
export type ScreenAuto=Readonly<{runs:readonly ScreenRun[];news?:Readonly<{at:string;rules:readonly ScreenNews[]}>}>

const obj=(v:unknown):Record<string,unknown>|undefined=>v!==null&&typeof v==='object'&&!Array.isArray(v)?v as Record<string,unknown>:undefined
const list=(v:unknown)=>(Array.isArray(v)?v:[]).flatMap(row=>{const r=obj(row);return r?[r]:[]})
const text=(v:unknown):v is string=>typeof v==='string'
const instant=(v:unknown):v is string=>text(v)&&Number.isFinite(Date.parse(v))
const day=(v:unknown):v is string=>text(v)&&/^\d{4}-\d\d-\d\d$/.test(v)
const count=(v:unknown):v is number=>Number.isSafeInteger(v)&&(v as number)>=0

export function parseScreenAuto(raw:unknown):ScreenAuto|null{
  const auto=obj(obj(raw)?.auto), news=obj(auto?.news)
  if(!auto||!Array.isArray(auto.runs))return null
  const rules=list(news?.rules).flatMap((r):ScreenNews[]=>text(r.id)&&text(r.name)&&instant(r.at)&&day(r.session)&&count(r.total)
    ?[{id:r.id,name:r.name,at:r.at,session:r.session,total:r.total,...(count(r.entered)&&count(r.left)?{entered:r.entered,left:r.left}:{}),...(r.cut===true?{cut:true}:{}),...(r.late===true?{late:true}:{}),...(text(r.older)&&r.older?{older:r.older}:{})}]:[])
  return {runs:list(auto.runs).flatMap((r):ScreenRun[]=>text(r.id)&&instant(r.at)&&(day(r.session)||text(r.code))?[{id:r.id,at:r.at,...(day(r.session)?{session:r.session}:{}),...(r.late===true?{late:true}:{}),...(text(r.code)?{code:r.code}:{})}]:[]),
    ...(instant(news?.at)&&rules.length?{news:{at:news!.at as string,rules}}:{})}
}
export function createScreenAutoClient(request:typeof fetch=(url,options)=>fetch(url,options)){
  async function call(action?:{action:'screen_auto_seen';at:string}):Promise<ScreenAuto>{
    const response=await request('/api/tradingagents/data'+(action?'':'?screenAuto=1'),{credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(15_000),
      ...(action?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(action)}:{})})
    const raw=obj(await response.json().catch(()=>null)), auto=response.ok&&raw?.ok===true?parseScreenAuto(raw):null
    if(!auto)throw text(raw?.code)?new DataRefusal(raw.code):new Error('DSH 未确认这次操作。')
    return auto
  }
  return {read:()=>call(),seen:(at:string)=>call({action:'screen_auto_seen',at})}
}

/** 选出 6 只，新进 2 只，离开 1 只. Counts and nothing made of them. */
export const newsText=(row:ScreenNews)=>(row.total?'选出 '+row.total+' 只':'没有选出股票')+(row.cut?'，超过一次能列出的数量，可以收窄条件':row.entered===undefined?'':'，新进 '+row.entered+' 只，离开 '+row.left+' 只')+(row.older?'（'+row.older+'）':'')
const session=(on:string)=>Number(on.slice(5,7))+' 月 '+Number(on.slice(8))+' 日收盘'
const titleOf=(rows:readonly ScreenNews[])=>{
  const same=rows.every(row=>row.session===rows[0].session), late=rows.every(row=>row.late)
  return (rows.length===1?'策略「'+rows[0].name+'」':rows.length+' 条策略')+(same?' · '+session(rows[0].session):'')+(late?'（补筛）':'')
}
const linesShown=4
/** The system's notification: once for the rules that were run together. notified: the newest it has told of. */
export function screenNotification(auto:ScreenAuto|undefined,notified:string):Note|null{
  const rows=auto?.news?.rules.filter(row=>row.at>notified)
  if(!rows?.length)return null
  return {at:auto!.news!.at,title:titleOf(rows),body:rows.length===1?newsText(rows[0]):rows.slice(0,linesShown).map(row=>row.name+'：'+newsText(row)).join('\n')+(rows.length>linesShown?'\n等 '+rows.length+' 条':'')}
}
/** The line above every page, for as long as the owner has not opened the rules or put it away. */
export function screenAlert(auto:ScreenAuto|undefined):{at:string;name?:string;text:string}|null{
  const news=auto?.news
  return !news?null:news.rules.length===1?{at:news.at,name:news.rules[0].name,text:newsText(news.rules[0])}
    :{at:news.at,text:news.rules.length+' 条策略有新结果：'+news.rules.map(row=>row.name).join('、')}
}
/** Beside a rule's switch: when it last ran by itself, or why it did not. */
export function runText(run:ScreenRun|undefined,now=Date.now()):{text:string;trouble?:true}|null{
  if(!run)return null
  const when=checkedAt(run.at,now)
  if(run.code==='SCREEN_NO_FIGURES'&&run.session)return {text:run.session.slice(5)+' 没有收盘数据，没有筛'}
  return run.code?{text:run.code==='SCREEN_NO_CLOSE'?when+' 没等到收盘数据，没有筛':when+' 没能筛选：'+new ScreenRefusal(run.code).message,trouble:true}
    :{text:when+(run.late?' 补筛 ':' 已筛 ')+run.session!.slice(5)+' 收盘'}
}
