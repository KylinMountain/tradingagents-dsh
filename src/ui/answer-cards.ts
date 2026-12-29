import {answerPieces} from './desk-model.ts'
import {blockText,type Block} from './markdown.ts'
import {cardOf,cardsOf,type CardKind} from './study-stream.ts'
import {parseResult,parseRule,type Screened} from './screen-api.ts'
import type {TerminalChart,TerminalEvidence,TerminalRun} from './terminal-model.ts'

/** What the Host read for an answer, to be drawn beside it. */
export type ListRow=Readonly<{name:string;text:string;value:number;note?:string}>
export type ListGroup=Readonly<{name:string;lead:readonly ListRow[];trail:readonly ListRow[]}>
export type AnswerList=Readonly<{id:string;title:string;when:string;groups:readonly ListGroup[]}>
export type AnswerStock=Readonly<{symbol:string;asOf:string;chart:TerminalChart|null;evidence:readonly TerminalEvidence[]}>
export type AnswerCards=Readonly<{evidence:readonly TerminalEvidence[];stocks:readonly AnswerStock[];lists:readonly AnswerList[];screens?:readonly AnswerScreen[]}>
export type AnswerScreen=Readonly<{name:string;screened:Screened;/** The saved rule it is, when it was kept with the answer. */saved?:string}>

const record=(value:unknown)=>value&&typeof value==='object'&&!Array.isArray(value)?value as Record<string,unknown>:undefined
const array=(value:unknown):readonly unknown[]=>Array.isArray(value)?value:[]
const rowsOf=(value:unknown)=>array(value).flatMap((item):ListRow[]=>{
  const row=record(item)
  return row&&typeof row.name==='string'&&row.name&&typeof row.text==='string'&&typeof row.value==='number'&&Number.isFinite(row.value)?
    [{name:row.name,text:row.text,value:row.value,...(typeof row.note==='string'&&row.note&&{note:row.note})}]:[]
})
const evidenceOf=(value:unknown)=>array(value).flatMap((item):TerminalEvidence[]=>{
  const row=record(item)
  return row&&typeof row.id==='string'&&row.id&&typeof row.summary==='string'?[{id:row.id,summary:row.summary}]:[]
})
/** null when there is nothing to draw; a part of the wrong shape is left out. */
export function parseAnswerCards(raw:unknown,chartOf:(raw:unknown,symbol:unknown,asOf:unknown)=>TerminalChart|null):AnswerCards|null{
  const v=record(raw)
  if(!v)return null
  const value={evidence:evidenceOf(v.evidence),
    stocks:array(v.stocks).flatMap((item):AnswerStock[]=>{
      const row=record(item)
      return row&&typeof row.symbol==='string'&&/^\d{6}\.(SH|SZ|BJ)$/.test(row.symbol)&&typeof row.asOf==='string'&&/^\d{4}-\d\d-\d\d$/.test(row.asOf)?
        [{symbol:row.symbol,asOf:row.asOf,chart:chartOf(row.chart,row.symbol,row.asOf),evidence:evidenceOf(row.evidence)}]:[]
    }),
    lists:array(v.lists).flatMap((item):AnswerList[]=>{
      const row=record(item), groups=array(row?.groups).flatMap((entry):ListGroup[]=>{
        const group=record(entry), lead=rowsOf(group?.lead)
        return group&&typeof group.name==='string'&&lead.length?[{name:group.name,lead,trail:rowsOf(group.trail)}]:[]
      })
      return row&&typeof row.id==='string'&&typeof row.title==='string'&&typeof row.when==='string'&&groups.length?[{id:row.id,title:row.title,when:row.when,groups}]:[]
    })}
  const screens=array(v.screens).flatMap((item):AnswerScreen[]=>{
    const row=record(item), rule=parseRule(row?.rule), result=rule&&parseResult(row?.result,rule)
    return row&&typeof row.name==='string'&&row.name&&rule&&result?[{name:row.name,screened:{rule,result},...(typeof row.saved==='string'&&row.saved?{saved:row.saved}:{})}]:[]
  })
  return value.evidence.length||value.stocks.length||value.lists.length||screens.length?{...value,...(screens.length&&{screens})}:null
}

/** The evidence as a study with nothing written, which is what the cards draw from. It has no record to open. */
const asRun=(evidence:readonly TerminalEvidence[],stock?:AnswerStock):TerminalRun=>({runId:'',status:'completed',stage:'',evidence:[...evidence],
  ...(stock&&{symbol:stock.symbol,asOf:stock.asOf,chart:stock.chart})})
/** What an answer's figures may be traced to: with several stocks an equal figure could be any one's. */
export const answerRun=(value:AnswerCards):TerminalRun=>asRun([...value.evidence,...(value.stocks.length===1?value.stocks[0].evidence:[])],value.stocks.length===1?value.stocks[0]:undefined)

export type AnswerCard=Readonly<{key:string;list?:AnswerList;screen?:AnswerScreen;kind?:CardKind;run?:TerminalRun;stock?:string}>
/**
 * The cards of an answer: the market's and each list as read; of a stock its
 * bars and valuation, and of the rest what the answer states figures of.
 */
export function answerCards(value:AnswerCards,text:string):AnswerCard[]{
  const market=asRun(value.evidence), several=value.stocks.length>1
  return [...cardsOf(market).map(kind=>({key:kind,kind,run:market})),
    ...value.stocks.flatMap(stock=>{
      const run=asRun(stock.evidence,stock)
      const stated=several?[]:answerPieces(text,stock.evidence).flatMap(piece=>(piece.evidenceIds??[]).slice(0,1).map(cardOf))
      // The boards' items hold so many percentages that one figure equal to theirs may be of something else.
      const cited=new Set(stated.filter((kind,i)=>kind!=='board'||stated.indexOf(kind)!==i))
      return cardsOf(run).filter(kind=>kind==='chart'||kind==='val'||cited.has(kind)).map(kind=>({key:stock.symbol+'/'+kind,kind,run,...(several&&{stock:stock.symbol})}))
    }),
    ...value.lists.map(list=>({key:'list/'+list.id,list})),
    ...(value.screens??[]).map(screen=>({key:'screen/'+screen.name,screen}))]
}

/** After which block each card stands: the end of the first section that states its figures or names two of its rows, else the end. */
export function placeCards(blocks:readonly Block[],cards:readonly AnswerCard[]):ReadonlyMap<number,readonly AnswerCard[]>{
  const sections:{end:number;text:string}[]=[]
  blocks.forEach((block,i)=>{
    if(!sections.length||block.kind==='heading')sections.push({end:i,text:''})
    const section=sections[sections.length-1]
    section.end=i
    section.text+=blockText(block)+'\n'
  })
  const out=new Map<number,AnswerCard[]>()
  for(const card of cards){
    const own=card.kind&&card.run?.evidence?.filter(item=>cardOf(item.id)===card.kind)
    const names=card.list&&[...new Set(card.list.groups.flatMap(group=>[...group.lead,...group.trail]).map(row=>row.name))]
    // The close is stated by more than one item: the part that states what is this card's first comes before one that shares a figure with it.
    const home=(own?.length?sections.find(({text})=>answerPieces(text,card.run!.evidence!).some(({evidenceIds})=>evidenceIds&&cardOf(evidenceIds[0])===card.kind)):undefined)
      ??sections.find(({text})=>own?.length?answerPieces(text,own).some(piece=>piece.evidenceIds)
      :names?names.filter(name=>text.includes(name)).length>=Math.min(2,names.length):false)
    const at=home?.end??blocks.length-1
    out.set(at,[...(out.get(at)??[]),card])
  }
  return out
}
