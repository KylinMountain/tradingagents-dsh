import {Screens} from './Screen'
import React, {useEffect,useRef,useState} from 'react'
import {RoleIcon,roleLabels,roleName} from './role-icons'
import {historyDisplayState,researchPhaseIsRunning,researchRunIsSettled} from './client-api'
import type {SpotSnapshot, TerminalHost, TerminalRun, TerminalRunSummary} from './terminal-model'
import {useResearch} from './useResearch'
import {unreadableStudy,unreadableStudyMessage} from './conversation'
import {Watchlist} from './Watchlist'
import {Boards} from './Boards'
import {Book} from './Book'
import {Trades} from './Trades'
import {Briefs} from './Briefs'
import {Market} from './Market'
import {StockQuote,type OpenQuote} from './Quote'
import {Loading} from './Loading'
import {Publications,Report} from './Report'
import {EvidenceText} from './EvidenceViews'
import {StudyStream} from './StudyStream'
import {cardsOf,gatheredRun,type Gathered} from './study-stream'
import type {SeatLive} from './seat-stream'
import {activityLines,awaitsModel,disclaimer,elapsed,missingKinds,relayOf,statusLabel,studyDay,teamFlow,toolLabel} from './research-activity'
import {evidenceLabel,evidenceParts} from './report-view'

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
const stateDot=(status:string)=>status==='completed'?'done':status==='running'||status==='in_progress'?'live':'idle'

export type Detail = {kind:'history'} | {kind:'briefs'} | {kind:'market'} | {kind:'watchlist'} | {kind:'boards'} | {kind:'screens'} | {kind:'book'} | {kind:'trades'} | {kind:'quote';symbol:string;name:string} | {
  kind:'run'; runId:string; stage?:string; role?:string; evidenceId?:string; fromHistory?:boolean
}
export type OpenDetail=(next:Detail,trigger:HTMLButtonElement)=>void

function ResearchDate({of}:{of:{asOf?:string;spot?:SpotSnapshot}}){
  return of.asOf?<small className="research-date">研究截至 <time dateTime={of.spot?.at??of.asOf}>{studyDay(of)}</time></small>:null
}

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
        :relay.current?<p className="relay-line" key={relay.current.role}><span className="relay-live-dot" aria-hidden="true"/><strong>{relay.current.label}</strong>{relay.current.awaiting?'等模型恢复':'正在研究'}{time?<span className="muted"> · 已用 {time}</span>:'…'}</p>
        :<p className="relay-line" key="between"><span className="relay-live-dot" aria-hidden="true"/>正在交给下一位…</p>}
      {!!relay.lines.length&&<ul className="relay-steps">{relay.lines.map(line=><li key={line.id}>{line.text}</li>)}</ul>}
    </div>
  </section>
}

export function ResearchCard({host,runId,status,rail,open,fresh,arrived=false,reveal,seats,gathered,newest}:{
  host:TerminalHost;runId?:string;status:string;rail:Detail|null;open:OpenDetail;fresh:boolean;arrived?:boolean;reveal?:(node:HTMLElement)=>void
  seats?:readonly SeatLive[];gathered?:Gathered;newest:boolean
}){
  // A study that was the newest while it was on the page stays open when another one starts: it may be being read.
  const [unfolded,setUnfolded]=useState(newest)
  const {run:pinned,error,reload}=useResearch(host,runId,status)
  // The cards that came in while the study was gathered stay where they are when the study itself is read.
  const run=pinned??(gathered&&gatheredRun(gathered))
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
  // Gathered and in the queue, a study waits for the one before it.
  const queued=!pinned&&status==='queued'
  const visibleStatus=waiting?'reconciliation_needed':queued?'queued':run.status
  const running=fresh&&!error&&!waiting&&!queued&&['running','in_progress',...(pinned?[]:['starting'])].includes(run.status)&&!researchRunIsSettled(status)
  const reported=!!run.report&&run.stage==='complete'&&run.status==='completed'
  const flow=teamFlow(run,roleName)
  const settled=researchRunIsSettled(run.status)||researchRunIsSettled(status)
  // The newest study unfolds down the page. An older one is its report, with its cards a press away.
  const folded=!newest&&settled&&!unfolded, count=cardsOf(run).length
  const stream=!folded?<StudyStream key="stream" run={run} flow={flow} seats={(seats??[]).filter(seat=>seat.runId===runId)} open={open} running={running} settled={settled} reported={reported}/>:
    count>0&&<p key="stream"><button type="button" onClick={()=>setUnfolded(true)}>展开这次研究的过程：{count} 张图表、团队和各席发言</button></p>
  const stageList=<nav className="phases" aria-label="研究阶段">
    {stagesOf(run).map((stage,i)=>{
      const native=run.nativePhase?.stage===stage.id?run.nativePhase:run.tasks?.find(t=>t.title===nativeTitles[stage.id])
      const current=run.stage===stage.id
      // The native task of a stage that broke off is never closed: the study's own end says what became of it.
      const taskStatus=stateDot(native?.status??'pending')!=='live'?native?.status:waiting?'reconciliation_needed':settled?run.status:native?.status
      const spinning=researchPhaseIsRunning(run.status,taskStatus,current,running)
      const state=stage.id==='analyst'&&roster.length?'已完成 '+done+'/'+roster.length+' 席':taskStatus?statusLabel(taskStatus):'待确认'
      return <button type="button" key={stage.id} data-stage={stage.id} data-native-current={current&&!!native}
        data-native-running={spinning} aria-pressed={active===stage.id}
        onClick={e=>open({kind:'run',runId:run.runId,stage:stage.id},e.currentTarget)}>
        <span className="index">0{i+1}</span><strong>{stage.name}</strong>
        <span className="phase-status"><i aria-hidden="true" className={stateDot(taskStatus??'pending')}/>{state}</span>
        <span className="phase-meta">{stage.id==='analyst'&&spinning&&live?live+' 席进行中':''}</span>
        <span aria-hidden="true">↗</span>
      </button>
    })}
  </nav>
  const process=<Progress run={run} open={false}/>
  const gaps=!!missingKinds(run).length&&<p className="muted" data-evidence-gaps>本次研究缺少：{missingKinds(run).join('、')}</p>
  return <>
    <div className="research-title" data-root-session-id={run.rootSessionId}>
      <strong>{run.name??run.symbol}</strong>{run.name&&<small className="stock-code">{run.symbol}</small>}<ResearchDate of={run}/>
      <span className="badge" role="status" data-status={visibleStatus}>
        {running?awaitsModel(run)?'等模型恢复':(!pinned?status==='thinking'?'正在取资料':'正在准备研究':runningPhrases[run.stage]??'正在研究'):statusLabel(waiting?visibleStatus:run.outcome??visibleStatus)}
      </span>
    </div>
    {error&&<p role="status" className="muted">{error}</p>}
    {stream}
    {/* What is happening now comes last, where the next card will be. */}
    {pinned&&!seats?.length&&<RelayStrip run={run} running={running}/>}
    {!pinned&&error&&<button type="button" onClick={reload}>重新读取</button>}
    {/* The stages as rows are for a study that stopped short. */}
    {pinned&&!reported&&!running&&stageList}
    {gaps}
    <Report run={run} open={open} arrived={arrived} reveal={reveal}/>
    {process}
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
          <small className="history-when"><ResearchDate of={item}/>{item.startedAt&&<> · {startedLabel(item.startedAt)}发起</>}</small>
        </button>
      })}
  </>
}

function ResearchDetail({host,status,panel,select}:{host:TerminalHost;status?:string;panel:Extract<Detail,{kind:'run'}>;select:(next:Detail)=>void}){
  const {runId,stage,role,evidenceId}=panel
  const {run,error,reload}=useResearch(host,runId,status)
  if(error)return <p role="status">{error} <button type="button" onClick={reload}>重新读取</button></p>
  if(!run)return <Loading label="正在读取…" rows={5}/>
  if(unreadableStudy(run))return <p className="muted" role="status">{unreadableStudyMessage}</p>
  if(evidenceId){
    const found=run.evidence?.find(item=>item.id===evidenceId)
    if(!found)return <p className="report">暂时无法读取此证据。</p>
    const {meta}=evidenceParts(found.summary)
    return <article className="evidence-card" data-evidence-id={found.id}>
      <h3>{evidenceLabel(found)}</h3>
      {meta&&<p className="muted">{meta}</p>}
      <EvidenceText item={found}/>
      <small className="muted">编号 {found.id}</small>
    </article>
  }
  const open:OpenDetail=next=>{if(next.kind==='run')select({...panel,evidenceId:next.evidenceId})}
  if(!stage)return <>
    <div className="research-title"><p className="badge">{statusLabel(run.outcome??run.status)}</p><ResearchDate of={run}/></div>
    {run.researchQuestion&&<p className="report">{run.researchQuestion}</p>}
    <nav className="archived-phases" aria-label="研究阶段">{stagesOf(run).map(s=>
      <button type="button" key={s.id} onClick={()=>select({...panel,stage:s.id})}>{s.name}</button>)}</nav>
    {!!missingKinds(run).length&&<p className="muted" data-evidence-gaps>本次研究缺少：{missingKinds(run).join('、')}</p>}
    <Report run={run} open={open}/>
    {run.status==='completed'&&run.report&&<p className="disclaimer" data-disclaimer>{disclaimer}</p>}
    {!run.report&&<p className="muted">还没有已发布的报告。</p>}
  </>
  const seats=run.analysts??[]
  if(stage==='analyst'&&!role&&seats.length){
    return <>
      <p className="badge">已完成 {seats.filter(s=>s.status==='completed').length}/{seats.length} 席</p>
      <div className="role-list">{seats.map(seat=>{
        // A study that is over leaves the task it stopped at open on its board.
        const state=researchRunIsSettled(run.status)&&stateDot(seat.status)==='live'?'failed':seat.status
        const product=seat.status==='completed'&&seat.taskId?run.products?.filter(p=>p.stage===stage&&p.role===seat.role&&p.taskId===seat.taskId).at(-1):undefined
        return <button type="button" key={seat.role} data-role={seat.role} onClick={()=>select({...panel,role:seat.role})}>
          <RoleIcon role={seat.role}/><span className="role-copy"><strong>{roleLabels[seat.role]??seat.role}</strong>
            {product&&<small className="seat-excerpt">{product.text.slice(0,96)}</small>}</span>
          <small className="phase-status"><i aria-hidden="true" className={stateDot(state)}/>{state==='failed'?'没能交稿':statusLabel(state)}</small><span aria-hidden="true">›</span>
        </button>
      })}</div>
    </>
  }
  const products=run.products?.filter(p=>p.stage===stage&&(!role||p.role===role))??[]
  return products.length?<Publications items={products} run={run} open={open}/>:
    <p className="muted">暂时没有已发布的材料。</p>
}

/**
 * A panel with its own way back. Beside the conversation it is the detail of
 * a study (a sheet over it on a narrow window); as a page it is one of the
 * terminal's views, with the whole width to itself.
 */
export function DetailRail({host,statusOf,detail,close,narrow,ask,say,quote,book,signIn,page=false,inert}:{host:TerminalHost;/** What the conversation says of a study. */statusOf?:(runId:string)=>string|undefined;detail:Detail;close:()=>void;narrow:boolean;ask?:(text:string)=>boolean|void;/** Puts words in the conversation's box, for the owner to finish. */say?:(text:string)=>void
  /** For a page: opens a stock's quote beside it. */quote?:OpenQuote;/** There only for an installation that keeps books: leads to their page. */book?:()=>void;/** For a quote: goes to where one signs in. */signIn?:()=>void;page?:boolean;inert?:boolean}){
  const [path,setPath]=useState<Detail[]>([detail])
  const root=useRef<HTMLElement>(null)
  const back=useRef<HTMLButtonElement>(null), exit=useRef<HTMLButtonElement>(null)
  const panel=path[path.length-1]
  const deep=path.length>1
  useEffect(()=>{(back.current??exit.current)?.focus()},[panel])
  useEffect(()=>{
    function keyboard(e:KeyboardEvent){
      // A window over the page has the keys to itself: Escape closes that, not what is under it.
      if(document.querySelector('dialog:modal'))return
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
      const tabs=Array.from(root.current?.querySelectorAll<HTMLElement>('button:not([disabled]),a[href],summary,[tabindex="0"]')??[]).filter(el=>el.getClientRects().length)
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
  const title=panel.kind==='history'?'历史研究':panel.kind==='briefs'?'今日资讯':panel.kind==='market'?'大盘':panel.kind==='watchlist'?'自选股':panel.kind==='boards'?'板块':panel.kind==='screens'?'选股':panel.kind==='book'?'模拟持仓':panel.kind==='trades'?'持仓分析':panel.kind==='quote'?panel.name:panel.evidenceId?'资料':panel.role?roleLabels[panel.role]??panel.role:
    panel.stage?stageNames[panel.stage]:'研究详情'
  const content=<>
    <div className="rail-top">
      {deep?<button type="button" ref={back} className="subtle" onClick={()=>setPath(old=>old.slice(0,-1))}>‹ 返回</button>:
        !page&&<small className="eyebrow">{panel.kind==='quote'?'个股行情':panel.kind!=='run'?'投研对话':panel.evidenceId?'研究用到的资料':panel.stage?'阶段详情 / 0'+(stageIndex(panel.stage)+1):'投研对话'}</small>}
      {!page&&<button type="button" ref={exit} aria-label="关闭详情" onClick={close}>×</button>}
    </div>
    <div className="detail-content" key={title}>
      {/* An item of evidence is headed by its own name, and the digests and the market by their cover. */}
      {!(panel.kind==='run'&&panel.evidenceId)&&panel.kind!=='briefs'&&panel.kind!=='market'&&<h2>{panel.kind==='run'&&panel.role&&<RoleIcon role={panel.role}/>}{title}{panel.kind==='trades'&&<em className="view-mark">实验</em>}</h2>}
      {panel.kind==='history'?<History host={host} select={runId=>select({kind:'run',runId,fromHistory:true})}/>:
        panel.kind==='briefs'?<Briefs/>:
        panel.kind==='market'?<Market ask={ask} quote={quote}/>:
        panel.kind==='watchlist'?<Watchlist ask={ask} quote={quote} open={runId=>select({kind:'run',runId,fromHistory:true})}/>:
        panel.kind==='boards'?<Boards ask={ask} quote={quote}/>:
        panel.kind==='screens'?<Screens say={say} quote={quote} book={book}/>:
        panel.kind==='book'?<Book quote={quote}/>:
        panel.kind==='trades'?<Trades/>:
        panel.kind==='quote'?<StockQuote stock={panel} ask={ask} signIn={signIn}/>:
        <ResearchDetail host={host} status={statusOf?.(panel.runId)} panel={panel} select={select}/>}
    </div>
  </>
  if(page)return <section className="detail-page" ref={root} aria-label={title} data-view={detail.kind} inert={inert}><div className="page-body">{content}</div></section>
  return <>
    <div className="sheet-shade" aria-hidden="true" onClick={close}/>
    <aside className="detail-rail" ref={root} role={narrow?'dialog':undefined} aria-modal={narrow||undefined} aria-label={title}>{content}</aside>
  </>
}
