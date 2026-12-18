import React, {useEffect,useRef,useState} from 'react'
import {Chart} from './Chart'
import {RoleIcon,roleLabels} from './role-icons'
import {historyDisplayState,researchPhaseIsRunning,researchRunIsSettled} from './client-api'
import type {TerminalHost, TerminalRun, TerminalProduct, TerminalRunSummary} from './terminal-model'
import {useResearch} from './useResearch'
import {unreadableStudy,unreadableStudyMessage} from './conversation'
import {activityLines,disclaimer,missingKinds,stanceNames,toolLabel} from './research-activity'

const stages = [
  { id: 'analyst', name: '资料分析' },
  { id: 'research', name: '多空辩论' },
  { id: 'trader', name: '交易方案' },
  { id: 'risk', name: '风控裁决' },
] as const
const stageIndex = (stage: string) => stage === 'complete' ? stages.length : stages.findIndex(s => s.id === stage)
const stageNames = Object.fromEntries(stages.map(s => [s.id, s.name]))
const runningPhrases:Record<string,string>={analyst:'正在分析资料',research:'正在比较多空论点',trader:'正在拟订研究方案',risk:'正在复核风险'}
const nativeTitles:Record<string,string>={analyst:'Analysis',research:'Research',trader:'Proposal',risk:'Risk review'}
const statusNames: Record<string,string> = {
  accepted:'已接收', queued:'已受理 · 等待执行', starting:'提交待核实', completed:'已完成', pending:'待执行', not_started:'未开始', waiting:'等待任务', running:'进行中', unavailable:'状态待核实', in_progress:'进行中', revision_required:'待修订', approved_for_research:'研究复核通过',
  revision_exhausted:'修订次数已用尽', rejected:'研究复核未通过', failed:'运行失败', cancelled:'已取消',
  timed_out:'运行超时', interrupted:'运行中断', reconciliation_needed:'正在确认进度',
}
const statusLabel=(status:string)=>Object.hasOwn(statusNames,status)?statusNames[status]:'状态待确认'
const stateDot=(status:string)=>status==='completed'?'done':status==='running'||status==='in_progress'?'live':'idle'

export type Detail = {kind:'history'} | {
  kind:'run'; runId:string; stage?:string; role?:string; evidenceId?:string; fromHistory?:boolean
}
export type OpenDetail=(next:Detail,trigger:HTMLButtonElement)=>void

function Publication({item,run,open}:{item:TerminalProduct;run:TerminalRun;open:OpenDetail}){
  const title=item.role==='research_manager'?'研究总监 · 阶段综合':item.role==='risk_judge'?'独立风控 · 最终裁决':
    item.role&&Object.hasOwn(roleLabels,item.role)?roleLabels[item.role]:item.title
  return <article className="publication">
    <h3>{title}</h3><p className="report">{item.text}</p>
    {item.revision!==undefined&&<small>修订 {item.revision}</small>}
    {!!item.evidenceIds.length&&<div className="evidence-links">
      {item.evidenceIds.filter(id=>run.evidence?.some(e=>e.id===id)).map(id=>
        <button type="button" key={id} data-evidence-id={id}
          onClick={e=>open({kind:'run',runId:run.runId,stage:item.stage,evidenceId:id},e.currentTarget)}>证据 {id}</button>)}
    </div>}
    {item.stance&&<Stance item={item}/>}
    {!!item.limitations?.length&&<section className="publication-limits"><p className="eyebrow">未确认 / 反证</p>
      <ul>{item.limitations.map((text,i)=><li key={i}>{text}</li>)}</ul></section>}
  </article>
}

function Stance({item}:{item:TerminalProduct}){
  if(!item.stance)return null
  return <section className="stance" data-stance={item.stance}>
    <p><span className="eyebrow">研究结论</span> <strong>{stanceNames[item.stance]}</strong></p>
    {!!item.basis?.length&&<><p className="eyebrow">主要依据</p><ul>{item.basis.map((text,i)=><li key={i}>{text}</li>)}</ul></>}
    {!!item.risks?.length&&<><p className="eyebrow">风险点</p><ul>{item.risks.map((text,i)=><li key={i}>{text}</li>)}</ul></>}
  </section>
}

function Report({run,open}:{run:TerminalRun;open:OpenDetail}){
  const report=run.report
  if(!report||run.stage!=='complete'||run.status!=='completed')return null
  return <section className="finished" data-published-report>
    <p className="eyebrow">已发布 · {statusLabel(report.outcome)}</p><h2>研究报告</h2>
    {report.proposal&&<Stance item={report.proposal}/>}
    <Publication item={report.synthesis} run={run} open={open}/>
    <Publication item={report.risk} run={run} open={open}/>
    <p className="disclaimer" data-disclaimer>{disclaimer}</p>
  </section>
}

function ResearchDate({value}:{value?:string}){
  return value?<small className="research-date">研究截至 <time dateTime={value}>{value}</time></small>:null
}

function MarketPreview({run}:{run:TerminalRun}){
  // Use only the server-accepted chart frozen into this study. A later data
  // sync can make data available to the next study, never change this record.
  if(run.chart)return <Chart value={run.chart}/>
  return run.symbol&&run.asOf?<p className="chart-notice">本轮研究未附日线行情。</p>:null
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
  const lines=activityLines(run,roleName,now)
  if(!lines.length)return null
  const list=<ol className="activity">{lines.map(line=><li key={line.id} data-live={line.live||undefined}>
    {line.at&&<time dateTime={line.at}>{new Date(line.at).toLocaleTimeString()}</time>}
    <span>{line.text}</span>
    {line.excerpt&&<q className="excerpt">{line.excerpt}</q>}
    {!!line.tools?.length&&<ul className="tool-calls">{line.tools.map((call,i)=><li key={i}>
      <details><summary>{call.done?'✓':'…'} 调用 {toolLabel(call.name)}</summary><pre>{call.input||'（无参数）'}</pre></details>
    </li>)}</ul>}
  </li>)}</ol>
  return open?<section className="receipts activity-live" aria-label="研究过程"><p className="eyebrow">研究过程</p>{list}</section>
    :<details className="receipts"><summary>研究过程</summary>{list}</details>
}

export function ResearchCard({host,runId,status,rail,open,fresh}:{
  host:TerminalHost;runId:string;status:string;rail:Detail|null;open:OpenDetail;fresh:boolean
}){
  const {run,error,reload}=useResearch(host,runId,status)
  if(!run)return <p className="muted" role="status">{error?
    <>{error} <button type="button" onClick={reload}>重新读取</button></>:'正在读取研究进度…'}</p>
  if(unreadableStudy(run))return <p className="muted" role="status">{unreadableStudyMessage}</p>
  const roster=run.analysts??[]
  const done=roster.filter(r=>r.status==='completed').length
  const live=roster.filter(r=>stateDot(r.status)==='live').length
  const active=rail?.kind==='run'&&rail.runId===runId?rail.stage:undefined
  const waiting=status==='reconciliation_needed'||run.status==='reconciliation_needed'
  const visibleStatus=waiting?'reconciliation_needed':run.status
  const running=fresh&&!error&&!waiting&&(run.status==='running'||run.status==='in_progress')&&!researchRunIsSettled(status)
  return <>
    <div className="research-title" data-root-session-id={run.rootSessionId}>
      <strong>{run.symbol}</strong><ResearchDate value={run.asOf}/>
      <span className="badge" role="status" data-status={visibleStatus}>
        {running?(runningPhrases[run.stage]??'正在研究'):statusLabel(waiting?visibleStatus:run.outcome??visibleStatus)}
      </span>
    </div>
    {error&&<p role="status" className="muted">{error}</p>}
    <MarketPreview run={run}/>
    <nav className="phases" aria-label="研究阶段">
      {stages.map((stage,i)=>{
        const native=run.nativePhase?.stage===stage.id?run.nativePhase:run.tasks?.find(t=>t.title===nativeTitles[stage.id])
        const current=run.stage===stage.id
        const taskStatus=waiting&&stateDot(native?.status??'pending')==='live'?'reconciliation_needed':native?.status
        const spinning=researchPhaseIsRunning(run.status,taskStatus,current,running)
        return <button type="button" key={stage.id} data-stage={stage.id} data-native-current={current&&!!native}
          data-native-running={spinning} aria-pressed={active===stage.id}
          onClick={e=>open({kind:'run',runId,stage:stage.id},e.currentTarget)}>
          <span className="index">0{i+1}</span><strong>{stage.name}</strong>
          <span className="phase-status"><i aria-hidden="true" className={stateDot(taskStatus??'pending')}/>
            {stage.id==='analyst'&&roster.length?'已完成 '+done+'/'+roster.length+' 席':taskStatus?statusLabel(taskStatus):'待确认'}</span>
          <span className="phase-meta">{stage.id==='analyst'&&spinning&&live?live+' 席进行中':''}</span>
          <span aria-hidden="true">↗</span>
        </button>
      })}
    </nav>
    <Progress run={run} open={!waiting&&!researchRunIsSettled(status)&&['queued','running','in_progress'].includes(run.status)}/>
    {!!missingKinds(run).length&&<p className="muted" data-evidence-gaps>本次研究缺少：{missingKinds(run).join('、')}。分析师已被告知，结论里会说明。</p>}
    <Report run={run} open={open}/>
    {run.status==='completed'&&!run.report&&<p className="muted">研究已结束，暂时没有可核实的报告。</p>}
  </>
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
    {failed?<p role="status">暂时读不到历史，请稍后重试。</p>:!items?<p role="status">正在读取历史…</p>:
      !items.length?<p className="muted">这里还没有研究记录。</p>:
      items.map(item=><button type="button" className="history-row" key={item.runId} data-run-id={item.runId}
        onClick={()=>select(item.runId)}><strong>{item.symbol??'研究'}</strong>
        <span>{unreadableStudy(item)?'记录暂时读不到':'上次记录 · '+statusLabel(historyDisplayState(item,null,false).status)}</span>
        <ResearchDate value={item.asOf}/></button>)}
  </>
}

function ResearchDetail({host,panel,select}:{host:TerminalHost;panel:Extract<Detail,{kind:'run'}>;select:(next:Detail)=>void}){
  const {runId,stage,role,evidenceId}=panel
  const {run,error,reload}=useResearch(host,runId)
  if(error)return <p role="status">{error} <button type="button" onClick={reload}>重新读取</button></p>
  if(!run)return <p role="status">正在读取…</p>
  if(unreadableStudy(run))return <p className="muted" role="status">{unreadableStudyMessage}</p>
  if(evidenceId)return <p className="report">{run.evidence?.find(item=>item.id===evidenceId)?.summary??'暂时无法读取此证据。'}</p>
  const open:OpenDetail=next=>{if(next.kind==='run')select({...panel,evidenceId:next.evidenceId})}
  if(!stage)return <>
    <div className="research-title"><p className="badge">{statusLabel(run.outcome??run.status)}</p><ResearchDate value={run.asOf}/></div>
    {run.researchQuestion&&<p className="report">{run.researchQuestion}</p>}
    <nav className="archived-phases" aria-label="研究阶段">{stages.map(s=>
      <button type="button" key={s.id} onClick={()=>select({...panel,stage:s.id})}>{s.name}</button>)}</nav>
    {!!missingKinds(run).length&&<p className="muted" data-evidence-gaps>本次研究缺少：{missingKinds(run).join('、')}。分析师已被告知，结论里会说明。</p>}
    <Report run={run} open={open}/>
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

export function DetailRail({host,detail,close,narrow}:{host:TerminalHost;detail:Detail;close:()=>void;narrow:boolean}){
  const [path,setPath]=useState<Detail[]>([detail])
  const root=useRef<HTMLElement>(null)
  const back=useRef<HTMLButtonElement>(null), exit=useRef<HTMLButtonElement>(null)
  const panel=path[path.length-1]
  useEffect(()=>{(back.current??exit.current)?.focus()},[panel])
  useEffect(()=>{
    function keyboard(e:KeyboardEvent){
      if(e.key==='Escape'&&(narrow||root.current?.contains(document.activeElement))){e.preventDefault();close();return}
      if(e.key!=='Tab'||!narrow)return
      const tabs=Array.from(root.current?.querySelectorAll<HTMLElement>('button:not([disabled]),a[href],summary')??[]).filter(el=>el.getClientRects().length)
      const first=tabs[0],last=tabs.at(-1)
      if(!first||!last)return
      const contains=root.current?.contains(document.activeElement)
      if(!contains||(e.shiftKey&&document.activeElement===first)||(!e.shiftKey&&document.activeElement===last)){
        e.preventDefault();(e.shiftKey?last:first).focus()
      }
    }
    document.addEventListener('keydown',keyboard)
    return ()=>document.removeEventListener('keydown',keyboard)
  },[narrow,close])
  const select=(next:Detail)=>setPath(old=>[...old,next])
  const title=panel.kind==='history'?'运行历史':panel.evidenceId?'证据 '+panel.evidenceId:panel.role?roleLabels[panel.role]??panel.role:
    panel.stage?stageNames[panel.stage]:'研究详情'
  return <>
    <div className="sheet-shade" aria-hidden="true" onClick={close}/>
    <aside className="detail-rail" ref={root} role={narrow?'dialog':undefined} aria-modal={narrow||undefined} aria-label={title}>
      <div className="rail-top">
        {path.length>1?<button type="button" ref={back} className="subtle" onClick={()=>setPath(old=>old.slice(0,-1))}>‹ 返回</button>:
          <small className="eyebrow">{panel.kind==='run'&&panel.stage?'阶段详情 / 0'+(stageIndex(panel.stage)+1):'投研对话'}</small>}
        <button type="button" ref={exit} aria-label="关闭详情" onClick={close}>×</button>
      </div>
      <div className="detail-content" key={title}>
        <h2>{panel.kind==='run'&&panel.role&&!panel.evidenceId&&<RoleIcon role={panel.role}/>}{title}</h2>
        {panel.kind==='history'?<History host={host} select={runId=>select({kind:'run',runId,fromHistory:true})}/>:
          <ResearchDetail host={host} panel={panel} select={select}/>}
      </div>
    </aside>
  </>
}
