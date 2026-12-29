import {evidenceParts} from './report-view.ts'
import type {TerminalEvidence,TerminalRun} from './terminal-model.ts'

/** The items on who traded the stock, read back as the Host words them. An item worded another way gives nothing to draw. */

export type Listing=Readonly<{day:string;reason:string;net?:string;value:number;seats?:string}>
export type BlockTrade=Readonly<{day:string;price:string;against?:string;amount?:string;buyer?:string;seller?:string}>
export type Balance=Readonly<{day:string;text:string;value:number}>
/** `off`: the stock was taken off margin trading since, and the balance is its last. */
export type Margin=Readonly<{now:Balance;off?:true;moves:readonly Readonly<{name:string;text:string;value:number}>[];series:readonly Balance[]}>
/** `left`: how many more there were than the item has room to state. */
type Drawn<T>=Readonly<{id:string;sessions?:string;left?:string;rows:readonly T[]}>
export type TradingFacts=Readonly<{list?:Drawn<Listing>;block?:Drawn<BlockTrade>;margin?:Readonly<{id:string}>&Margin}>

const units:Readonly<Record<string,number>>={'亿元':1e8,'万元':1e4,'元':1}
const amount=String.raw`([+-]?\d+(?:\.\d+)?) (亿元|万元|元)`
const yuan=(number:string,unit:string)=>Math.round(Number(number)*units[unit])
const itemOf=(run:Pick<TerminalRun,'evidence'>,name:string)=>run.evidence?.find(item=>item.id.startsWith('flow-'+name+'-'))
function drawn<T>(item:TerminalEvidence|undefined,read:(fact:string)=>T|undefined):Drawn<T>|undefined{
  if(!item)return undefined
  const {meta,facts}=evidenceParts(item.summary), rows=facts.flatMap(fact=>read(fact)??[])
  const left=/；其余 (\d+) [条笔]略。$/.exec(item.summary)?.[1]
  return rows.length?{id:item.id,sessions:/(\d+) 个交易日/.exec(meta)?.[1],...(left?{left}:{}),rows}:undefined
}

function listing(fact:string):Listing|undefined{
  const head=/^\d{4}-(\d\d-\d\d) 「(.+?)」/.exec(fact), net=new RegExp('净额 '+amount).exec(fact), seats=/买入前五中机构专用 (\d+) 席、卖出前五中机构专用 (\d+) 席/.exec(fact)
  return head?{day:head[1],reason:head[2],value:net?yuan(net[1],net[2]):0,...(net?{net:net[1]+' '+net[2]}:{}),...(seats?{seats:'机构专用 买 '+seats[1]+' 席、卖 '+seats[2]+' 席'}:{})}:undefined
}
function blockTrade(fact:string):BlockTrade|undefined{
  const head=/^\d{4}-(\d\d-\d\d) 成交价 ([\d.]+)/.exec(fact)
  if(!head)return undefined
  const against=/，((?:折价|溢价)(?: [\d.]+%|不足 0\.01%)|与收盘持平)/.exec(fact)?.[1], paid=new RegExp('，成交 '+amount).exec(fact)
  const [buyer,seller]=['买方','卖方'].map(side=>new RegExp('，'+side+' ([^，]+)').exec(fact)?.[1])
  return {day:head[1],price:head[2],...(against?{against}:{}),...(paid?{amount:paid[1]+' '+paid[2]}:{}),...(buyer?{buyer}:{}),...(seller?{seller}:{})}
}
function margin(item:TerminalEvidence|undefined):TradingFacts['margin']{
  const text=item?.summary??'', now=new RegExp('融资余额 '+amount+'（(\\d{4}-\\d\\d-\\d\\d)）').exec(text)
  if(!item||!now)return undefined
  const moves=[...text.matchAll(new RegExp('较 (\\d+) 个交易日前 '+amount+'(?:（([+-][\\d.]+%)）)?','g'))].map(([,days,number,unit,share])=>
    ({name:'较 '+days+' 个交易日前',text:number+' '+unit+(share?'（'+share+'）':''),value:yuan(number,unit)}))
  const series=[...(/融资余额由远到近为 ([^；。]+)/.exec(text)?.[1]??'').matchAll(new RegExp('(\\d{4}-\\d\\d-\\d\\d) '+amount,'g'))].map(([,day,number,unit])=>({day,text:number+' '+unit,value:yuan(number,unit)}))
  return {id:item.id,now:{day:now[3],text:now[1]+' '+now[2],value:yuan(now[1],now[2])},...(/已不是融资融券标的/.test(text)?{off:true as const}:{}),moves,series}
}

/** What a study has on who traded the stock; a kind the stock has none of is left out. */
export function tradingFacts(run:Pick<TerminalRun,'evidence'>):TradingFacts{
  const list=drawn(itemOf(run,'list'),listing), block=drawn(itemOf(run,'block'),blockTrade), balances=margin(itemOf(run,'margin'))
  return {...(list?{list}:{}),...(block?{block}:{}),...(balances?{margin:balances}:{})}
}

/** The balances as a line in a box of 100 by 100, the lowest at the foot. Nothing when there is no line to draw. */
export function balanceLine(series:readonly Balance[]):string|undefined{
  const values=series.map(point=>point.value), low=Math.min(...values), span=Math.max(...values)-low
  return values.length<3?undefined:'M'+values.map((value,i)=>Number((i/(values.length-1)*100).toFixed(2))+' '+(span?Number(((1-(value-low)/span)*100).toFixed(2)):50)).join('L')
}
