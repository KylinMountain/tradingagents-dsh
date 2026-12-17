import React, {useEffect,useRef,useState} from 'react'
import {Chart} from './Chart'
import {RoleIcon,roleLabels} from './role-icons'
import {createDataClient} from './data-api'
import {historyDisplayState,researchPhaseIsRunning,researchRunIsSettled} from './client-api'
import type {TerminalHost, TerminalRun, TerminalProduct, TerminalChart, TerminalRunSummary} from './terminal-model'
import {useResearch} from './useResearch'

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
const eventNames:Record<string,string>={reserved:'已登记',native_root_ready:'研究会话就绪',stage_claimed:'阶段已开始',role_claimed:'开始分析',role_published:'已提交分析',accepted:'已接收',queued:'已入队',started:'已开始',running:'进行中',completed:'已完成',failed:'失败',claimed:'已认领',delivered:'已交付',stage_started:'阶段已开始',stage_completed:'阶段已完成',run_started:'研究已开始',run_completed:'研究已完成',run_failed:'研究失败',task_completed:'任务已完成',task_claimed:'任务已认领',task_delivered:'任务已交付'}

export type Detail = {kind:'history'} | {
  kind:'run'; runId:string; stage?:string; role?:string; evidenceId?:string; fromHistory?:boolean
}
export type OpenDetail=(next:Detail,trigger:HTMLButtonElement)=>void
type OpenData=(trigger:HTMLButtonElement)=>void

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
    {!!item.limitations?.length&&<section className="publication-limits"><p className="eyebrow">未确认 / 反证</p>
      <ul>{item.limitations.map((text,i)=><li key={i}>{text}</li>)}</ul></section>}
  </article>
}

function Report({run,open}:{run:TerminalRun;open:OpenDetail}){
  const report=run.report
  if(!report||run.stage!=='complete'||run.status!=='completed')return null
  return <section className="finished" data-published-report>
    <p className="eyebrow">已发布 · {statusLabel(report.outcome)}</p><h2>研究报告</h2>
    <Publication item={report.synthesis} run={run} open={open}/>
    <Publication item={report.risk} run={run} open={open}/>
  </section>
}

// Directory charts are a display-only supplement. Never replace the evidence sealed into the run.
function MarketPreview({run,openData,epoch}:{run:TerminalRun;openData:OpenData;epoch:number}){
  const {symbol,asOf,chart}=run
  const provided=chart&&chart.symbol===symbol&&chart.asOf===asOf?chart:null
  const [state,setState]=useState<{chart?:TerminalChart;unconfigured?:boolean}>({})
  useEffect(()=>{
    if(!symbol||!asOf||provided)return
    setState({})
    const abort=new AbortController(), api=createDataClient()
    const signal=abort.signal
    void (async()=>{
      const series=await api.chart(symbol,asOf,signal)
      if(signal.aborted)return
      if(series){setState({chart:series});return}
      const view=await api.read(signal)
      if(!signal.aborted)setState({unconfigured:!view.dataDirectory.configured})
    })().catch(()=>{if(!signal.aborted)setState({})})
    return ()=>abort.abort()
  },[symbol,asOf,!!provided,epoch])
  const display=provided??state.chart
  if(display&&display.symbol===symbol&&display.asOf===asOf)return <Chart value={display}/>
  if(!symbol||!asOf)return null
  return <p className="chart-notice">暂无这一天的 K 线，研究资料仍可查阅。{state.unconfigured&&
    <button type="button" onClick={e=>openData(e.currentTarget)}>接入行情</button>}</p>
}

export function ResearchCard({host,runId,status,rail,open,openData,dataEpoch,fresh}:{
  host:TerminalHost;runId:string;status:string;rail:Detail|null;open:OpenDetail;openData:OpenData;dataEpoch:number;fresh:boolean
}){
  const {run,error,reload}=useResearch(host,runId,status)
  if(!run)return <p className="muted" role="status">{error?
    <>{error} <button type="button" onClick={reload}>重新读取</button></>:'正在读取研究进度…'}</p>
  const roster=run.analysts??[]
  const done=roster.filter(r=>r.status==='completed').length
  const live=roster.filter(r=>stateDot(r.status)==='live').length
  const events=run.timeline?.filter(e=>Object.hasOwn(eventNames,e.kind))??[]
  const active=rail?.kind==='run'&&rail.runId===runId?rail.stage:undefined
  const running=fresh&&!error&&(run.status==='running'||run.status==='in_progress')&&status!=='reconciliation_needed'&&!researchRunIsSettled(status)
  return <>
    <div className="research-title" data-root-session-id={run.rootSessionId}>
      <strong>{run.symbol} {run.asOf&&<small>· 截至 {run.asOf}</small>}</strong>
      <span className="badge" role="status" data-status={run.status}>
        {running?(runningPhrases[run.stage]??'正在研究'):statusLabel(run.outcome??run.status)}
      </span>
    </div>
    {error&&<p role="status" className="muted">{error}</p>}
    <MarketPreview run={run} epoch={dataEpoch} openData={openData}/>
    <nav className="phases" aria-label="研究阶段">
      {stages.map((stage,i)=>{
        const native=run.nativePhase?.stage===stage.id?run.nativePhase:run.tasks?.find(t=>t.title===nativeTitles[stage.id])
        const current=run.stage===stage.id
        const spinning=researchPhaseIsRunning(run.status,native?.status,current,running)
        return <button type="button" key={stage.id} data-stage={stage.id} data-native-current={current&&!!native}
          data-native-running={spinning} aria-pressed={active===stage.id}
          onClick={e=>open({kind:'run',runId,stage:stage.id},e.currentTarget)}>
          <span className="index">0{i+1}</span><strong>{stage.name}</strong>
          <span className="phase-status"><i aria-hidden="true" className={stateDot(native?.status??'pending')}/>
            {stage.id==='analyst'&&roster.length?'已完成 '+done+'/'+roster.length+' 席':native?statusLabel(native.status):'待确认'}</span>
          <span className="phase-meta">{stage.id==='analyst'&&spinning&&live?live+' 席进行中':''}</span>
          <span aria-hidden="true">↗</span>
        </button>
      })}
    </nav>
    {!!events.length&&<details className="receipts"><summary>研究记录</summary><ol>{events.map(e=>
      <li key={e.id}><time dateTime={e.at}>{new Date(e.at).toLocaleString()}</time> · {eventNames[e.kind]}
        {e.role&&Object.hasOwn(roleLabels,e.role)?' · '+roleLabels[e.role]:''}</li>)}</ol></details>}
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
        <span>上次记录 · {statusLabel(historyDisplayState(item,null,false).status)}</span>
        <small>{item.asOf}</small></button>)}
  </>
}

function ResearchDetail({host,panel,select}:{host:TerminalHost;panel:Extract<Detail,{kind:'run'}>;select:(next:Detail)=>void}){
  const {runId,stage,role,evidenceId}=panel
  const {run,error,reload}=useResearch(host,runId)
  if(error)return <p role="status">{error} <button type="button" onClick={reload}>重新读取</button></p>
  if(!run)return <p role="status">正在读取…</p>
  if(evidenceId)return <p className="report">{run.evidence?.find(item=>item.id===evidenceId)?.summary??'暂时无法读取此证据。'}</p>
  const open:OpenDetail=next=>{if(next.kind==='run')select({...panel,evidenceId:next.evidenceId})}
  if(!stage)return <>
    <p className="badge">{statusLabel(run.outcome??run.status)}</p>
    {run.researchQuestion&&<p className="report">{run.researchQuestion}</p>}
    <nav className="archived-phases" aria-label="研究阶段">{stages.map(s=>
      <button type="button" key={s.id} onClick={()=>select({...panel,stage:s.id})}>{s.name}</button>)}</nav>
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
