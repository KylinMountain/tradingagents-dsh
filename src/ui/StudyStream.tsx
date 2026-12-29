import React,{useEffect,useState} from 'react'
import {DeskChart} from './DeskChart'
import {DeskTeam} from './DeskTeam'
import {presentFamilies,teamThreads} from './desk-model'
import {BoardView,ChipView,EvidenceText,FigureText,FlowView,growthKey,HolderView,IndexView,NewsView,ResultsView,ValuationView} from './EvidenceViews'
import type {OpenDetail} from './Research'
import {horizonNames,type TeamFlow} from './research-activity'
import {evidenceDated,evidenceLabel} from './report-view'
import {RoleIcon,roleLabels} from './role-icons'
import {phaseNames,seatLine,type SeatLive} from './seat-stream'
import {actsOf,askedFor,cardNames,cardsOf,originalsOf,readingsOf,seenRun,unreadCards,type CardKind,type Reading,type Turnout} from './study-stream'
import type {TerminalRun} from './terminal-model'

const views:Readonly<Record<CardKind,React.ComponentType<{run:TerminalRun;open:OpenDetail;pick?:(id:string)=>void;picked?:string;quoted?:boolean}>>>={
  chart:({run})=>run.chart?<DeskChart value={run.chart} asOf={run.asOf} gathering={!run.runId} pinned={run.evidence?.find(e=>e.id.startsWith('spot-'))?.summary}/>:null,val:ValuationView,flow:FlowView,chip:ChipView,index:IndexView,board:BoardView,fin:ResultsView,hold:HolderView,news:NewsView}
const roleName=(role:string)=>roleLabels[role]??role
const shownAtFirst=3
const cardPace=700
/** The cards on the page now. Those that come together while the study runs are laid down one after another, in their order. */
function useLaidDown(kinds:readonly CardKind[],running:boolean):readonly CardKind[]{
  const [laid,setLaid]=useState<ReadonlySet<CardKind>>(()=>new Set(kinds))
  const next=running?kinds.find(kind=>!laid.has(kind)):undefined
  useEffect(()=>{
    if(!next)return
    const timer=window.setTimeout(()=>setLaid(before=>new Set([...before,next])),laid.size?cardPace:0)
    return ()=>window.clearTimeout(timer)
  },[next])
  // What has been shown stays shown, should the study be read as running again.
  useEffect(()=>{if(!running)setLaid(new Set(kinds))},[running,kinds.join()])
  return running?kinds.filter(kind=>laid.has(kind)):kinds
}

function Note({reading,run,open}:{reading:Reading;run:TerminalRun;open:OpenDetail}){
  const {role,text,evidenceIds,phase,horizon}=reading
  return <article className="note" data-draft={!!phase||undefined}>
    <p className="note-by"><RoleIcon role={role}/><strong>{roleName(role)}</strong>{horizon&&<em>{horizonNames[horizon]}</em>}{phase&&<span>{phase==='reading'?'正在读…':phase==='awaiting'?'等模型恢复':phaseNames[phase]+' · 草稿'}</span>}</p>
    {/* A draft comes word by word and unchecked: its figures are not marked, and it is not read aloud. */}
    {phase?text&&<p className="draft" aria-hidden="true">{seatLine(text,110)}<i/></p>:<p><FigureText run={run} open={open} text={text} cited={evidenceIds}/></p>}
  </article>
}

/** One kind of evidence as a picture, with the analysts' reading and the evidence's own text beside it, or under it where there is no room. */
export function EvidenceCard({kind,run,open,readings,waiting=false,asked=false}:{kind:CardKind;run:TerminalRun;open:OpenDetail;readings?:readonly Reading[];waiting?:boolean;asked?:boolean}){
  const [all,setAll]=useState(false), [picked,pick]=useState<string>()
  const {code,name,family}=cardNames[kind], View=views[kind]
  const drafts=readings?.filter(reading=>reading.phase)??[], said=readings?.filter(reading=>!reading.phase)??[]
  const shown=all?said:said.slice(0,shownAtFirst), originals=originalsOf(run,kind,picked), listed=kind==='news'||kind==='fin'
  const beside=!!readings?.length||waiting||originals.length>0
  return <section className="stream-card" data-kind={kind} data-family={family} aria-label={name}>
    <header><b>{code}</b><h3>{name}</h3>{asked&&<em>分析师取用</em>}<span>{kind==='fin'&&growthKey}</span></header>
    <div className="stream-body" data-split={beside||undefined}>
      <div className="stream-view"><View run={run} open={open} quoted={originals.length>0} {...(listed&&{pick,picked:originals[0]?.id})}/></div>
      {beside&&<div className="stream-notes">
        {shown.map((reading,i)=><Note key={reading.role+i} reading={reading} run={run} open={open}/>)}
        {said.length>shownAtFirst&&<button type="button" className="link-button" onClick={()=>setAll(value=>!value)}>{all?'收起':'再看 '+(said.length-shownAtFirst)+' 条'}</button>}
        {drafts.map(reading=><Note key={reading.role} reading={reading} run={run} open={open}/>)}
        {!readings?.length&&waiting&&<p className="muted">等分析师解读</p>}
        {/* Its key takes it back to the top when another is picked. */}
        {originals.length>0&&<div className="original" key={listed?originals[0].id:kind} tabIndex={0} role="region" aria-label={name+'原文'}>{originals.map(item=><article key={item.id} data-evidence-id={item.id}>
          <h4>{evidenceLabel(item,40)}</h4>{evidenceDated(item)&&<small>{evidenceDated(item)}</small>}<EvidenceText item={item} unfolded/></article>)}</div>}
      </div>}
    </div>
  </section>
}

function Speech({seat,run,open}:{seat:Turnout;run:TerminalRun;open:OpenDetail}){
  const {role,product,draft,awaiting,stopped}=seat
  const points:readonly {text:string;cited?:readonly string[]}[]=product?.claims?.map(({text,evidenceIds})=>({text,cited:evidenceIds}))??[...(product?.basis??[]),...(product?.risks??[])].map(text=>({text}))
  const cited=[...new Set([...(product?.evidenceIds??[]),...(product?.claims??[]).flatMap(claim=>claim.evidenceIds)])]
  return <article className="speech" data-role={role} data-draft={!product&&!stopped||undefined} data-stopped={stopped}>
    <header><RoleIcon role={role}/><strong>{roleName(role)}</strong>{!product&&<span>{stopped?'没能交稿，研究停在这里':awaiting?'等模型恢复':draft?'正在写 · 草稿':'正在读…'}</span>}
      {product&&run.runId&&<button type="button" className="source" onClick={event=>open({kind:'run',runId:run.runId,stage:product.stage,role},event.currentTarget)}>全文 ›</button>}</header>
    {product?<><p><FigureText run={run} open={open} text={product.text} cited={cited}/></p>
      {points.length>0&&<ul>{points.slice(0,4).map((point,i)=><li key={i}><FigureText run={run} open={open} {...point}/></li>)}</ul>}</>:
      draft&&<p className="draft" aria-hidden="true">{seatLine(draft,220)}<i/></p>}
  </article>
}

/**
 * The study down the page. New cards and seats are added at the end, so what
 * the reader is looking at does not move; only an analyst's reading is added
 * to the card it is about. Where the analyst reads on demand, a card comes when
 * it reads that kind, and what it has not read is named and not drawn. Only a study that is over, or
 * whose analyst has handed in, left it unread; one that has not begun, or cannot be read just now, may still come to it.
 */
export function StudyStream({run,flow,seats,open,running,settled,reported}:{
  run:TerminalRun;flow:TeamFlow;seats:readonly SeatLive[];open:OpenDetail;running:boolean;settled:boolean;reported:boolean
}){
  const seen=seenRun(run), asked=askedFor(run), kinds=cardsOf(seen), cards=useLaidDown(kinds,running)
  const unread=[...kinds.filter(kind=>!cards.includes(kind)),...unreadCards(run)]
  const readings=readingsOf(seen,flow,seats,cards), acts=actsOf(run,flow,seats)
  const nodes=flow.columns.flatMap(column=>column.nodes), analysts=nodes.some(node=>node.stage==='analyst')
  const reading=!settled&&(!run.runId||nodes.some(node=>node.stage==='analyst'&&node.state!=='done'))
  return <div className="stream" aria-label="研究过程">
    {cards.map(kind=><EvidenceCard key={kind} kind={kind} run={seen} open={open} readings={readings.get(kind)} waiting={reading} asked={asked.has(kind)}/>)}
    {unread.length>0&&(reading?<p className="shelf"><span>{run.runId?'已取到，分析师还没取用':'已取到，等分析师取用'}</span>{unread.map(kind=><b key={kind} data-family={cardNames[kind].family}>{cardNames[kind].name}</b>)}</p>:
      <details className="shelf"><summary>分析师没有取用：{unread.map(kind=>cardNames[kind].name).join('、')}</summary>
        <div className="stream">{unread.map(kind=><EvidenceCard key={kind} kind={kind} run={run} open={open}/>)}</div></details>)}
    {/* While evidence is still being read the next card belongs at the end, so the team waits until it is. */}
    {analysts&&!(reading&&run.reading)&&nodes.some(node=>node.state!=='wait')&&<section className="stream-card" data-kind="team" aria-label="研究团队">
      <header><b>TEAM</b><h3>研究团队</h3><span>每束线是一类资料，席位交稿后只画它引用过的</span></header>
      <div className="stream-body"><DeskTeam flow={flow} threads={teamThreads(seen,flow)} present={presentFamilies(seen)} focus={[]}
        writing={Object.fromEntries(seats.map(seat=>[seat.role,seat.text]))} open={(node,trigger)=>open({kind:'run',runId:run.runId,stage:node.stage,role:node.role},trigger)}/></div>
    </section>}
    {/* Once the report is out it carries what the later seats said. */}
    {acts.filter(act=>act.kind==='debate'||!reported).map(act=><section className="stream-act" key={act.id} data-kind={act.kind} aria-label={act.kind==='debate'?'多空辩论第 '+act.round+' 轮':roleName(act.seats[0].role)}>
      {act.kind==='debate'&&<p className="eyebrow">多空辩论 · 第 {act.round} 轮</p>}
      <div>{act.seats.map(seat=><Speech key={seat.role} seat={seat} run={run} open={open}/>)}</div>
    </section>)}
  </div>
}
