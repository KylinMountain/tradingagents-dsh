import {familyOf,type Family} from './desk-model.ts'
import {evidenceParts} from './report-view.ts'
import type {TeamFlow} from './research-activity.ts'
import type {SeatLive} from './seat-stream.ts'
import type {Horizon,TerminalChart,TerminalEvidence,TerminalProduct,TerminalRun} from './terminal-model.ts'

/**
 * A study as it unfolds down the page: a card for each kind of evidence in the
 * order the analyst came to it, each with what the analysts made of it, then the debate
 * and the seats that rule. Nothing is placed by a script: a card is there
 * because its evidence is, a reading because a seat wrote it.
 */

export type CardKind='chart'|'val'|'flow'|'chip'|'index'|'board'|'fin'|'hold'|'news'
export const cardNames:Readonly<Record<CardKind,Readonly<{code:string;name:string;family:Family}>>>={
  chart:{code:'GP',name:'日 K 线',family:'market'},val:{code:'VAL',name:'估值',family:'val'},flow:{code:'MF',name:'资金流向',family:'flow'},chip:{code:'CYQ',name:'筹码分布',family:'market'},
  index:{code:'MKT',name:'大盘与指数',family:'brd'},board:{code:'BRD',name:'所属板块与概念',family:'brd'},fin:{code:'FA',name:'财报',family:'fin'},hold:{code:'HLD',name:'股东结构',family:'hold'},news:{code:'NEWS',name:'新闻与公告',family:'news'}}
const byFamily:Readonly<Record<Family,CardKind>>={market:'chart',val:'val',flow:'flow',fin:'fin',news:'news',brd:'index',hold:'hold'}
export function cardOf(id:string):CardKind|undefined{
  const family=familyOf(id)
  return id.startsWith('brd-')?'board':id.startsWith('chip-')?'chip':family&&byFamily[family]
}
type Pinned=Pick<TerminalRun,'evidence'|'chart'>
export const cardItems=(run:Pick<TerminalRun,'evidence'>,kind:CardKind)=>(run.evidence??[]).filter(item=>cardOf(item.id)===kind)
/** The cards a study has so far, the bars first and the rest in the order they came. */
export function cardsOf(run:Pinned):CardKind[]{
  return [...new Set<CardKind>([...(run.chart?.bars.length?['chart' as const]:[]),...(run.evidence??[]).flatMap(item=>cardOf(item.id)??[])])]
}

/**
 * A study with only the evidence its team has before it, in the order the
 * analyst came to it: what it was handed, then what it read. The whole of a
 * study whose seats are handed everything.
 */
export function seenRun(run:TerminalRun):TerminalRun{
  if(!run.reading)return run
  const byId=new Map((run.evidence??[]).map(item=>[item.id,item]))
  return {...run,evidence:[...new Set([...run.reading.handed,...run.reading.read])].flatMap(id=>byId.get(id)??[])}
}
/** The kinds of card the analyst asked for, and those of the study's evidence that it has not. */
export const askedFor=(run:TerminalRun):ReadonlySet<CardKind>=>new Set((run.reading?.read??[]).flatMap(id=>cardOf(id)??[]))
export function unreadCards(run:TerminalRun):CardKind[]{
  const seen=cardsOf(seenRun(run))
  return cardsOf(run).filter(kind=>!seen.includes(kind))
}

/** What the Host has for a study it is still gathering, and that as a study with nothing written yet. */
export type Gathered=Readonly<{symbol:string;asOf:string;chart:TerminalChart|null;kinds:readonly Readonly<{kind:string;items:readonly TerminalEvidence[]}>[]}>
// The analyst will be handed the valuation and the newest results; the rest waits on the shelf until it is read.
export function gatheredRun(value:Gathered):TerminalRun{
  const evidence=value.kinds.flatMap(({items})=>items), results=evidence.find(item=>cardOf(item.id)==='fin')
  return {runId:'',status:'starting',stage:'analyst',symbol:value.symbol,asOf:value.asOf,chart:value.chart,evidence,
    reading:{handed:evidence.filter(item=>item===results||cardOf(item.id)==='val').map(item=>item.id),read:[]}}
}

/**
 * The items whose own text stands beside a card's picture. News and results
 * are a list, and one of them is read at a time: the one picked, else the first
 * of the news and the newest of the results. Of the bars it is their summary,
 * which the chart does not say; the rest show all they were drawn from.
 */
export function originalsOf(run:Pick<TerminalRun,'evidence'|'products'>,kind:CardKind,picked?:string):TerminalEvidence[]{
  const items=kind==='news'?newsOrder(run):cardItems(run,kind)
  if(kind==='chart')return items.slice(0,1)
  if(kind!=='news'&&kind!=='fin')return items
  const first=kind==='news'?items[0]:items.reduce<TerminalEvidence|undefined>((newest,item)=>newest&&newest.id>item.id?newest:item,undefined)
  return [items.find(item=>item.id===picked)??first].flatMap(item=>item??[])
}

export type Reading=Readonly<{role:string;text:string;evidenceIds:readonly string[];phase?:SeatLive['phase']|'reading'|'awaiting';horizon?:Horizon}>
// Where a seat writes while it has not said which evidence it means: the kind that is its own subject,
// or the last card for the one analyst who reads every kind.
const homes:Readonly<Record<string,CardKind>>={market_analyst:'chart',volume_price_analyst:'chart',smart_money_analyst:'flow',
  fundamentals_analyst:'fin',news_analyst:'news',social_media_analyst:'news',macro_analyst:'index'}
// By stage: a full study's risk seats are called analysts too.
const analyst=(seat:Readonly<{stage?:string}>)=>seat.stage==='analyst'
/**
 * A card nothing was said beside takes a claim that cites its kind from a card that keeps another:
 * the one that rests on the kind the most, the later of two alike. Nothing is said twice.
 */
function spread(cards:readonly CardKind[],out:Map<CardKind,Reading[]>,claims:ReadonlySet<Reading>){
  for(const kind of cards){
    if(out.has(kind))continue
    let best:Readonly<{from:CardKind;reading:Reading;share:number}>|undefined
    for(const [from,readings] of out)if(readings.length>1)for(const reading of readings.filter(item=>claims.has(item))){
      const share=reading.evidenceIds.filter(id=>cardOf(id)===kind).length/reading.evidenceIds.length
      if(share>0&&share>=(best?.share??0))best={from,reading,share}
    }
    if(!best)continue
    const {from,reading}=best
    out.set(from,out.get(from)!.filter(other=>other!==reading))
    out.set(kind,[reading])
  }
}
/**
 * What the analysts made of each kind. A claim stands beside the first
 * evidence it cites, or beside another it cites that would have no reading;
 * a product without claims, and a seat still at work, beside the seat's own
 * subject. Drafts come last.
 */
export function readingsOf(run:TerminalRun,flow:TeamFlow,seats:readonly SeatLive[],cards:readonly CardKind[]=cardsOf(run)):ReadonlyMap<CardKind,readonly Reading[]>{
  const out=new Map<CardKind,Reading[]>(), claims=new Set<Reading>()
  const add=(kind:CardKind|undefined,reading:Reading)=>{
    const at=kind&&cards.includes(kind)?kind:cards.at(-1)
    if(at)out.set(at,[...(out.get(at)??[]),reading])
  }
  for(const product of run.products??[]){
    const {role}=product
    if(!role||!analyst(product))continue
    if(product.claims?.length)for(const claim of product.claims){
      const reading={role,text:claim.text,evidenceIds:claim.evidenceIds,...(claim.horizon?{horizon:claim.horizon}:{})}
      claims.add(reading)
      add(claim.evidenceIds.map(cardOf).find(Boolean),reading)
    }
    else add(homes[role],{role,text:product.text,evidenceIds:product.evidenceIds})
  }
  spread(cards,out,claims)
  for(const node of flow.columns.flatMap(column=>column.nodes)){
    if(!analyst(node)||node.state!=='live')continue
    const seat=seats.find(item=>item.role===node.role&&item.text)
    add(homes[node.role],{role:node.role,text:seat?.text??'',evidenceIds:[],phase:node.awaiting?'awaiting':seat?.phase??'reading'})
  }
  return out
}

export type Turnout=Readonly<{role:string;product?:TerminalProduct;draft?:string;awaiting?:true;stopped?:true}>
export type Act=Readonly<{id:string;kind:'debate'|'seat';round?:number;seats:readonly Turnout[]}>
/** After the analysts: each round of the debate with its two sides, then every later seat, in the order they spoke. */
export function actsOf(run:TerminalRun,flow:TeamFlow,seats:readonly SeatLive[]):Act[]{
  const sides=['bull_researcher','bear_researcher'], rounds:Turnout[][]=[], later:Turnout[]=[]
  const speak=(turnout:Turnout)=>{
    if(!sides.includes(turnout.role)){later.push(turnout);return}
    const open=rounds.find(round=>!round.some(seat=>seat.role===turnout.role))
    if(open)open.push(turnout);else rounds.push([turnout])
  }
  for(const product of run.products??[])if(product.role&&!analyst(product))speak({role:product.role,product})
  for(const node of flow.columns.flatMap(column=>column.nodes))
    if(analyst(node))continue
    else if(node.state==='live')speak({role:node.role,draft:seats.find(item=>item.role===node.role)?.text??'',...(node.awaiting&&{awaiting:true as const})})
    else if(node.state==='stopped')speak({role:node.role,stopped:true})
  return [...rounds.map((round,i):Act=>({id:'debate-'+(i+1),kind:'debate',round:i+1,seats:[...round].sort((a,b)=>sides.indexOf(a.role)-sides.indexOf(b.role))})),
    ...later.map((seat,i):Act=>({id:'seat-'+i+'-'+seat.role,kind:'seat',seats:[seat]}))]
}

export type IndexRow=Readonly<{name:string;close:string;moves:readonly (Readonly<{text:string;value:number}>|undefined)[]}>
export const indexSpans=['当日','近 5 日','近 20 日','近 60 日'] as const
/** Each index's close and its moves over the spans, as the index item states them. */
export function indexRows(item:TerminalEvidence|undefined):IndexRow[]{
  return item?evidenceParts(item.summary).facts.flatMap(fact=>{
    const head=/^(.+?)(?:（\d{4}-\d{2}-\d{2}）)?收 ([\d.]+) 点/.exec(fact)
    if(!head)return []
    const move=(lead:string)=>{
      const read=new RegExp(lead+' ([+-]\\d+(?:\\.\\d+)?%)').exec(fact)
      return read?{text:read[1],value:Number.parseFloat(read[1])}:undefined
    }
    return [{name:head[1],close:head[2],moves:[move('当日'),move('近 5 个交易日'),move('近 20 个交易日'),move('近 60 个交易日')]}]
  }):[]
}

export type BoardRow=Readonly<{id:string;name:string;text:string;value:number;rank?:string}>
/** The stock's boards by their members' median move over the window: the list that names them all, else the detailed items. */
export function boardRows(items:readonly TerminalEvidence[]):BoardRow[]{
  const named=items.filter(item=>item.id.startsWith('brd-all-')).flatMap(item=>
    // A name may have brackets of its own (国企改革（央企）); it ends where its place begins.
    [...item.summary.matchAll(/(?<=[、：])((?:(?!（第 \d+\/)[^、：])+)（第 (\d+\/\d+)，([+-][\d.]+%)/g)].map(([,name,rank,text])=>({id:item.id,name,rank,text,value:Number.parseFloat(text)})))
  if(named.length)return named
  return items.flatMap(item=>{
    const {title,meta,facts}=evidenceParts(item.summary)
    const move=facts.map(fact=>/^近 \d+ 个交易日 ([+-][\d.]+%)/.exec(fact)).find(Boolean)
    const rank=facts.map(fact=>/^在 (\d+) 个.*排第 (\d+)$/.exec(fact)).find(Boolean)
    return (title==='概念'||title==='行业')&&move?[{id:item.id,name:meta.split('，')[0],text:move[1],value:Number.parseFloat(move[1]),...(rank?{rank:rank[2]+'/'+rank[1]}:{})}]:[]
  })
}
export const newsShown=6
/** News and announcements in the order they are worth showing: what the team cited, then one of each in turn. */
export function newsOrder(run:Pick<TerminalRun,'evidence'|'products'>):TerminalEvidence[]{
  const cited=new Set((run.products??[]).flatMap(product=>[...product.evidenceIds,...(product.claims??[]).flatMap(claim=>claim.evidenceIds)]))
  const items=cardItems(run,'news'), rest=items.filter(item=>!cited.has(item.id))
  const news=rest.filter(item=>item.id.startsWith('news-')), notices=rest.filter(item=>!item.id.startsWith('news-'))
  return [...items.filter(item=>cited.has(item.id)),...Array.from({length:Math.max(news.length,notices.length)},(_,i)=>[news[i],notices[i]]).flat().filter(item=>item!==undefined)]
}
/** The market item's facts after the share that rose, which is drawn. */
export const marketFacts=(item:TerminalEvidence|undefined)=>item?evidenceParts(item.summary).facts.slice(1):[]
