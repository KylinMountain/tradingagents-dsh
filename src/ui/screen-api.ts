// The owner's screening rules: what the Host keeps and runs, and how the page words it.
import {conditionText,exact,maxConditions,maxPlan,noticeText,noticeTime,olderFigures,orderText,planParts,readPlan,readRule,scopeText} from '../host/screen-rule.mjs'
import {DataRefusal} from './data-api.ts'

export type Bound=Readonly<{field:string;min?:number;max?:number;/** The assistant chose the number: the owner's words gave none. */assumed?:true}>
export type AnyOf=Readonly<{any:readonly Bound[]}>
export type Condition=Bound|AnyOf
export type ScreenRule=Readonly<{scope:Readonly<{boards?:readonly string[];all_boards?:true;industries?:readonly string[];markets?:readonly string[];codes?:readonly string[];watchlist?:true;exclude_st?:true}>
  where:readonly Condition[];order?:Readonly<{field:string;desc:boolean}>}>
export type ScreenField=Readonly<{key:string;label:string;unit:string;group:string;means:string;asOf?:string;known?:number}>
export type ScreenStep=Readonly<{met:number;left:number;unknown:number}>
export type ScreenRow=readonly [symbol:string,name:string,industry:string,market:string,...(number|null)[]]
export type ScreenResult=Readonly<{date:string;stocks:number;inScope:number;total:number;boardsAsOf?:string;steps:readonly ScreenStep[];fields:readonly ScreenField[];rows:readonly ScreenRow[]}>
export type Screened=Readonly<{rule:ScreenRule;result:ScreenResult}>
type Stock=Readonly<{symbol:string;name:string}>
export type ScreenChange=Readonly<{since:string;entered:readonly Stock[];left:readonly Stock[]}>
/** Why, how to buy and when to leave, in the owner's own words. */
export type Plan=Readonly<{why?:string;buy?:string;exit?:string}>
/** When a rule runs by itself; daily: told of every day, not only when a stock came in. */
export type Daily=Readonly<{time:string;daily?:boolean}>
export type SavedScreen=Readonly<{id:string;name:string;rule:ScreenRule;plan?:Plan;auto?:Daily;result?:ScreenResult;change?:ScreenChange}>
export type Screens=Readonly<{items:readonly SavedScreen[];max:number;/** The rule just kept. */saved?:string;/** The file of rules could not be read and was put under this name. */setAside?:string}>
export type Vocabulary=Readonly<{date:string;fields:readonly ScreenField[]}>
export {conditionText,exact,maxConditions,maxPlan,noticeText,olderFigures,orderText,scopeText}
export const parts=planParts as readonly (readonly [keyof Plan,string])[]

const obj=(v:unknown):Record<string,unknown>|undefined=>v!==null&&typeof v==='object'&&!Array.isArray(v)?v as Record<string,unknown>:undefined
const list=(v:unknown):readonly unknown[]=>Array.isArray(v)?v:[]
const day=(v:unknown):v is string=>typeof v==='string'&&/^\d{4}-\d\d-\d\d$/.test(v)
const count=(v:unknown):v is number=>Number.isSafeInteger(v)&&(v as number)>=0
const symbol=(v:unknown):v is string=>typeof v==='string'&&/^\d{6}\.(?:SH|SZ)$/.test(v)

export function parseRule(raw:unknown):ScreenRule|undefined{return (readRule(raw) as {rule?:ScreenRule}).rule}
export function parseResult(raw:unknown,rule:ScreenRule):ScreenResult|undefined{
  const v=obj(raw), steps=list(v?.steps), fields=list(v?.fields)
  if(!v||!day(v.date)||!count(v.stocks)||!count(v.inScope)||!count(v.total)||steps.length!==rule.where.length||
    !steps.every(step=>{const s=obj(step);return count(s?.met)&&count(s.left)&&count(s.unknown)})||
    !fields.every(field=>{const f=obj(field);return !!f&&['key','label','unit'].every(key=>typeof f[key]==='string')&&(f.asOf===undefined||day(f.asOf))}))return undefined
  return {date:v.date,stocks:v.stocks,inScope:v.inScope,total:v.total,...(day(v.boardsAsOf)?{boardsAsOf:v.boardsAsOf}:{}),steps:steps as ScreenStep[],fields:fields as ScreenField[],
    rows:list(v.rows).filter(row=>Array.isArray(row)&&row.length===4+fields.length&&symbol(row[0])&&row.slice(1,4).every(x=>typeof x==='string')&&
      row.slice(4).every(x=>x===null||typeof x==='number')) as unknown as ScreenRow[]}
}
const stocks=(raw:unknown)=>list(raw).flatMap((item):Stock[]=>{const s=obj(item);return s&&symbol(s.symbol)&&typeof s.name==='string'?[{symbol:s.symbol,name:s.name}]:[]})
export function parseScreens(raw:unknown):Screens|null{
  const v=obj(obj(raw)?.screens)
  if(!v||!Array.isArray(v.items))return null
  const kept=obj(raw)?.saved
  return {...(typeof kept==='string'?{saved:kept}:{}),...(typeof v.setAside==='string'&&/^[\w.-]{1,80}$/.test(v.setAside)?{setAside:v.setAside}:{}),max:count(v.max)?v.max:v.items.length,items:v.items.flatMap((item):SavedScreen[]=>{
    const row=obj(item), rule=parseRule(row?.rule)
    if(!row||!rule||typeof row.id!=='string'||typeof row.name!=='string')return []
    const result=parseResult(row.result,rule), change=obj(row.change), plan=readPlan(row.plan) as Plan|undefined, auto=obj(row.auto)
    return [{id:row.id,name:row.name,rule,...(plan?{plan}:{}),...(auto&&noticeTime(auto.time)?{auto:{time:auto.time as string,...(auto.daily===true?{daily:true}:{})}}:{}),...(result?{result}:{}),...(result&&change&&day(change.since)?{change:{since:change.since,entered:stocks(change.entered),left:stocks(change.left)}}:{})}]
  })}
}

/** The bounds of a rule one by one, with where each stands: the condition, and its place in an any. */
export const boundsOf=(rule:ScreenRule)=>rule.where.flatMap((condition,at)=>'any' in condition?condition.any.map((bound,nth)=>({bound,at,nth})):[{bound:condition,at,nth:undefined as number|undefined}])
/** What was typed for a bound: a number, none, or not a number. */
export const typed=(text:string):number|undefined|null=>{
  const bare=text.replace(/[\s,，]/g,'')
  return !bare?undefined:/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(bare)?Number(bare):null
}
/** The rule with its bounds replaced, those given as null taken out. A number the owner changed is the owner's own. */
export function withBounds(rule:ScreenRule,bounds:readonly (Bound|null)[]):ScreenRule{
  let i=0
  const where=rule.where.flatMap((condition):Condition[]=>{
    if(!('any' in condition)){const next=bounds[i++];return next?[next]:[]}
    const any=condition.any.flatMap(()=>{const next=bounds[i++];return next?[next]:[]})
    return any.length>1?[{any}]:any
  })
  return {...rule,where}
}
export const sameBound=(a:Bound,b:Bound)=>a.min===b.min&&a.max===b.max

/** The times a rule may be told of, beside the one it has. */
export const noticeTimes=(own?:string)=>['close','18:00','19:00','20:00','21:00','22:00','07:30','08:00','08:30','09:00',...(own?[own]:[])].filter((time,i,all)=>all.indexOf(time)===i)

/** What changed since the last session it was run on, in a line. */
export function changeText(change:ScreenChange):string{
  const some=(label:string,rows:readonly Stock[])=>rows.length?label+' '+rows.length+' 只（'+rows.slice(0,6).map(s=>s.name).join('、')+(rows.length>6?' 等':'')+'）':''
  const said=[some('新进',change.entered),some('离开',change.left)].filter(Boolean).join('，')
  return '和 '+change.since.slice(5)+' 比：'+(said||'没有变化')
}

const messages:Record<string,string>={SCREEN_BAD_RULE:'这条策略现在不能运行，请改一下条件。',SCREEN_NO_WATCHLIST:'自选股里没有可以筛选的股票。',SCREEN_NAME_INVALID:'名字要在 1 到 30 个字之间。',
  SCREEN_NAME_TAKEN:'已经有同名的策略了，换个名字。',SCREEN_FULL:'保存的策略已满，请先删除一些。',SCREEN_NOT_FOUND:'这条策略已经不在了。',SCREEN_CHANGED:'保存的策略后来改过，没有覆盖。可以换个名字另存。',CLOUD_NOT_OFFERED:'数据服务还不支持选股。',
  CLOUD_RATE_LIMITED:'筛选太频繁了，请一分钟后再试。',INVALID_INPUT:'提交内容无效。'}
export class ScreenRefusal extends Error {readonly code:string
  constructor(code:string){super(Object.hasOwn(messages,code)?messages[code]:new DataRefusal(code).message);this.code=code}
}
export type ScreenAction={action:'screen_save';name:string;rule:ScreenRule}
  /** In the place of one kept: without a name it keeps its own; was is the rule it was last known by. */|{action:'screen_save';id:string;rule:ScreenRule;name?:string;was?:ScreenRule}|{action:'screen_rename';id:string;name:string}|{action:'screen_rerun'|'screen_remove';id:string}
  /** The whole plan, or the switch: null is off. */|{action:'screen_plan';id:string;plan:Plan}|{action:'screen_auto';id:string;auto:Daily|null}
// Told of the saved rules each time one is changed on the page: a card in the conversation may be of one of them.
const listeners=new Set<(saved:Screens)=>void>()
export const onScreens=(tell:(saved:Screens)=>void)=>{listeners.add(tell);return ()=>{listeners.delete(tell)}}
export function createScreenClient(request:typeof fetch=(url,options)=>fetch(url,options)){
  async function call(query:string,action:unknown,signal?:AbortSignal):Promise<Record<string,unknown>>{
    const deadline=AbortSignal.timeout(35_000)
    const response=await request('/api/tradingagents/data'+query,{credentials:'same-origin',cache:'no-store',signal:signal?AbortSignal.any([signal,deadline]):deadline,
      ...(action?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(action)}:{})})
      .catch(error=>{throw signal?.aborted?error:new Error('DSH 没有响应，请稍后再试。')})
    if(response.status===401||response.status===403)throw new ScreenRefusal(response.status===401?'UNAUTHORIZED':'FORBIDDEN')
    const raw=obj(await response.json().catch(()=>null))
    if(raw?.ok!==true)throw new ScreenRefusal(typeof raw?.code==='string'?raw.code:'')
    return raw
  }
  const saved=(raw:unknown)=>{const value=parseScreens(raw);if(!value)throw new Error('DSH 未确认这次操作。');return value}
  return {
    async read(signal?:AbortSignal){return saved(await call('?screens=1',undefined,signal))},
    async act(action:ScreenAction,signal?:AbortSignal){const now=saved(await call('',action,signal));listeners.forEach(tell=>tell(now));return now},
    async run(rule:ScreenRule,signal?:AbortSignal):Promise<Screened>{
      const raw=await call('',{action:'screen_run',rule},signal), made=parseRule(raw.rule), result=made&&parseResult(raw.result,made)
      if(!made||!result)throw new Error('DSH 未确认这次操作。')
      return {rule:made,result}
    },
    async vocabulary(signal?:AbortSignal):Promise<Vocabulary>{
      const v=obj((await call('?screenFields=1',undefined,signal)).vocabulary)
      const fields=list(v?.fields).filter(field=>{const f=obj(field);return !!f&&['key','label','unit','group','means'].every(key=>typeof f[key]==='string')}) as ScreenField[]
      if(!v||!day(v.date)||!fields.length)throw new ScreenRefusal('CLOUD_UNAVAILABLE')
      return {date:v.date,fields}
    },
  }
}
