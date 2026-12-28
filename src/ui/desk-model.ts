import {whereStated} from '../research/audit.mts'
import {localTurn,unreadableStudy,type ConversationTurn,type Turn} from './conversation.ts'
import {evidenceParts} from './report-view.ts'
import type {TeamFlow} from './research-activity.ts'
import type {ChartBar,TerminalEvidence,TerminalRun} from './terminal-model.ts'

/**
 * What the desk shows of a study. Every figure is read from the evidence the
 * Host froze into it; the moving averages are drawn from the study's own bars.
 */

export type Family='flow'|'market'|'fin'|'val'|'news'|'brd'
// The order is the palette's: neighbours were checked for colour-blind separation on the desk's dark ground.
export const families:readonly Readonly<{id:Family;code:string;name:string}>[]=[
  {id:'flow',code:'MF',name:'资金'},{id:'market',code:'GP',name:'日线'},{id:'fin',code:'FA',name:'财报'},
  {id:'val',code:'VAL',name:'估值'},{id:'news',code:'NEWS',name:'新闻公告'},{id:'brd',code:'MKT',name:'大盘板块'}]
const prefixes:readonly (readonly [string,Family])[]=[['flow-','flow'],['spot-','market'],['market-','market'],['bars-','market'],['chip-','market'],['fin-','fin'],['val-','val'],
  ['news-','news'],['notice-','news'],['mkt-','brd'],['brd-','brd']]
export const familyOf=(id:string):Family|undefined=>prefixes.find(([prefix])=>id.startsWith(prefix))?.[1]
const inOrder=(wanted:ReadonlySet<Family>)=>families.map(f=>f.id).filter(id=>wanted.has(id))
export const itemsOf=(run:Pick<TerminalRun,'evidence'>,family:Family)=>(run.evidence??[]).filter(item=>familyOf(item.id)===family)
export const presentFamilies=(run:Pick<TerminalRun,'evidence'>)=>inOrder(new Set((run.evidence??[]).flatMap(item=>familyOf(item.id)??[])))

// The items each analyst is handed, as the Host's evidenceFor routes them. A test holds the two together.
const routes:Readonly<Record<string,RegExp>>={
  market_analyst:/^(market|val|chip|mkt|brd)-/,volume_price_analyst:/^(market|flow|chip|mkt)-/,smart_money_analyst:/^(flow|chip|market|mkt|brd)-/,
  fundamentals_analyst:/^(fin|val|notice|brd)-/,news_analyst:/^(news|notice)-/,social_media_analyst:/^(news|notice)-/,
  macro_analyst:/^(mkt|brd|news|market|fin|val)-/}
/** The kinds a seat has before it: an analyst its own, any other seat all the study has. */
export function readsOf(role:string,evidence:readonly TerminalEvidence[]):readonly Family[]{
  const own=Object.hasOwn(routes,role)?evidence.filter(item=>routes[role].test(item.id)):[]
  return presentFamilies({evidence:own.length?own:evidence})
}

/** The study on the desk is the newest one that can be read; the question on it is simply the newest. */
export function deskStudy(rows:readonly Turn[]):ConversationTurn|undefined{
  return rows.findLast((row):row is ConversationTurn=>!localTurn(row)&&!!row.runId&&!unreadableStudy(row))
}

/** The published words of a study: the view, or the synthesis of one without. */
export const studyAnswer=(run:TerminalRun|undefined)=>run?.report?(run.report.proposal??run.report.synthesis)?.text:undefined

export type Piece=Readonly<{text:string;evidenceIds?:readonly string[];family?:Family}>
/** An answer cut at the figures the study's evidence states, each with the items that state it. */
export function answerPieces(text:string,evidence:readonly TerminalEvidence[]):Piece[]{
  const pieces:Piece[]=[]
  let from=0
  // A board's item repeats the stock's and the market's own moves: where another item states a figure, it is that item's.
  const boardsLast=[...evidence].sort((a,b)=>Number(a.id.startsWith('brd-'))-Number(b.id.startsWith('brd-')))
  for(const {at,end,evidenceIds} of whereStated(text,boardsLast)){
    if(!evidenceIds.length)continue
    if(at>from)pieces.push({text:text.slice(from,at)})
    // "12.96 亿元" is read as one amount.
    from=end+(/[万亿]/.test(text[end-1])&&text[end]==='元'?1:0)
    pieces.push({text:text.slice(at,from),evidenceIds,family:familyOf(evidenceIds[0])})
  }
  if(from<text.length)pieces.push({text:text.slice(from)})
  return pieces
}
export const citedFamilies=(pieces:readonly Piece[])=>inOrder(new Set(pieces.flatMap(piece=>(piece.evidenceIds??[]).flatMap(id=>familyOf(id)??[]))))

const categories:Readonly<Record<string,Family>>={market:'market',valuation:'val',moneyflow:'flow',trading:'flow',chips:'market',context:'brd',fundamentals:'fin',announcements:'news',news:'news'}
/** While a study runs: the kind that came in last during gathering, then what the seats at work have before them. */
export function workingFamilies(run:TerminalRun,flow:TeamFlow):readonly Family[]{
  const live=flow.columns.flatMap(column=>column.nodes).filter(node=>node.state==='live')
  if(live.length)return inOrder(new Set(live.flatMap(node=>readsOf(node.role,run.evidence??[]))))
  return gatheredFamilies(run).slice(-1)
}
/** The kinds that have come in, in the order they came. They can be shown once the Host has fixed them all. */
export const gatheredFamilies=(run:Pick<TerminalRun,'timeline'>)=>(run.timeline??[]).flatMap(event=>
  event.kind==='evidence_collected'&&event.outcome==='ok'&&event.category&&Object.hasOwn(categories,event.category)?[categories[event.category]]:[])

export type Thread=Readonly<{family:Family;from:string;to:string;state:'idle'|'flowing'|'done'}>
/**
 * Each kind of evidence as it passes through the team, column to column. A
 * seat that has handed in passes on the kinds it cited; one that has not, the
 * kinds it has before it. A kind the seats before a seat dropped stops there.
 */
export function teamThreads(run:TerminalRun,flow:TeamFlow):Thread[]{
  const present=presentFamilies(run)
  const cited=new Map<string,Set<Family>>()
  for(const product of run.products??[])if(product.role){
    const own=cited.get(product.role)??new Set<Family>()
    for(const id of [...product.evidenceIds,...(product.claims??[]).flatMap(claim=>claim.evidenceIds)]){
      const family=familyOf(id)
      if(family)own.add(family)
    }
    cited.set(product.role,own)
  }
  const threads:Thread[]=[]
  let before=present.map(family=>({id:family as string,done:true,carries:new Set<Family>([family])}))
  for(const column of flow.columns){
    before=column.nodes.map(node=>{
      const own=cited.get(node.role)
      const takes=new Set(node.state==='done'&&own?.size?own:readsOf(node.role,run.evidence??[]))
      const carries=new Set<Family>()
      for(const from of before)for(const family of from.carries)if(takes.has(family)){
        carries.add(family)
        threads.push({family,from:from.id,to:node.role,state:!from.done||node.state==='wait'||node.state==='stopped'?'idle':node.state==='live'?'flowing':'done'})
      }
      return {id:node.role,done:node.state==='done',carries}
    })
  }
  return threads
}

/** The mean close of `days` bars ending at each bar; undefined until there are that many. */
export function movingAverage(bars:readonly ChartBar[],days:number):(number|undefined)[]{
  let sum=0
  return bars.map((bar,i)=>{
    sum+=bar.close-(i>=days?bars[i-days].close:0)
    return i>=days-1?sum/days:undefined
  })
}

/** Round prices between two bounds, about `count` of them. */
export function priceTicks(low:number,high:number,count=4):number[]{
  const span=high-low
  if(!(span>0))return [low]
  const rough=span/count,unit=10**Math.floor(Math.log10(rough))
  const step=unit*([1,2,2.5,5,10].find(n=>n*unit>=rough)??10)
  const ticks:number[]=[]
  for(let i=Math.ceil(low/step);i*step<=high;i++)ticks.push(Number((i*step).toPrecision(12)))
  return ticks
}

export type Move=Readonly<{name:string;pct:string;value:number}>
/** The moves the daily item states. They allow for ex-rights days, which the bars alone do not. */
export function dayMoves(run:Pick<TerminalRun,'evidence'>):Move[]{
  const text=run.evidence?.find(item=>item.id.startsWith('market-'))?.summary??''
  return [...text.matchAll(/(近 \d+ 日) ([+-]\d+(?:\.\d+)?)%/g)].map(([,name,pct])=>({name,pct:pct+'%',value:Number(pct)}))
}

export type Amount=Readonly<{name:string;text:string;value:number}>
const dayTable=(item:TerminalEvidence)=>item.id.startsWith('flow-days-')
/** The money flow item that adds the sessions up; the day-by-day table only where that is all there is. The facts on who traded the stock are neither. */
export function flowItem(run:Pick<TerminalRun,'evidence'>):TerminalEvidence|undefined{
  const items=itemsOf(run,'flow')
  return items.find(item=>/^flow-\d/.test(item.id))??items.find(dayTable)
}
const amount=String.raw`([+-]\d+(?:\.\d+)?) (亿元|万元)`
/** Net money by order size, in 亿元, as the flow item states it. Empty when it is worded another way. */
export function flowAmounts(item:TerminalEvidence|undefined):Amount[]{
  // A day of the table is worded like the sum, and is not one.
  if(!item||dayTable(item))return []
  const wanted:readonly (readonly [string,string])[]=[['主力','主力（大单 \\+ 特大单）净流入 '],['特大单','其中特大单 '],['大单','、大单 '],['中小单','中小单净流入 '],['主力近 5 日','最近 5 个交易日主力净流入 ']]
  return wanted.flatMap(([name,lead])=>{
    const read=new RegExp(lead+amount).exec(item.summary)
    return read?[{name,text:read[1]+' '+read[2],value:Number(read[1])/(read[2]==='万元'?1e4:1)}]:[]
  })
}

/** The main orders' net money of each session of the day-by-day table, the newest first. */
export const flowDays=(item:TerminalEvidence|undefined):Amount[]=>item&&dayTable(item)?
  [...item.summary.matchAll(new RegExp('\\d{4}-(\\d\\d-\\d\\d) 主力 '+amount,'g'))].map(([,name,value,unit])=>({name,text:value+' '+unit,value:Number(value)/(unit==='万元'?1e4:1)})):[]

export type Valuation=Readonly<{pe?:number;low?:number;high?:number;days?:string;facts:readonly Readonly<{name:string;value:string}>[]}>
/** The valuation item's readings, and where its P/E stands in the range it states. */
export function valuation(item:TerminalEvidence|undefined):Valuation|null{
  if(!item)return null
  const [first='']=evidenceParts(item.summary).facts
  const facts=first.split('，').flatMap(fact=>{
    const read=/^(.+?) (\d[\d.]*(?:%| 亿元| 万元)?)$/.exec(fact)
    return read?[{name:read[1],value:read[2]}]:[]
  })
  const range=/近 (\d+) 个交易日市盈率 TTM 在 ([\d.]+) 到 ([\d.]+) 之间/.exec(item.summary)
  const pe=facts.find(fact=>fact.name==='市盈率 TTM')?.value
  return {pe:pe===undefined?undefined:Number(pe),days:range?.[1],low:range?Number(range[2]):undefined,high:range?Number(range[3]):undefined,facts}
}

export type Result=Readonly<{id:string;name:string;revenue?:number;profit?:number}>
/** Each report's growth on the year, oldest first. */
export function results(run:Pick<TerminalRun,'evidence'>):Result[]{
  const growth=(facts:readonly string[],name:string)=>{
    const read=facts.map(fact=>new RegExp('^'+name+' .*同比 ([+-]\\d+(?:\\.\\d+)?)%').exec(fact)).find(Boolean)
    return read?Number(read[1]):undefined
  }
  return [...itemsOf(run,'fin')].sort((a,b)=>a.id<b.id?-1:1).flatMap(item=>{
    const {title,facts}=evidenceParts(item.summary)
    const read=/^\d\d(\d\d) 年(.+)$/.exec(title)
    const revenue=growth(facts,'营业总收入'), profit=growth(facts,'归母净利润')
    return read&&(revenue!==undefined||profit!==undefined)?[{id:item.id,name:read[1]+' '+read[2],revenue,profit}]:[]
  }).slice(-4)
}

export type ChipBand=Readonly<{low?:number;high?:number;pct:number}>
export type Chips=Readonly<{close?:number;avgCost?:number;profit?:number;bands:readonly ChipBand[];facts:readonly Readonly<{name:string;value:string}>[]}>
const price=String.raw`(\d+(?:\.\d+)?)`
/** The chip item's readings and its picture by price, the lowest band first. Null when it is worded another way. */
export function chips(item:TerminalEvidence|undefined):Chips|null{
  if(!item)return null
  const text=item.summary, read=(pattern:string)=>new RegExp(pattern).exec(text)
  const head=read('收盘 '+price+'，平均成本 '+price), profit=read('获利盘 '+price+'%'), peak=read('筹码最密集的价位约 '+price)
  const span=(share:number)=>read(share+'% 的筹码成本在 '+price+' 到 '+price+' 之间，集中度 '+price+'%')
  const bands=(/各价位的筹码占比由低到高为 ([^；。]+)/.exec(text)?.[1]??'').split('、').flatMap((part):ChipBand[]=>{
    const band=new RegExp('^(?:'+price+' 以下|'+price+' 至 '+price+'|'+price+' 以上) '+price+'%$').exec(part.trim())
    if(!band)return []
    const [,under,low,high,over,pct]=band
    return [{...(low??over?{low:Number(low??over)}:{}),...(high??under?{high:Number(high??under)}:{}),pct:Number(pct)}]
  })
  const facts=[
    profit&&{name:'获利盘',value:profit[1]+'%'},
    head&&{name:'平均成本',value:head[2]},
    peak&&{name:'最密集价位',value:peak[1]},
    ...[90,70].flatMap(share=>{
      const found=span(share)
      return found?[{name:share+'% 成本区间',value:found[1]+' – '+found[2]},{name:share+'% 集中度',value:found[3]+'%'}]:[]
    }),
  ].filter(fact=>!!fact)
  if(!facts.length&&!bands.length)return null
  return {...(head?{close:Number(head[1]),avgCost:Number(head[2])}:{}),...(profit?{profit:Number(profit[1])}:{}),bands,facts}
}

/** The share of stocks that rose on the study's day. */
export function risers(run:Pick<TerminalRun,'evidence'>):number|undefined{
  const read=/(?:^|[：；])上涨 (\d+(?:\.\d+)?)%/.exec(itemsOf(run,'brd').find(item=>/^mkt-\d/.test(item.id))?.summary??'')
  return read?Number(read[1]):undefined
}

export type CoverFact=Readonly<{name:string;text:string;value?:number}>
/** What a report opens with: the price it was written at, the moves and the valuation, each as the study's evidence states it. */
export function coverFacts(run:Pick<TerminalRun,'evidence'|'spot'>):CoverFact[]{
  const daily=run.evidence?.find(item=>item.id.startsWith('market-')), close=/最新收盘 (\d[\d.]*)（\d{4}-(\d\d-\d\d)）/.exec(daily?.summary??'')
  const facts=valuation(itemsOf(run,'val')[0])?.facts??[]
  return [
    ...(run.spot?[{name:'盘中 '+run.spot.at.slice(11,16),text:run.spot.price+' 元'},{name:'较昨收',text:(run.spot.pct>0?'+':'')+run.spot.pct+'%',value:run.spot.pct}]:
      close?[{name:close[2]+' 收盘',text:close[1]+' 元'}]:[]),
    ...dayMoves(run).map(move=>({name:move.name,text:move.pct,value:move.value})),
    ...facts.filter(fact=>fact.name==='市盈率 TTM'||fact.name==='总市值').map(fact=>({name:fact.name,text:fact.value})),
  ]
}

/** The closes as a line in a box of 100 by 100, and the height it ends at. Nothing when there is no line to draw. */
export function closeLine(bars:readonly ChartBar[]):Readonly<{path:string;end:number}>|null{
  if(bars.length<2)return null
  const closes=bars.map(bar=>bar.close), low=Math.min(...closes), span=Math.max(...closes)-low
  const y=(close:number)=>span?Number(((1-(close-low)/span)*100).toFixed(2)):50
  return {path:'M'+closes.map((close,i)=>Number((i/(closes.length-1)*100).toFixed(2))+' '+y(close)).join('L'),end:y(closes.at(-1)!)}
}
