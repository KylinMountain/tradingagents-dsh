import React,{memo,useEffect,useMemo,useState} from 'react'
import {answerCards,answerRun,placeCards,type AnswerCard,type AnswerCards,type AnswerList} from './answer-cards'
import {answerPieces} from './desk-model'
import {Balance,Figures} from './EvidenceViews'
import {inlines,markdownBlocks,type Block} from './markdown'
import type {OpenDetail} from './Research'
import {ScreenCard} from './Screen'
import {EvidenceCard} from './StudyStream'
import {cardOf,cardsOf} from './study-stream'
import type {TerminalHost,TerminalRun} from './terminal-model'

/** A model's words with their Markdown shown as such, and the figures the evidence states marked. */
function Words({text,run,open,live=false}:{text:string;run?:TerminalRun;open:OpenDetail;live?:boolean}){
  return <>{inlines(text,live).map((part,i)=>{
    if(part.href)return <a key={i} href={part.href} target="_blank" rel="noopener noreferrer">{part.text}</a>
    if(part.code)return <code key={i}>{part.text}</code>
    const body=run?.evidence?.length?<Figures run={run} open={open} pieces={answerPieces(part.text,run.evidence)}/>:part.text
    return part.bold?<strong key={i}>{body}</strong>:part.italic?<em key={i}>{body}</em>:<React.Fragment key={i}>{body}</React.Fragment>
  })}</>
}
type Said={run?:TerminalRun;open:OpenDetail;live?:boolean}
function BlockView({block,...said}:Said&{block:Block}){
  switch(block.kind){
    case 'heading':return block.level<3?<h3><Words {...said} text={block.text}/></h3>:<h4><Words {...said} text={block.text}/></h4>
    case 'rule':return <hr/>
    case 'code':return <pre><code>{block.text}</code></pre>
    case 'quote':return <blockquote><Words {...said} text={block.text}/></blockquote>
    case 'list':return <ul data-ordered={block.ordered||undefined}>{block.items.map((item,i)=>
      <li key={i} data-depth={item.depth||undefined} data-mark={item.mark}><Words {...said} live={said.live&&i===block.items.length-1} text={item.text}/></li>)}</ul>
    case 'table':return <div className="md-table"><table><thead><tr>{block.head.map((cell,i)=><th scope="col" key={i} data-right={block.right[i]||undefined}><Words {...said} text={cell}/></th>)}</tr></thead>
      <tbody>{block.rows.map((row,i)=><tr key={i}>{row.map((cell,n)=><td key={n} data-right={block.right[n]||undefined}><Words {...said} text={cell}/></td>)}</tr>)}</tbody></table></div>
    default:return <p><Words {...said} text={block.text}/></p>
  }
}
// While an answer is written only its last block changes; the ones before it are left as they are.
const Drawn=memo(BlockView,(a,b)=>a.run===b.run&&a.live===b.live&&JSON.stringify(a.block)===JSON.stringify(b.block))

/** The text alone, for a place that draws its own cards. */
export function AnswerText({text,run,open,live=false}:Said&{text:string}){
  const blocks=useMemo(()=>markdownBlocks(text,live),[text,live])
  return <>{blocks.map((block,i)=><Drawn key={i} block={block} run={run} open={open} live={live&&i===blocks.length-1}/>)}</>
}

const code:Readonly<Record<string,string>>={boards:'BRD',members:'MEM'}
/** A ranking the answer was read from: those that lead and those that trail, by the span chosen. */
function ListCard({list}:{list:AnswerList}){
  const [at,setAt]=useState(0), group=list.groups[at]??list.groups[0]
  return <section className="stream-card" data-kind="list" data-family="brd" aria-label={list.title}>
    <header><b>{code[list.id.split('-')[0]]??'NOW'}</b><h3>{list.title}</h3><span>{list.when}</span></header>
    <div className="stream-body"><div className="stream-view">
      {list.groups.length>1&&<div className="list-spans" role="group" aria-label="排名依据">{list.groups.map((item,i)=>
        <button type="button" key={item.name} aria-pressed={item===group} onClick={()=>setAt(i)}>{item.name}</button>)}</div>}
      <div className="list-sides" data-both={group.trail.length>0||undefined}>
        <div>{group.trail.length>0&&<p className="muted">靠前</p>}<Balance rows={group.lead}/></div>
        {group.trail.length>0&&<div><p className="muted">靠后</p><Balance rows={group.trail}/></div>}
      </div>
    </div></div>
  </section>
}

/** What the Host read for a message, read again each time it has read more. */
export function useAnswerCards(host:TerminalHost,requestId:string,reads:number|undefined):AnswerCards|undefined{
  const [value,setValue]=useState<AnswerCards>()
  useEffect(()=>{
    if(!reads||!host.answerCards)return
    let active=true,timer:number|undefined,tries=0
    async function read(){
      const next=await host.answerCards!(requestId).catch(()=>undefined)
      if(!active)return
      if(next)setValue(next)
      // The answer stands without its cards: a failed read is tried again a few times and then left.
      else if(next===undefined&&++tries<4)timer=window.setTimeout(read,2000*tries)
    }
    void read()
    return ()=>{active=false;window.clearTimeout(timer)}
  },[host,requestId,reads])
  // A message that went on to a study has the study's cards instead.
  return reads?value:undefined
}

/**
 * An answer down the page: its words, and after each part of it the cards
 * that part speaks of. The cards are those of what was read for it, or, of a
 * question on the study before it, those its figures are from. They are laid
 * down as they are read, before the first word is written.
 */
export function Answer({text,study,cards,open,live}:{text:string;study?:TerminalRun;cards?:AnswerCards;open:OpenDetail;live:boolean}){
  const run=useMemo(()=>cards?answerRun(cards):study,[cards,study])
  const blocks=useMemo(()=>markdownBlocks(text,live),[text,live])
  const shown=useMemo(():readonly AnswerCard[]=>{
    if(cards)return answerCards(cards,text)
    if(!study)return []
    const cited=new Set(answerPieces(text,study.evidence??[]).flatMap(piece=>(piece.evidenceIds??[]).slice(0,1).map(cardOf)))
    return cardsOf(study).filter(kind=>cited.has(kind)).map(kind=>({key:kind,kind,run:study}))
  },[cards,study,text])
  const places=useMemo(()=>placeCards(blocks,shown),[blocks,shown])
  const draw=(card:AnswerCard)=><div className="stream" data-answer key={card.key}>{card.stock&&card.kind==='chart'&&<p className="muted">{card.stock}</p>}
    {card.screen?<ScreenCard name={card.screen.name} screened={card.screen.screened} saved={card.screen.saved} open={(stock,trigger)=>open({kind:'quote',symbol:stock.symbol,name:stock.name},trigger)}/>:
      card.list?<ListCard list={card.list}/>:<EvidenceCard kind={card.kind!} run={card.run!} open={open}/>}</div>
  return <div className="response md" data-live-reply={live||undefined}>
    {/* One list, so a card keeps what was typed in it when the first words come and it moves behind them. */}
    {[...(places.get(-1)??[]).map(draw),...blocks.flatMap((block,i)=>[<Drawn key={'block/'+i} block={block} run={run} open={open} live={live&&i===blocks.length-1}/>,...(places.get(i)??[]).map(draw)])]}
  </div>
}
