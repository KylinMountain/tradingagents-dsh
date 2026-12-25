import {useSpot,spotLabel,shanghaiDay} from './useSpot'
import {signedPct,tone} from './board-api'
import React, {useEffect,useRef,useState} from 'react'
import {Chart} from './Chart'
import {RoleIcon,roleLabels} from './role-icons'
import {historyDisplayState,researchPhaseIsRunning,researchRunIsSettled} from './client-api'
import type {TerminalHost, TerminalRun, TerminalProduct, TerminalRunSummary} from './terminal-model'
import {useResearch} from './useResearch'
import {createDataClient,DataRefusal,type Brief} from './data-api'
import {unreadableStudy,unreadableStudyMessage} from './conversation'
import {Watchlist} from './Watchlist'
import {Boards} from './Boards'
import {Loading} from './Loading'
import {TeamFlow} from './TeamFlow'
import {seatLine,type SeatLive} from './seat-stream'
import {activityLines,auditLine,claimGroups,disclaimer,elapsed,horizonFacts,horizonNames,horizonNote,missingKinds,pointGroups,quickNote,relayOf,reportMarkdown,stanceNames,teamFlow,toolLabel,uncitedIn,uncitedNote,unverifiedIn,unverifiedNote} from './research-activity'
import {evidenceLabel,evidenceParts,evidenceShelf,sentences} from './report-view'

const stages = [
  { id: 'analyst', name: '资料分析' },
  { id: 'research', name: '多空辩论' },
  { id: 'trader', name: '形成观点' },
  // The risk seats and their judge in a full study, one reviewer in a standard one.
  { id: 'risk', name: '复核裁决' },
] as const
// A quick study is the research director alone: it has only the stage where the view is stated.
const stagesOf = (run: Pick<TerminalRun,'mode'>) => run.mode === 'quick' ? stages.filter(s => s.id === 'trader') : stages
const stageIndex = (stage: string) => stage === 'complete' ? stages.length : stages.findIndex(s => s.id === stage)
const stageNames = Object.fromEntries(stages.map(s => [s.id, s.name]))
const runningPhrases:Record<string,string>={analyst:'分析师在看资料',research:'多空双方在辩论',trader:'正在形成研究观点',risk:'正在复核'}
const nativeTitles:Record<string,string>={analyst:'Analysis',research:'Research',trader:'Proposal',risk:'Risk review'}
const statusNames: Record<string,string> = {
  accepted:'已收到', queued:'排队中', starting:'正在启动', completed:'已完成', pending:'等待中', not_started:'还没开始', waiting:'等待中', running:'进行中', unavailable:'状态待确认', in_progress:'进行中', revision_required:'需要修订', approved_for_research:'复核通过',
  revision_exhausted:'修订次数用完', rejected:'复核未通过', unreviewed:'快速研究 · 未复核', failed:'没能完成', cancelled:'已取消',
  timed_out:'超时了', interrupted:'中断了', reconciliation_needed:'正在确认进度',
}
const statusLabel=(status:string)=>Object.hasOwn(statusNames,status)?statusNames[status]:'状态待确认'
const stateDot=(status:string)=>status==='completed'?'done':status==='running'||status==='in_progress'?'live':'idle'

export type Detail = {kind:'history'} | {kind:'briefs'} | {kind:'watchlist'} | {kind:'boards'} | {
  kind:'run'; runId:string; stage?:string; role?:string; evidenceId?:string; fromHistory?:boolean
}
export type OpenDetail=(next:Detail,trigger:HTMLButtonElement)=>void

// A reference is shown by what the evidence is; its id stays on the button for whoever needs it.
const evidenceLinks=(ids:readonly string[],item:TerminalProduct,run:TerminalRun,open:OpenDetail)=>ids.flatMap(id=>run.evidence?.find(e=>e.id===id)??[]).map(found=>
  <button type="button" key={found.id} data-evidence-id={found.id} title={found.id}
    onClick={e=>open({kind:'run',runId:run.runId,stage:item.stage,evidenceId:found.id},e.currentTarget)}>{evidenceLabel(found)}</button>)
// A seat's claims with their references. By horizon they come under the horizon each speaks to; `only` keeps one horizon's.
function Claims({item,run,open,only}:{item:TerminalProduct;run:TerminalRun;open:OpenDetail;only?:string}){
  const groups=claimGroups(item).filter(group=>!only||group.horizon===only)
  return <>{groups.map((group,g)=><React.Fragment key={group.horizon??g}>
    {group.horizon&&!only&&<p className="horizon-head" data-horizon={group.horizon}>{horizonNames[group.horizon]}</p>}
    <ol className="claims" data-claims>{group.claims.map(({claim,index})=>
      <li key={index}><span>{claim.text}</span>
        <span className="evidence-links">{evidenceLinks(claim.evidenceIds,item,run,open)}</span>
        <Unverified item={item} part="claim" index={index}/></li>)}</ol>
  </React.Fragment>)}</>
}

function Publication({item,run,open}:{item:TerminalProduct;run:TerminalRun;open:OpenDetail}){
  const title=item.role==='research_manager'?item.stance?'研究总监 · 研究观点':item.basis?'研究总监 · 研究小结':'研究总监 · 阶段综合':item.role==='risk_judge'?'独立风控 · 最终裁决':
    item.role==='reviewer'?'独立复核 · 裁决':
    item.role&&Object.hasOwn(roleLabels,item.role)?roleLabels[item.role]:item.title
  // Each claim shows its own references; the product's row keeps only those no claim carries.
  const inClaims=new Set(item.claims?.flatMap(claim=>claim.evidenceIds))
  const own=evidenceLinks(item.evidenceIds.filter(id=>!inClaims.has(id)),item,run,open)
  const check=auditLine(item)
  return <article className="publication">
    <h3>{title}</h3><p className="report">{item.text}</p>
    <Unverified item={item} part="text"/>
    {item.revision!==undefined&&<small>修订 {item.revision}</small>}
    <Claims item={item} run={run} open={open}/>
    {!!own.length&&<div className="evidence-links">{own}</div>}
    {check&&!item.basis&&<p className="audit-line" data-unverified={untraced(item)||undefined}>{check}</p>}
    {item.basis&&<Stance item={item}/>}
    {!!item.limitations?.length&&<section className="publication-limits"><p className="eyebrow">未确认 / 反证</p>
      <ul>{item.limitations.map((text,i)=><li key={i}>{text}</li>)}</ul></section>}
  </article>
}

// A figure no evidence states is a warning; one whose evidence was only left out of the references is a note.
function Unverified({item,part,index}:{item:TerminalProduct;part:'text'|'claim'|'basis'|'risk';index?:number}){
  const missed=unverifiedIn(item,part,index), uncited=uncitedIn(item,part,index)
  return <>{!!missed.length&&<small className="unverified" data-unverified>{unverifiedNote(missed)}</small>}
    {!!uncited.length&&<small className="uncited" data-uncited>{uncitedNote(uncited)}</small>}</>
}
const untraced=(item:TerminalProduct)=>item.audit?.unverified.filter(f=>!f.elsewhere).length

function Stance({item,hero=false,run,open}:{item:TerminalProduct;hero?:boolean;run?:TerminalRun;open?:OpenDetail}){
  // Without a stance the study concluded no direction: a summary and the points on each side.
  if(!item.basis)return null
  const point=(part:'basis'|'risk')=>({text,index}:{text:string;index:number})=><li key={index}>{text}<Unverified item={item} part={part} index={index}/></li>
  const check=auditLine(item)
  // By horizon the report sets each horizon out whole: what the analyst established there, then the points on each side.
  const facts=hero&&run?horizonFacts(run):undefined
  return <section className="stance" data-stance={item.stance} data-hero={hero||undefined}>
    <p className="stance-head"><span className="eyebrow">{item.stance?'研究结论':'研究小结'}</span>{item.stance&&<b className="stance-pill">{stanceNames[item.stance]}</b>}</p>
    {hero&&<div className="stance-summary">{sentences(item.text).map((line,i)=><p key={i}>{line}</p>)}</div>}
    {hero&&<Unverified item={item} part="text"/>}
    {pointGroups(item).map((group,g)=><div className="horizon" key={group.horizon??g} data-horizon={group.horizon}>
      {group.horizon&&<h4 className="horizon-head">{horizonNames[group.horizon]}</h4>}
      {group.horizon&&facts&&run&&open&&facts.claims?.some(claim=>claim.horizon===group.horizon)&&<div className="horizon-facts" data-facts>
        <p className="eyebrow">资料显示</p><Claims item={facts} run={run} open={open} only={group.horizon}/></div>}
      <div className="stance-grid">
        {!!group.basis.length&&<div><p className="eyebrow">{item.stance?'主要依据':'有利的论据'}</p><ul>{group.basis.map(point('basis'))}</ul></div>}
        {!!group.risks.length&&<div><p className="eyebrow">{item.stance?'风险点':'不利的论据和风险'}</p><ul>{group.risks.map(point('risk'))}</ul></div>}
        {group.horizon&&!group.basis.length&&<div><p className="eyebrow">{item.stance?'主要依据':'有利的论据'}</p><p className="muted">这个维度上，资料里没有明显有利的论据。</p></div>}
        {group.horizon&&!group.risks.length&&<div><p className="eyebrow">{item.stance?'风险点':'不利的论据和风险'}</p><p className="muted">这个维度上，资料里没有明显不利的论据。</p></div>}
      </div>
    </div>)}
    {check&&<p className="audit-line" data-unverified={untraced(item)||undefined}>{check}</p>}
  </section>
}

/** Everything the study was given, by what it is about. Each opens its own text. */
function Sources({run,open}:{run:TerminalRun;open:OpenDetail}){
  const shelf=evidenceShelf(run)
  if(!shelf.length)return null
  const count=shelf.reduce((sum,group)=>sum+group.items.length,0)
  return <details className="sources" data-sources>
    <summary>本次用到的资料 · {count} 条</summary>
    {shelf.map(group=><div className="sources-row" key={group.family}><small>{group.name}</small>
      <span className="evidence-links">{group.items.map(item=><button type="button" key={item.id} data-evidence-id={item.id} title={item.id}
        onClick={e=>open({kind:'run',runId:run.runId,evidenceId:item.id},e.currentTarget)}>{item.label}</button>)}</span></div>)}
  </details>
}

function ReportActions({run}:{run:TerminalRun}){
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
    const url=URL.createObjectURL(new Blob([text],{type:'text/markdown;charset=utf-8'}))
    const a=document.createElement('a')
    a.href=url;a.download=(run.name??run.symbol??'研究')+'-'+(run.asOf??'')+'.md'
    document.body.append(a);a.click();a.remove()
    setTimeout(()=>URL.revokeObjectURL(url),1000)
    setNote('已下载')
  }
  useEffect(()=>{if(!note)return;const t=setTimeout(()=>setNote(''),2500);return ()=>clearTimeout(t)},[note])
  return <div className="report-actions">
    <button type="button" onClick={()=>void copy()}>复制报告</button>
    <button type="button" onClick={download}>下载 Markdown</button>
    {note&&<span className="muted" role="status">{note}</span>}
  </div>
}

function Report({run,open,arrived=false,reveal}:{run:TerminalRun;open:OpenDetail;arrived?:boolean;reveal?:(node:HTMLElement)=>void}){
  const report=run.report
  const shown=!!report&&run.stage==='complete'&&run.status==='completed'
  const head=useRef<HTMLElement>(null), brought=useRef(false)
  // A study that ends while it is watched leaves the reader at the foot of a long report:
  // the conversation brings its head into view, once.
  useEffect(()=>{
    if(!arrived||!shown||brought.current||!head.current||!reveal)return
    brought.current=true
    reveal(head.current)
  },[arrived,shown,reveal])
  if(!report||!shown)return null
  return <section className="finished" ref={head} data-published-report data-arrived={arrived||undefined}>
    <div className="report-head"><h2>研究报告{horizonNote(run)&&<small className="muted" data-horizons> · {horizonNote(run)}</small>}</h2><ReportActions run={run}/></div>
    {report.proposal&&<Stance item={report.proposal} hero run={run} open={open}/>}
    {report.synthesis&&<Publication item={report.synthesis} run={run} open={open}/>}
    {report.risk?<Publication item={report.risk} run={run} open={open}/>:
      run.mode==='quick'&&<p className="muted" data-unreviewed>{quickNote}</p>}
    <Sources run={run} open={open}/>
  </section>
}

function ResearchDate({value}:{value?:string}){
  return value?<small className="research-date">研究截至 <time dateTime={value}>{value}</time></small>:null
}

function MarketPreview({run}:{run:TerminalRun}){
  const box=useRef<HTMLDivElement>(null)
  const [visible,show]=useState(false)
  useEffect(()=>{
    if(!box.current)return
    if(typeof IntersectionObserver==='undefined'){show(true);return}
    const observer=new IntersectionObserver(([entry])=>show(entry.isIntersecting))
    observer.observe(box.current)
    return ()=>observer.disconnect()
  },[])
  const symbol=run.symbol??''
  const quote=useSpot('watch',symbol,visible&&run.asOf===shanghaiDay()&&/\.(SH|SZ)$/.test(symbol))[0]
  const pinned=run.evidence?.find(e=>e.id.startsWith('spot-'))
  return <div ref={box}>
    {quote&&<p className="spot-price" data-tone={tone(quote.pct_chg)}>{symbol}　{quote.price.toFixed(2)}　{signedPct(quote.pct_chg)} <small>{spotLabel(quote.trade_time)} · 腾讯行情</small></p>}
    {run.chart?<Chart value={run.chart} quote={quote}/>:run.symbol&&run.asOf?<p className="chart-notice">本轮研究未附日线行情。</p>:null}
    {pinned&&<p className="muted">研究采用的快照 · {pinned.summary}</p>}
    {quote&&!pinned&&<p className="muted">当前报价仅供查看，未纳入本次研究。</p>}
  </div>
}

const roleName=(role:string)=>Object.hasOwn(roleLabels,role)?roleLabels[role]:role

/** Each step of the study as it happens, so nobody waits on a bare spinner. */
function Progress({run,open}:{run:TerminalRun;open:boolean}){
  const [now,setNow]=useState(()=>Date.now())
  const live=!!run.live
  useEffect(()=>{
    if(!live)return
    const timer=setInterval(()=>setNow(Date.now()),1000)
    return ()=>clearInterval(timer)
  },[live])
  const [all,setAll]=useState(false)
  const lines=activityLines(run,roleName,now)
  if(!lines.length)return null
  // While it runs, keep the newest steps in view; the rest is one tap away.
  const shown=open&&!all&&lines.length>6?lines.slice(-6):lines
  const list=<ol className="activity">{shown.map(line=><li key={line.id} data-live={line.live||undefined}>
    {line.at&&<time dateTime={line.at}>{new Date(line.at).toLocaleTimeString('zh-CN',{hour12:false})}</time>}
    <span>{line.text}</span>
    {line.excerpt&&<q className="excerpt">{line.excerpt}</q>}
    {!!line.tools?.length&&<ul className="tool-calls">{line.tools.map((call,i)=><li key={i}>
      <details><summary><i aria-hidden="true" data-done={call.done||undefined}/>调用 {toolLabel(call.name)}</summary><pre>{call.input||'（无参数）'}</pre></details>
    </li>)}</ul>}
  </li>)}</ol>
  return open?<section className="receipts activity-live" aria-label="研究过程">
      <p className="activity-head"><span className="eyebrow">研究过程</span><span className="muted">{lines.length} 步</span>
        {lines.length>6&&<button type="button" className="link-button" onClick={()=>setAll(v=>!v)}>{all?'只看最新':'展开全部'}</button>}</p>
      {list}
    </section>
    :<details className="receipts"><summary>研究过程 · {lines.length} 步</summary>{list}</details>
}


/**
 * The study as a relay in the conversation: which seat holds the baton, what
 * it is doing now, and a short hand-off when it passes to the next seat.
 * Motion is CSS only and stops under prefers-reduced-motion.
 */
function RelayStrip({run,running}:{run:TerminalRun;running:boolean}){
  const relay=relayOf(run,roleName)
  const key=relay.gathering?'gathering':relay.current?.role??(relay.finished?'report':'')
  const previous=useRef(key)
  const [handoff,setHandoff]=useState<{from:string;to:string;n:number}|null>(null)
  useEffect(()=>{
    const from=previous.current
    previous.current=key
    if(!key||from===key||!from)return
    const name=(k:string)=>k==='gathering'?'取资料':k==='report'?'报告':relay.seats.find(s=>s.role===k)?.label??k
    setHandoff(h=>({from:name(from),to:name(key),n:(h?.n??0)+1}))
    const timer=setTimeout(()=>setHandoff(null),2400)
    return ()=>clearTimeout(timer)
  },[key])
  const [now,setNow]=useState(()=>Date.now())
  useEffect(()=>{
    if(!running)return
    const timer=setInterval(()=>setNow(Date.now()),1000)
    return ()=>clearInterval(timer)
  },[running])
  // This line says what is happening now; once nothing is, the team's graph and the report say the rest.
  if(!relay.seats.length||!running)return null
  const time=elapsed(relay.since,now)
  return <section className="relay" aria-label="研究接力">
    <div className="relay-now" role="status" aria-live="polite">
      {handoff&&<p className="relay-handoff" key={handoff.n}><span>{handoff.from}</span><i aria-hidden="true"/><span>{handoff.to}</span></p>}
      {relay.gathering?<p className="relay-line" key="gathering"><span className="relay-live-dot" aria-hidden="true"/><strong>正在取资料</strong>：行情、财报、估值、资金流向、公告和新闻</p>
        :relay.current?<p className="relay-line" key={relay.current.role}><span className="relay-live-dot" aria-hidden="true"/><strong>{relay.current.label}</strong>正在研究{time?<span className="muted"> · 已用 {time}</span>:'…'}</p>
        :<p className="relay-line" key="between"><span className="relay-live-dot" aria-hidden="true"/>正在交给下一位…</p>}
      {!!relay.lines.length&&<ul className="relay-steps">{relay.lines.map(line=><li key={line.id}>{line.text}</li>)}</ul>}
    </div>
  </section>
}

export function ResearchCard({host,runId,status,rail,open,fresh,arrived=false,reveal,seats}:{
  host:TerminalHost;runId:string;status:string;rail:Detail|null;open:OpenDetail;fresh:boolean;arrived?:boolean;reveal?:(node:HTMLElement)=>void
  seats?:readonly SeatLive[]
}){
  const {run,error,reload}=useResearch(host,runId,status)
  if(!run)return error?<p className="muted" role="status">{error} <button type="button" onClick={reload}>重新读取</button></p>
    :<div className="skeleton" role="status" aria-label="正在读取研究进度"><i/><i/><i/></div>
  if(unreadableStudy(run))return <p className="muted" role="status">{unreadableStudyMessage}</p>
  const roster=run.analysts??[]
  const done=roster.filter(r=>r.status==='completed').length
  const live=roster.filter(r=>stateDot(r.status)==='live').length
  // A reference opened from the report is not a stage being read.
  const reading=rail?.kind==='run'&&rail.runId===runId&&!rail.evidenceId?rail:undefined
  const active=reading&&!reading.role?reading.stage:undefined
  const waiting=status==='reconciliation_needed'||run.status==='reconciliation_needed'
  const visibleStatus=waiting?'reconciliation_needed':run.status
  const running=fresh&&!error&&!waiting&&(run.status==='running'||run.status==='in_progress')&&!researchRunIsSettled(status)
  const reported=!!run.report&&run.stage==='complete'&&run.status==='completed'
  const flow=teamFlow(run,roleName)
  // Each working seat's card shows the end of what it is writing, as it comes.
  const writing=Object.fromEntries((seats??[]).filter(seat=>seat.runId===runId).map(seat=>[seat.role,seatLine(seat.text)]))
  const team=flow.columns.some(column=>column.nodes.length)&&<TeamFlow flow={flow} active={reading?.role} arrived={arrived} writing={writing}
    open={(node,trigger)=>open({kind:'run',runId,stage:node.stage,role:node.role},trigger)}/>
  const stageList=<nav className="phases" aria-label="研究阶段">
    {stagesOf(run).map((stage,i)=>{
      const native=run.nativePhase?.stage===stage.id?run.nativePhase:run.tasks?.find(t=>t.title===nativeTitles[stage.id])
      const current=run.stage===stage.id
      const taskStatus=waiting&&stateDot(native?.status??'pending')==='live'?'reconciliation_needed':native?.status
      const spinning=researchPhaseIsRunning(run.status,taskStatus,current,running)
      const state=stage.id==='analyst'&&roster.length?'已完成 '+done+'/'+roster.length+' 席':taskStatus?statusLabel(taskStatus):'待确认'
      return <button type="button" key={stage.id} data-stage={stage.id} data-native-current={current&&!!native}
        data-native-running={spinning} aria-pressed={active===stage.id}
        onClick={e=>open({kind:'run',runId,stage:stage.id},e.currentTarget)}>
        <span className="index">0{i+1}</span><strong>{stage.name}</strong>
        <span className="phase-status"><i aria-hidden="true" className={stateDot(taskStatus??'pending')}/>{state}</span>
        <span className="phase-meta">{stage.id==='analyst'&&spinning&&live?live+' 席进行中':''}</span>
        <span aria-hidden="true">↗</span>
      </button>
    })}
  </nav>
  const process=<Progress run={run} open={!waiting&&!researchRunIsSettled(status)&&['queued','running','in_progress'].includes(run.status)}/>
  const gaps=!!missingKinds(run).length&&<p className="muted" data-evidence-gaps>本次研究缺少：{missingKinds(run).join('、')}。分析师已被告知，结论里会说明。</p>
  return <>
    <div className="research-title" data-root-session-id={run.rootSessionId}>
      <strong>{run.name??run.symbol}</strong>{run.name&&<small className="stock-code">{run.symbol}</small>}<ResearchDate value={run.asOf}/>
      <span className="badge" role="status" data-status={visibleStatus}>
        {running?(runningPhrases[run.stage]??'正在研究'):statusLabel(waiting?visibleStatus:run.outcome??visibleStatus)}
      </span>
    </div>
    {error&&<p role="status" className="muted">{error}</p>}
    <RelayStrip run={run} running={running}/>
    {!reported&&team}
    <MarketPreview run={run}/>
    {/* The stages as rows are for a study that stopped short; one at work or finished is shown as its team. */}
    {!reported&&!running&&stageList}
    {!reported&&process}
    {gaps}
    <Report run={run} open={open} arrived={arrived} reveal={reveal}/>
    {/* Once the report is out it comes first; the team that wrote it stays below it, each seat a tap away. */}
    {reported&&<section className="study-foot" aria-label="研究过程">
      <p className="eyebrow">研究团队 · 点开任一席看它的材料</p>
      {team}
      {process}
    </section>}
    {run.status==='completed'&&!run.report&&<p className="muted">研究已结束，暂时没有可核实的报告。</p>}
  </>
}

/** When a study was asked for, in the reader's own day: 12-22 14:05. */
const startedLabel=(at:string)=>{
  const d=new Date(at), two=(n:number)=>String(n).padStart(2,'0')
  return two(d.getMonth()+1)+'-'+two(d.getDate())+' '+two(d.getHours())+':'+two(d.getMinutes())
}

function History({host,select}:{host:TerminalHost;select:(id:string)=>void}){
  const [items,setItems]=useState<readonly TerminalRunSummary[]>()
  const [failed,setFailed]=useState(false),[epoch,setEpoch]=useState(0)
  useEffect(()=>{
    let active=true
    void host.list().then(value=>{if(active){setItems(value);setFailed(false)}})
      .catch(()=>{if(active){setFailed(true);setItems(undefined)}})
    return ()=>{active=false}
  },[host,epoch])
  return <>
    <button type="button" className="subtle" onClick={()=>setEpoch(x=>x+1)}>刷新历史</button>
    {failed?<p role="status">暂时读不到历史，请稍后重试。</p>:!items?<Loading label="正在读取历史…"/>:
      !items.length?<p className="muted">这里还没有研究记录。</p>:
      items.map(item=>{
        const status=unreadableStudy(item)?undefined:historyDisplayState(item,null,false).status
        return <button type="button" className="history-row" key={item.runId} data-run-id={item.runId} onClick={()=>select(item.runId)}>
          <strong>{item.name??item.symbol??'研究'}{item.name&&<small className="stock-code">{item.symbol}</small>}</strong>
          <span className="history-status" data-status={status}>{status?statusLabel(status):'记录暂时读不到'}</span>
          {item.question&&<p className="history-question">{item.question}</p>}
          <small className="history-when"><ResearchDate value={item.asOf}/>{item.startedAt&&<> · {startedLabel(item.startedAt)}发起</>}</small>
        </button>
      })}
  </>
}

/**
 * A brief as it is written: numbered section titles (一、要闻), items that open
 * with a dot, and plain lines. Shown as headings and lists so forty items are
 * not one block of text; nothing is reworded.
 */
function BriefText({content}:{content:string}){
  const blocks:{title?:string;items:string[];lines:string[]}[]=[]
  for(const raw of content.split('\n')){
    const line=raw.trim()
    if(!line)continue
    if(/^[一二三四五六七八九十]+、/.test(line)){blocks.push({title:line,items:[],lines:[]});continue}
    if(!blocks.length)blocks.push({items:[],lines:[]})
    const item=/^[·•\-]\s*(.+)$/.exec(line)
    if(item)blocks.at(-1)!.items.push(item[1]);else blocks.at(-1)!.lines.push(line)
  }
  return <div className="brief-text">{blocks.map((block,i)=><section key={i}>
    {block.title&&<h3>{block.title}</h3>}
    {block.lines.map((line,j)=><p key={j}>{line}</p>)}
    {!!block.items.length&&<ul>{block.items.map((item,j)=><li key={j}>{item}</li>)}</ul>}
  </section>)}</div>
}

// The cloud's shared briefs: written four times a day, the same for everyone.
function Briefs(){
  const [client]=useState(createDataClient)
  const [items,setItems]=useState<readonly Brief[]>()
  const [failed,setFailed]=useState(''),[epoch,setEpoch]=useState(0)
  useEffect(()=>{
    const stop=new AbortController()
    void client.briefs(stop.signal).then(value=>{setItems(value);setFailed('')})
      .catch(error=>{if(!stop.signal.aborted){setItems(undefined);setFailed(error instanceof DataRefusal?error.message:'暂时读不到资讯，请稍后重试。')}})
    return ()=>stop.abort()
  },[client,epoch])
  return <>
    <p className="muted brief-note">每天 08:30、11:40、15:30、21:30 各整理一次，所有人看到的是同一份。只写事实，不构成投资建议。</p>
    <button type="button" className="subtle" onClick={()=>setEpoch(x=>x+1)}>刷新</button>
    {failed?<p role="status">{failed}</p>:!items?<Loading label="正在读取资讯…" rows={8}/>:
      !items.length?<p className="muted">还没有资讯。云端开通新闻后，下一个整理时间点会生成第一份。</p>:
      items.map(item=><article className="brief-card" key={item.slot}>
        <header><strong>{item.title}</strong><small>{item.slot.slice(11)||item.slot.slice(5)} 整理</small></header>
        <BriefText content={item.content}/>
      </article>)}
  </>
}

function ResearchDetail({host,panel,select}:{host:TerminalHost;panel:Extract<Detail,{kind:'run'}>;select:(next:Detail)=>void}){
  const {runId,stage,role,evidenceId}=panel
  const {run,error,reload}=useResearch(host,runId)
  if(error)return <p role="status">{error} <button type="button" onClick={reload}>重新读取</button></p>
  if(!run)return <Loading label="正在读取…" rows={5}/>
  if(unreadableStudy(run))return <p className="muted" role="status">{unreadableStudyMessage}</p>
  if(evidenceId){
    const found=run.evidence?.find(item=>item.id===evidenceId)
    if(!found)return <p className="report">暂时无法读取此证据。</p>
    const parts=evidenceParts(found.summary)
    return <article className="evidence-card" data-evidence-id={found.id}>
      <h3>{evidenceLabel(found)}</h3>
      {parts.meta&&<p className="muted">{parts.meta}</p>}
      {parts.facts.length>1?<ul className="evidence-facts">{parts.facts.map((fact,i)=><li key={i}>{fact}</li>)}</ul>
        :<p className="report">{parts.facts[0]??found.summary}</p>}
      <small className="muted">编号 {found.id}</small>
    </article>
  }
  const open:OpenDetail=next=>{if(next.kind==='run')select({...panel,evidenceId:next.evidenceId})}
  if(!stage)return <>
    <div className="research-title"><p className="badge">{statusLabel(run.outcome??run.status)}</p><ResearchDate value={run.asOf}/></div>
    {run.researchQuestion&&<p className="report">{run.researchQuestion}</p>}
    <nav className="archived-phases" aria-label="研究阶段">{stagesOf(run).map(s=>
      <button type="button" key={s.id} onClick={()=>select({...panel,stage:s.id})}>{s.name}</button>)}</nav>
    {!!missingKinds(run).length&&<p className="muted" data-evidence-gaps>本次研究缺少：{missingKinds(run).join('、')}。分析师已被告知，结论里会说明。</p>}
    <Report run={run} open={open}/>
    {run.status==='completed'&&run.report&&<p className="disclaimer" data-disclaimer>{disclaimer}</p>}
    {!run.report&&<p className="muted">还没有已发布的报告。</p>}
  </>
  const seats=run.analysts??[]
  if(stage==='analyst'&&!role&&seats.length){
    return <>
      <p className="badge">已完成 {seats.filter(s=>s.status==='completed').length}/{seats.length} 席</p>
      <div className="role-list">{seats.map(seat=>{
        const product=seat.status==='completed'&&seat.taskId?run.products?.filter(p=>p.stage===stage&&p.role===seat.role&&p.taskId===seat.taskId).at(-1):undefined
        return <button type="button" key={seat.role} data-role={seat.role} onClick={()=>select({...panel,role:seat.role})}>
          <RoleIcon role={seat.role}/><span className="role-copy"><strong>{roleLabels[seat.role]??seat.role}</strong>
            {product&&<small className="seat-excerpt">{product.text.slice(0,96)}</small>}</span>
          <small className="phase-status"><i aria-hidden="true" className={stateDot(seat.status)}/>{statusLabel(seat.status)}</small><span aria-hidden="true">›</span>
        </button>
      })}</div>
    </>
  }
  const products=run.products?.filter(p=>p.stage===stage&&(!role||p.role===role))??[]
  return products.length?<> {products.map((item,i)=><Publication key={item.id??i} item={item} run={run} open={open}/>)}</>:
    <p className="muted">暂时没有已发布的材料。</p>
}

/**
 * A panel with its own way back. Beside the conversation it is the detail of
 * a study (a sheet over it on a narrow window); as a page it is one of the
 * terminal's views, with the whole width to itself.
 */
export function DetailRail({host,detail,close,narrow,ask,page=false}:{host:TerminalHost;detail:Detail;close:()=>void;narrow:boolean;ask?:(text:string)=>void;page?:boolean}){
  const [path,setPath]=useState<Detail[]>([detail])
  const root=useRef<HTMLElement>(null)
  const back=useRef<HTMLButtonElement>(null), exit=useRef<HTMLButtonElement>(null)
  const panel=path[path.length-1]
  const deep=path.length>1
  useEffect(()=>{(back.current??exit.current)?.focus()},[panel])
  useEffect(()=>{
    function keyboard(e:KeyboardEvent){
      const inside=root.current?.contains(document.activeElement)
      if(e.key==='Escape'&&!e.defaultPrevented){
        if(page){
          // A page leaves one level at a time, and never while something is being typed.
          const target=e.target
          if(!inside||!(target instanceof HTMLElement)||target.closest('input,textarea,select,[contenteditable="true"]'))return
          e.preventDefault()
          if(deep)setPath(old=>old.slice(0,-1));else close()
        }else if(narrow||inside){e.preventDefault();close()}
        return
      }
      if(e.key!=='Tab'||!narrow||page)return
      const tabs=Array.from(root.current?.querySelectorAll<HTMLElement>('button:not([disabled]),a[href],summary')??[]).filter(el=>el.getClientRects().length)
      const first=tabs[0],last=tabs.at(-1)
      if(!first||!last)return
      if(!inside||(e.shiftKey&&document.activeElement===first)||(!e.shiftKey&&document.activeElement===last)){
        e.preventDefault();(e.shiftKey?last:first).focus()
      }
    }
    document.addEventListener('keydown',keyboard)
    return ()=>document.removeEventListener('keydown',keyboard)
  },[narrow,close,page,deep])
  const select=(next:Detail)=>setPath(old=>[...old,next])
  const title=panel.kind==='history'?'历史研究':panel.kind==='briefs'?'今日资讯':panel.kind==='watchlist'?'自选股':panel.kind==='boards'?'板块':panel.evidenceId?'资料':panel.role?roleLabels[panel.role]??panel.role:
    panel.stage?stageNames[panel.stage]:'研究详情'
  const content=<>
    <div className="rail-top">
      {deep?<button type="button" ref={back} className="subtle" onClick={()=>setPath(old=>old.slice(0,-1))}>‹ 返回</button>:
        !page&&<small className="eyebrow">{panel.kind!=='run'?'投研对话':panel.evidenceId?'研究用到的资料':panel.stage?'阶段详情 / 0'+(stageIndex(panel.stage)+1):'投研对话'}</small>}
      {!page&&<button type="button" ref={exit} aria-label="关闭详情" onClick={close}>×</button>}
    </div>
    <div className="detail-content" key={title}>
      {/* An item of evidence is headed by its own name. */}
      {!(panel.kind==='run'&&panel.evidenceId)&&<h2>{panel.kind==='run'&&panel.role&&<RoleIcon role={panel.role}/>}{title}</h2>}
      {panel.kind==='history'?<History host={host} select={runId=>select({kind:'run',runId,fromHistory:true})}/>:
        panel.kind==='briefs'?<Briefs/>:
        panel.kind==='watchlist'?<Watchlist ask={ask} open={runId=>select({kind:'run',runId,fromHistory:true})}/>:
        panel.kind==='boards'?<Boards ask={ask}/>:
        <ResearchDetail host={host} panel={panel} select={select}/>}
    </div>
  </>
  if(page)return <section className="detail-page" ref={root} aria-label={title} data-view={detail.kind}><div className="page-body">{content}</div></section>
  return <>
    <div className="sheet-shade" aria-hidden="true" onClick={close}/>
    <aside className="detail-rail" ref={root} role={narrow?'dialog':undefined} aria-modal={narrow||undefined} aria-label={title}>{content}</aside>
  </>
}
