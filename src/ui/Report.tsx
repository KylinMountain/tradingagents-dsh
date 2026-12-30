import React,{useEffect,useMemo,useRef,useState} from 'react'
import {horizonInfo} from './data-api'
import {closeLine,coverFacts,familyOf} from './desk-model'
import {coverDay} from './digest'
import {evidenceLabel,evidenceShelf,sentences} from './report-view'
import type {OpenDetail} from './Research'
import {auditLine,claimGroups,horizonFacts,horizonNames,horizonNote,pointGroups,quickNote,reportFile,reportMarkdown,stanceNames,statusLabel,uncitedIn,uncitedNote,unverifiedIn,unverifiedNote} from './research-activity'
import {roleLabels,roleName} from './role-icons'
import {ShareDialog} from './Share'
import {drawReport,saveFile,sharePicture,type SharedPicture} from './share-image'
import {Figured,Prose,SheetSection} from './Sheet'
import type {ChartBar,Horizon,TerminalEvidence,TerminalProduct,TerminalRun} from './terminal-model'

const captions:Readonly<Record<Horizon,string>>={intraday:'INTRADAY',short:'SHORT TERM',long:'LONG TERM'}
const horizonLook=(horizon:Horizon,run:TerminalRun)=>horizon==='intraday'?'这个交易时段'+(run.spot?'，取自 '+run.spot.at.slice(11,16)+' 的快照，尚未收盘':''):horizonInfo[horizon].note

// A reference is shown by what the evidence is; its id stays on the button for whoever needs it.
const pill=(item:TerminalEvidence,label:string,run:TerminalRun,open:OpenDetail,stage?:string)=>
  <button type="button" key={item.id} data-evidence-id={item.id} data-family={familyOf(item.id)} title={item.id}
    onClick={e=>open({kind:'run',runId:run.runId,...(stage?{stage}:{}),evidenceId:item.id},e.currentTarget)}>{label}</button>
const evidenceLinks=(ids:readonly string[],item:TerminalProduct,run:TerminalRun,open:OpenDetail)=>ids.flatMap(id=>run.evidence?.find(e=>e.id===id)??[])
  .map(found=>pill(found,evidenceLabel(found),run,open,item.stage))

// A figure no evidence states is a warning; one whose evidence was only left out of the references is a note.
function Unverified({item,part,index}:{item:TerminalProduct;part:'text'|'claim'|'basis'|'risk';index?:number}){
  const missed=unverifiedIn(item,part,index), uncited=uncitedIn(item,part,index)
  return <>{!!missed.length&&<small className="unverified" data-unverified>{unverifiedNote(missed)}</small>}
    {!!uncited.length&&<small className="uncited" data-uncited>{uncitedNote(uncited)}</small>}</>
}
function Audit({item}:{item:TerminalProduct}){
  const check=auditLine(item)
  return check?<p className="audit-line" data-unverified={item.audit?.unverified.some(f=>!f.elsewhere)||undefined}>{check}</p>:null
}

// A seat's claims with their references. By horizon they come under the horizon each speaks to; `only` keeps one horizon's.
function Claims({item,run,open,only}:{item:TerminalProduct;run:TerminalRun;open:OpenDetail;only?:string}){
  const groups=claimGroups(item).filter(group=>!only||group.horizon===only)
  return <>{groups.map((group,g)=><React.Fragment key={group.horizon??g}>
    {group.horizon&&!only&&<h4 data-horizon={group.horizon}>{horizonNames[group.horizon]}</h4>}
    <ol className="points" data-claims>{group.claims.map(({claim,index})=>
      <li key={index}><Figured text={claim.text}/>
        <Unverified item={item} part="claim" index={index}/>
        <span className="evidence-links">{evidenceLinks(claim.evidenceIds,item,run,open)}</span></li>)}</ol>
  </React.Fragment>)}</>
}

function Points({item,part,title,tint,points,none}:{item:TerminalProduct;part:'basis'|'risk';title:string;tint:'up'|'down';points:readonly {text:string;index:number}[];none?:string}){
  if(!points.length&&!none)return null
  return <div className="slab" data-tint={tint}><h4>{title}</h4>
    {points.length?<ul className="dots">{points.map(({text,index})=><li key={index}><Figured text={text}/><Unverified item={item} part={part} index={index}/></li>)}</ul>:
      <p className="muted">{none}</p>}</div>
}
// Without a stance the study concluded no direction: the points on each side.
function Sides({item,group}:{item:TerminalProduct;group:ReturnType<typeof pointGroups>[number]}){
  return <div className="pair">
    <Points item={item} part="basis" tint="up" title={item.stance?'主要依据':'有利的论据'} points={group.basis} none={group.horizon&&'这个维度上，资料里没有明显有利的论据。'}/>
    <Points item={item} part="risk" tint="down" title={item.stance?'风险点':'不利的论据和风险'} points={group.risks} none={group.horizon&&'这个维度上，资料里没有明显不利的论据。'}/>
  </div>
}

/** The study's view, set out whole: its summary, then each horizon with what the analyst established there and the points on each side. */
function View({item,run,open}:{item:TerminalProduct;run:TerminalRun;open:OpenDetail}){
  const facts=horizonFacts(run)
  return <>
    <SheetSection title={item.stance?'研究结论':'研究小结'} caption="SUMMARY" mark={item.stance&&<b className="stance-pill" data-stance={item.stance}>{stanceNames[item.stance]}</b>}>
      <div className="slab" data-tint="gold"><ol className="points">{sentences(item.text).map((line,i)=><li key={i}><Figured text={line}/></li>)}</ol>
        <Unverified item={item} part="text"/></div>
    </SheetSection>
    {pointGroups(item).map((group,g)=>{
      const {horizon}=group
      return <SheetSection key={horizon??g} title={horizon?horizonNames[horizon]:'论据和风险'} caption={horizon?captions[horizon]:'FOR AND AGAINST'} note={horizon&&horizonLook(horizon,run)}>
        {horizon&&facts?.claims?.some(claim=>claim.horizon===horizon)&&<div className="slab" data-facts>
          <h4>资料显示</h4><Claims item={facts} run={run} open={open} only={horizon}/></div>}
        <Sides item={item} group={group}/>
      </SheetSection>})}
    <Audit item={item}/>
  </>
}

const productTitle=(item:TerminalProduct)=>item.role==='research_manager'?item.stance?'研究总监 · 研究观点':item.basis?'研究总监 · 研究小结':'研究总监 · 阶段综合':
  item.role==='risk_judge'?'独立风控 · 最终裁决':item.role==='reviewer'?'独立复核 · 裁决':item.role&&Object.hasOwn(roleLabels,item.role)?roleLabels[item.role]:item.title
/** One seat's published product. In the report a reviewer's claims go over the same facts again, so they are a press away. */
function Product({item,run,open,folded=false}:{item:TerminalProduct;run:TerminalRun;open:OpenDetail;folded?:boolean}){
  // Each claim shows its own references; the product's row keeps only those no claim carries.
  const inClaims=new Set(item.claims?.flatMap(claim=>claim.evidenceIds))
  const own=evidenceLinks(item.evidenceIds.filter(id=>!inClaims.has(id)),item,run,open)
  const claims=!!item.claims?.length&&<Claims item={item} run={run} open={open}/>
  return <SheetSection title={productTitle(item)} caption={folded?'REVIEW':undefined}>
    <div className="slab" data-tint="steel">
      <Prose text={item.text}/>
      <Unverified item={item} part="text"/>
      {item.revision!==undefined&&<small>修订 {item.revision}</small>}
      {claims&&folded&&<details className="claims-fold"><summary>引用的事实 · {item.claims!.length} 条</summary>{claims}</details>}
      {!!own.length&&<div className="evidence-links">{own}</div>}
      <Audit item={item}/>
    </div>
    {claims&&!folded&&<div className="slab">{claims}</div>}
    {item.basis&&pointGroups(item).map((group,g)=><React.Fragment key={group.horizon??g}>
      {group.horizon&&<h4 data-horizon={group.horizon}>{horizonNames[group.horizon]}</h4>}<Sides item={item} group={group}/></React.Fragment>)}
    {!!item.limitations?.length&&<div className="slab" data-tint="gold"><h4>未确认 / 反证</h4>
      <ul className="dots">{item.limitations.map((text,i)=><li key={i}><Figured text={text}/></li>)}</ul></div>}
  </SheetSection>
}
/** The products of a stage, on a sheet without a cover. */
export function Publications({items,run,open}:{items:readonly TerminalProduct[];run:TerminalRun;open:OpenDetail}){
  return <div className="sheet" data-plain><div className="sheet-body">{items.map((item,i)=><Product key={item.id??i} item={item} run={run} open={open}/>)}</div></div>
}

/** Everything the study was given, by what it is about. Each opens its own text. */
function Sources({run,open}:{run:TerminalRun;open:OpenDetail}){
  const shelf=evidenceShelf(run)
  if(!shelf.length)return null
  const count=shelf.reduce((sum,group)=>sum+group.items.length,0)
  return <details className="sources" data-sources>
    <summary>本次用到的资料 · {count} 条</summary>
    {shelf.map(group=><div className="sources-row" key={group.family}><small>{group.name}</small>
      <span className="evidence-links">{group.items.map(({id,label})=>pill({id,summary:''},label,run,open))}</span></div>)}
  </details>
}

type Share=(picture:SharedPicture)=>void
function ReportActions({run,share}:{run:TerminalRun;share:Share}){
  const [note,setNote]=useState('')
  const markdown=()=>reportMarkdown(run,roleName,statusLabel)
  async function copy(){
    const text=markdown()
    if(!text)return
    try{await navigator.clipboard.writeText(text);setNote('已复制')}catch{setNote('复制没成功，可以改用“下载”')}
  }
  function download(){
    const text=markdown()
    if(!text)return
    saveFile(new Blob([text],{type:'text/markdown;charset=utf-8'}),reportFile(run))
    setNote('已下载')
  }
  useEffect(()=>{if(!note)return;const t=setTimeout(()=>setNote(''),2500);return ()=>clearTimeout(t)},[note])
  return <span className="report-actions">
    {note&&<span role="status">{note}</span>}
    <button type="button" onClick={()=>void copy()}>复制报告</button>
    <button type="button" onClick={download}>下载 Markdown</button>
    <button type="button" onClick={()=>share(sharePicture(reportFile(run).replace(/\.md$/,'.png'),drawReport(run)))}>分享</button>
  </span>
}

const lineDays=60
/** The stock's own closes behind its name. The full chart is among the study's cards, so this one is not read out. */
function PriceLine({bars=[]}:{bars?:readonly ChartBar[]}){
  const line=useMemo(()=>closeLine(bars.slice(-lineDays)),[bars])
  return line&&<div className="cover-chart" aria-hidden="true">
    <svg viewBox="0 0 100 100" preserveAspectRatio="none"><path className="area" d={line.path+'L100 130L0 130Z'}/><path className="line" d={line.path} vectorEffect="non-scaling-stroke"/></svg>
    <i style={{top:line.end+'%'}}/><small>近 {Math.min(bars.length,lineDays)} 个交易日收盘价</small>
  </div>
}
function Cover({run,share}:{run:TerminalRun;share:Share}){
  const facts=coverFacts(run), only=horizonNote(run)
  return <header className="cover">
    <PriceLine bars={run.chart?.bars}/>
    <div className="cover-line"><i aria-hidden="true"/><span>研究报告</span>
      {run.asOf&&<time dateTime={run.spot?.at??run.asOf}>截至 {coverDay(run.asOf)}{run.spot&&' 盘中 '+run.spot.at.slice(11,16)}</time>}
      <ReportActions run={run} share={share}/></div>
    <h2>{run.name??run.symbol}</h2>
    <p className="cover-sub">{run.name&&<span>{run.symbol}</span>}
      {only?<span data-horizons>{only}</span>:run.horizons?.map(horizon=><span key={horizon}>{horizonNames[horizon]}</span>)}
      {run.outcome&&<span>{statusLabel(run.outcome)}</span>}</p>
    {facts.length>0&&<dl className="cover-facts">{facts.map(fact=><div key={fact.name}><dt>{fact.name}</dt>
      <dd data-tone={!fact.value?undefined:fact.value>0?'up':'down'}>{fact.text}</dd></div>)}</dl>}
  </header>
}

export function Report({run,open,arrived=false,reveal}:{run:TerminalRun;open:OpenDetail;arrived?:boolean;reveal?:(node:HTMLElement)=>void}){
  const report=run.report
  const shown=!!report&&run.stage==='complete'&&run.status==='completed'
  const head=useRef<HTMLElement>(null), brought=useRef(false)
  const [shared,setShared]=useState<SharedPicture>()
  // A study that ends while it is watched leaves the reader at the foot of a long report:
  // the conversation brings its head into view, once.
  useEffect(()=>{
    if(!arrived||!shown||brought.current||!head.current||!reveal)return
    brought.current=true
    reveal(head.current)
  },[arrived,shown,reveal])
  if(!report||!shown)return null
  return <section className="sheet" ref={head} aria-label="研究报告" data-published-report data-arrived={arrived||undefined}>
    <Cover run={run} share={setShared}/>
    {shared&&<ShareDialog picture={shared} close={()=>setShared(undefined)}/>}
    <div className="sheet-body">
      {report.proposal?.basis&&<View item={report.proposal} run={run} open={open}/>}
      {report.synthesis&&<Product item={report.synthesis} run={run} open={open}/>}
      {report.risk?<Product item={report.risk} run={run} open={open} folded/>:
        run.mode==='quick'&&<p className="muted" data-unreviewed>{quickNote}</p>}
      <Sources run={run} open={open}/>
    </div>
  </section>
}
