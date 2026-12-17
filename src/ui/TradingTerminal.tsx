import {Chart} from './Chart'
import React, { useEffect, useRef, useState, useId } from 'react'
import { DataManager } from './DataManager'
import { terminalCss } from './terminal-css'
import { RoleIcon, roleLabels } from './role-icons'
import { historyDisplayState, isResearchSendKey, researchRunIsSettled } from './client-api'

const stages = [
  { id: 'analyst', name: '资料分析' },
  { id: 'research', name: '多空辩论' },
  { id: 'trader', name: 'Trader 方案' },
  { id: 'risk', name: '风控裁决' },
] as const
const stageIndex = (stage: string) => stage === 'complete' ? stages.length : stages.findIndex(s => s.id === stage)
const stageNames = Object.fromEntries(stages.map(s => [s.id, s.name]))
const nativeTitles:Record<string,string>={analyst:'Analysis',research:'Research',trader:'Proposal',risk:'Risk review'}
const statusNames: Record<string,string> = {
  accepted:'已接收', queued:'已受理 · 等待执行', starting:'提交待核实', completed:'已完成', pending:'待执行', not_started:'未开始', waiting:'等待任务', running:'进行中', unavailable:'状态待核实', in_progress:'进行中', revision_required:'待修订', approved_for_research:'研究复核通过',
  revision_exhausted:'修订次数已用尽', rejected:'研究复核未通过', failed:'运行失败', cancelled:'已取消',
  timed_out:'运行超时', interrupted:'运行中断', reconciliation_needed:'待核对宿主回执',
}
const isActive = (status: string) => ['accepted','queued','starting','waiting','running','unavailable','in_progress','revision_required'].includes(status)
const statusLabel = (status: string) => statusNames[status] ?? '状态待核实'
const errorText = (err: unknown) => err instanceof Error ? err.message : '未收到宿主确认'

export type TerminalReceipt = Readonly<{runId:string; rootSessionId:string; messageId?:string; status?:string}>
export type TerminalRunSummary = Readonly<{runId:string; rootSessionId?:string; symbol?:string; asOf?:string; status:string}>
export type TerminalEvidence = Readonly<{id:string; summary:string}>
export type TerminalProduct = Readonly<{
  stage:'analyst'|'research'|'trader'|'risk'; title:string; text:string; id?:string; taskId?:string;
  evidenceIds:readonly string[]; limitations?:readonly string[]; role?:string; revision?:number;
}>
export type TerminalAnalyst = Readonly<{role:string; status:string; taskId?:string; revision?:number}>
export type TerminalEvent = Readonly<{id:string; kind:string; at:string; taskId?:string; role?:string; stage?:string}>
export type ChartBar = Readonly<{date:string;open:number;high:number;low:number;close:number;volume:number}>
export type TerminalChart = Readonly<{symbol:string;asOf:string;source:string;adjustment:string;bars:readonly ChartBar[]}>
export type TerminalRun = TerminalRunSummary & Readonly<{
  stage:string; outcome?:string; evidenceVersion?:string; pendingRoles?:readonly string[];
  evidence?:readonly TerminalEvidence[]; products?:readonly TerminalProduct[]; tasks?:readonly {id:string; title:string; status:string; revision:number}[];
  chart?:TerminalChart|null; researchQuestion?:string; analysts?:readonly TerminalAnalyst[]; timeline?:readonly TerminalEvent[];
  report?: {kind:'published';outcome:string;synthesis:TerminalProduct;risk:TerminalProduct}|null;
}>
export type TerminalSubject = Readonly<{symbol:string;name:string;asOf?:string}>
export type TerminalHost = {
  resolve(question:string, signal:AbortSignal): Promise<readonly TerminalSubject[]>;
  submit(input: {symbol:string; asOf:string; question:string; requestId:string}): Promise<TerminalReceipt>;
  list(): Promise<readonly TerminalRunSummary[]>;
  recover(requestId:string): Promise<TerminalReceipt|null>;
  read(runId:string): Promise<TerminalRun | null>;
}

const pendingIdKey = 'tradingagents.dsh.terminal.selected-run.v2'
const readSelected = () => { try { return window.sessionStorage.getItem(pendingIdKey) } catch { return null } }
const saveSelected = (runId: string | null) => {
  try { if (runId) window.sessionStorage.setItem(pendingIdKey,runId); else window.sessionStorage.removeItem(pendingIdKey) } catch { /* optional local navigation state */ }
}

type Rail = {kind:'history'}|{kind:'stage';stage:string;role?:string;evidenceId?:string}
const eventNames:Record<string,string>={reserved:'已登记',native_root_ready:'宿主会话就绪',stage_claimed:'阶段已认领',role_claimed:'席位已认领',role_published:'席位结果已发布',accepted:'宿主已接收',queued:'已入队',started:'已开始',running:'进行中',completed:'已完成',failed:'失败',claimed:'已认领',delivered:'已交付',stage_started:'阶段已开始',stage_completed:'阶段已完成',run_started:'运行已开始',run_completed:'运行已完成',run_failed:'运行失败',task_completed:'任务已完成',task_claimed:'任务已认领',task_delivered:'任务已交付'}
function excerpt(text:string){
  const compact=Array.from(text.replace(/\s+/g,' ').trim())
  return compact.length>96?compact.slice(0,95).join('')+'…':compact.join('')
}
const stateDot = (status:string) => status==='completed'?'done':status==='running'||status==='in_progress'?'live':'idle'

export function TradingTerminal({host}: {host?: TerminalHost}) {
  const [question,setQuestion]=useState('')
  const [answer,setAnswer]=useState<{query:string;host:TerminalHost;matches:readonly TerminalSubject[];failed?:boolean}|null>(null)
  const [choice,setChoice]=useState('')
  const [dateOverride,setDateOverride]=useState('')
  const [lookupEpoch,setLookupEpoch]=useState(0)
  const composing=useRef(false)
  const currentAnswer=answer?.query===question&&answer.host===host?answer:null
  const candidates=currentAnswer?.matches??[]
  const subject=candidates.length===1?candidates[0]:candidates.find(item=>item.symbol===choice)
  const asOf=dateOverride||subject?.asOf||''
  function editQuestion(value:string){
    setQuestion(value);setAnswer(null);setChoice('');setDateOverride('');setSubmitError('')
  }
  useEffect(()=>{
    if(!host||!question.trim())return
    const abort=new AbortController()
    const timer=window.setTimeout(()=>{
      void host.resolve(question,abort.signal).then(matches=>{
        if(!abort.signal.aborted)setAnswer({query:question,host,matches})
      }).catch(()=>{
        if(!abort.signal.aborted)setAnswer({query:question,host,matches:[],failed:true})
      })
    },220)
    return ()=>{window.clearTimeout(timer);abort.abort()}
  },[host,question,lookupEpoch])
  const [runs,setRuns]=useState<readonly TerminalRunSummary[]>([])
  const [runId,setRunId]=useState<string|null>(()=>readSelected()??(()=>{try{return window.sessionStorage.getItem(pendingIdKey+'.active')}catch{return null}})())
  const [run,setRun]=useState<TerminalRun|null>(null)
  const [receipt,setReceipt]=useState<TerminalReceipt|null>(null)
  const [pendingRunId,setPendingRunId]=useState<string|null>(()=>{try{return window.sessionStorage.getItem(pendingIdKey+'.active')}catch{return null}})
  const [legacyRunId,setLegacyRunId]=useState(()=>pendingRunId?null:readSelected())
  const composerInput=useRef<HTMLTextAreaElement>(null)
  function rememberPending(value:string|null){
    setPendingRunId(value)
    try{if(value)window.sessionStorage.setItem(pendingIdKey+'.active',value);else window.sessionStorage.removeItem(pendingIdKey+'.active')}catch{/* optional local state */}
  }
  function returnToComposer(){
    setLegacyRunId(null);setRunId(null);setRunError('');setLastSync(null);setRail(null)
    window.requestAnimationFrame(()=>composerInput.current?.focus())
  }
  const [acceptedQuestion,setAcceptedQuestion]=useState<{runId:string;text:string}|null>(null)
  const [showData,setShowData]=useState(false)
  const dataHeader=useRef<HTMLButtonElement|null>(null)
  const dataReturn=useRef<HTMLButtonElement|null>(null)
  const dataOpener=useRef<HTMLButtonElement|null>(null)
  function openData(trigger:HTMLButtonElement){dataOpener.current=trigger;setShowData(true)}
  function closeData(){setShowData(false);window.requestAnimationFrame(()=>{const entry=dataOpener.current;(entry?.isConnected?entry:dataHeader.current)?.focus()})}
  const [rail,setRail]=useState<Rail|null>(null)
  const [listError,setListError]=useState('')
  const [listReady,setListReady]=useState(false)
  const [runError,setRunError]=useState('')
  const [submitError,setSubmitError]=useState('')
  const [busy,setBusy]=useState(false)
  const [uncertain,setUncertain]=useState<string|null>(()=>{try{return window.sessionStorage.getItem(pendingIdKey+'.uncertain')}catch{return null}})
  const [readEpoch,setReadEpoch]=useState(0)
  const [lastSync,setLastSync]=useState<string|null>(null)
  const [narrow,setNarrow]=useState(false)
  const [theme,setTheme]=useState<string|undefined>()
  const lock=useRef(false), shell=useRef<HTMLDivElement>(null), railRef=useRef<HTMLElement>(null)
  const opener=useRef<HTMLButtonElement|null>(null), nestedOpener=useRef<HTMLButtonElement|null>(null)
  const closeButton=useRef<HTMLButtonElement>(null), backButton=useRef<HTMLButtonElement>(null), titleId=useId()
  const selectedRun=run?.runId===runId ? run : null
  const selectedSummary=runs.find(item=>item.runId===runId)
  const selectedReceipt=receipt?.runId===runId?receipt:null
  const currentStatus=selectedRun?.status??selectedReceipt?.status??selectedSummary?.status
  const legacyKnownActive=!!legacyRunId&&[selectedRun?.status,selectedSummary?.status].some(status=>!!status&&status!=='unavailable'&&(isActive(status)||status==='reconciliation_needed'))
  const legacyChecking=!!legacyRunId&&!researchRunIsSettled(selectedRun?.status)&&
    (!listReady||(!selectedRun&&!runError&&!researchRunIsSettled(selectedSummary?.status)))
  const waiting=legacyKnownActive||legacyChecking||
    (!!pendingRunId&&!(selectedRun?.runId===pendingRunId&&researchRunIsSettled(selectedRun.status)))
  useEffect(()=>{if(showData)dataReturn.current?.focus()},[showData])
  useEffect(()=>{
    if(!legacyRunId||runId!==legacyRunId)return
    if(researchRunIsSettled(selectedRun?.status))setLegacyRunId(null)
    else if(legacyKnownActive){rememberPending(legacyRunId);setLegacyRunId(null)}
  },[legacyRunId,runId,legacyKnownActive,selectedRun])
  useEffect(()=>{
    if(pendingRunId&&selectedRun?.runId===pendingRunId&&researchRunIsSettled(selectedRun.status))rememberPending(null)
  },[pendingRunId,selectedRun])
  const verifiedRunId=selectedRun?.runId??selectedSummary?.runId??selectedReceipt?.runId
  const chartSymbol=selectedRun?.symbol??selectedSummary?.symbol, chartDate=selectedRun?.asOf??selectedSummary?.asOf
  const chart=selectedRun?.chart

  useEffect(()=>{
    const node=shell.current
    if(!node)return
    const measure=()=>setNarrow(node.clientWidth<850)
    const resize=new ResizeObserver(measure);resize.observe(node);measure()
    const readTheme=()=>{
      if(document.documentElement.hasAttribute('data-ds-theme-source')){setTheme(document.body.hasAttribute('data-ds-dark-theme')?'dark':'light');return}
      const parent=node.parentElement
      const value=parent?getComputedStyle(parent).colorScheme:'normal'
      setTheme(value==='light'||value==='dark'?value:undefined)
    }
    const mo=new MutationObserver(readTheme)
    for(let el=node.parentElement;el;el=el.parentElement)mo.observe(el,{attributes:true,attributeFilter:['class','style','data-ds-theme-source','data-ds-dark-theme']})
    readTheme()
    return ()=>{resize.disconnect();mo.disconnect()}
  },[])
  useEffect(()=>{
    if(!host)return
    let active=true
    let timer:number|undefined
    async function update(){
      try{const value=await host!.list();if(active){setRuns(value);setListReady(true);setListError('')}}
      catch(err){if(active)setListError(errorText(err))}
      if(active)timer=window.setTimeout(update,5000)
    }
    void update()
    return ()=>{active=false;window.clearTimeout(timer)}
  },[host,readEpoch])
  useEffect(()=>{saveSelected(runId);setRun(null);setRunError('');setLastSync(null)},[runId])
  useEffect(()=>{
    if(!host||!runId)return
    const requested=runId
    let active=true
    let timer:number|undefined
    async function update(){
      try{
        const value=await host!.read(requested)
        if(!active)return
        if(!value){setRunError('暂未读到这次运行。');timer=window.setTimeout(update,5000);return}
        if(value.runId!==requested)throw Error('宿主返回了其他运行的结果，未显示。')
        setRun(value);setLastSync(new Date().toLocaleTimeString());setRunError('')
        if(isActive(value.status))timer=window.setTimeout(update,2000)
      }catch(err){if(active){setRunError(errorText(err));timer=window.setTimeout(update,5000)}}
    }
    void update()
    return ()=>{active=false;window.clearTimeout(timer)}
  },[host,runId,readEpoch])

  useEffect(()=>{
    if(rail?.kind==='stage'&&(rail.role||rail.evidenceId))backButton.current?.focus()
    else if(rail)closeButton.current?.focus()
  },[rail])
  function closeRail(){setRail(null);window.requestAnimationFrame(()=>opener.current?.focus())}
  function openRail(next:Rail,trigger:HTMLButtonElement){opener.current=trigger;nestedOpener.current=null;setRail(next)}
  function backRail(){
    if(rail?.kind!=='stage')return
    const trigger=nestedOpener.current
    setRail(rail.evidenceId?{kind:'stage',stage:rail.stage,role:rail.role}:{kind:'stage',stage:rail.stage})
    window.requestAnimationFrame(()=>{if(trigger?.isConnected)trigger.focus()})
  }
  useEffect(()=>{
    if(!rail||showData)return
    function keyboard(e:KeyboardEvent){
      if(e.key==='Escape'&&(narrow||railRef.current?.contains(document.activeElement))){e.preventDefault();setRail(null);window.requestAnimationFrame(()=>opener.current?.focus())}
      if(e.key!=='Tab'||!narrow)return
      const tabs=Array.from(railRef.current?.querySelectorAll<HTMLElement>('button:not([disabled]),a[href],summary')??[]).filter(el=>el.getClientRects().length)
      const first=tabs[0],last=tabs.at(-1)
      if(!first||!last)return
      const contains=railRef.current?.contains(document.activeElement)
      if(!contains||(e.shiftKey&&document.activeElement===first)){e.preventDefault();(e.shiftKey?last:first).focus()}
      else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus()}
    }
    document.addEventListener('keydown',keyboard)
    return ()=>document.removeEventListener('keydown',keyboard)
  },[rail,narrow,showData])

  function clearUncertain(){
    setUncertain(null)
    try{window.sessionStorage.removeItem(pendingIdKey+'.uncertain')}catch{/* optional local state */}
  }
  function activate(value:TerminalReceipt){clearUncertain();setSubmitError('');setReceipt(value);rememberPending(researchRunIsSettled(value.status)?null:value.runId);setRunId(value.runId);setReadEpoch(x=>x+1);setRail(null)}
  async function recover(){
    if(!host||!uncertain||lock.current)return
    lock.current=true;setBusy(true)
    try{
      const value=await host.recover(uncertain)
      if(!value){setSubmitError('宿主还未返回这次提交的记录。没有重提。');return}
      activate(value);setQuestion('')
    }catch(err){setSubmitError(errorText(err))}
    finally{lock.current=false;setBusy(false)}
  }
  async function submit(event:React.FormEvent){
    event.preventDefault()
    if(!host||lock.current||waiting||uncertain||!subject||!asOf||!question.trim())return
    lock.current=true;setBusy(true);setSubmitError('')
    const requestId=crypto.randomUUID(), text=question
    try{window.sessionStorage.setItem(pendingIdKey+'.uncertain',requestId)}catch{/* optional local state */}
    try{
      const value=await host.submit({symbol:subject.symbol,asOf,question:text,requestId})
      if(!value.runId?.trim())throw Error('未收到有效运行编号')
      activate(value);setAcceptedQuestion({runId:value.runId,text});editQuestion('')
    }catch(err){
      const retrySafe=!!(err&&typeof err==='object'&&'retrySafe' in err&&err.retrySafe===true)
      setSubmitError(errorText(err));if(retrySafe)clearUncertain();else setUncertain(requestId)
    }finally{lock.current=false;setBusy(false)}
  }

  const roster=selectedRun?.analysts??[]
  const done=roster.filter(r=>r.status==='completed').length, live=roster.filter(r=>stateDot(r.status)==='live').length, pending=roster.filter(r=>['waiting','pending','queued','not_started'].includes(r.status)).length
  const report=selectedRun?.report
  const activeStage=rail?.kind==='stage'?rail.stage:null
  const phase=selectedRun?.stage??'unknown'
  const activeRole=rail?.kind==='stage'&&rail.role?roster.find(r=>r.role===rail.role):null
  const detail=rail?.kind==='stage'&&rail.evidenceId?selectedRun?.evidence?.find(v=>v.id===rail.evidenceId):null
  const publications=selectedRun?.products?.filter(p=>p.stage===activeStage&&(!activeRole||p.role===activeRole.role))??[]
  const message=selectedRun?.researchQuestion??(acceptedQuestion?.runId===runId?acceptedQuestion?.text:undefined)
  function evidenceLinks(ids:readonly string[],stage:string){
    return <div className="evidence-links">{ids.filter(id=>selectedRun?.evidence?.some(e=>e.id===id)).map(id=><button key={id} data-evidence-id={id} onClick={event=>{
      if(rail?.kind==='stage'&&railRef.current?.contains(event.currentTarget)){nestedOpener.current=event.currentTarget;setRail({...rail,evidenceId:id})}
      else openRail({kind:'stage',stage,evidenceId:id},event.currentTarget)
    }}>证据 {id}</button>)}</div>
  }
  function publication(value:TerminalProduct){return <article className="publication" key={value.id??[value.role,value.revision,value.title].join('/')}>
    <h3>{value.stage==='research'&&value.role==='research_manager'?'研究总监 · 阶段综合':value.role==='risk_judge'?'独立风控 · 最终裁决':value.role?roleLabels[value.role]??value.title:value.title}</h3><p className="report">{value.text}</p>
    {value.revision!==undefined&&<small>修订 {value.revision}</small>}
    {value.evidenceIds.length>0&&<div className="publication-evidence"><p className="eyebrow">证据</p>{evidenceLinks(value.evidenceIds,value.stage)}</div>}
    {!!value.limitations?.length&&<section className="publication-limits"><p className="eyebrow">未确认 / 反证</p><ul>{value.limitations.map((item,index)=><li key={index}>{item}</li>)}</ul></section>}
  </article>}
  return <div className="ta-terminal" ref={shell} data-theme={theme} data-narrow={narrow} onKeyDown={event=>{
    if(!showData||event.key!=='Escape'||event.defaultPrevented||event.nativeEvent.isComposing)return
    const target=event.target
    if(!(target instanceof HTMLElement)||!event.currentTarget.contains(target)||
      target.closest('dialog,[role="dialog"],[role="alertdialog"],[popover],select,input,textarea,[contenteditable="true"]'))return
    event.preventDefault();event.stopPropagation();closeData()
  }}>
    <style>{terminalCss}</style>
    <header className="command-bar" inert={!showData&&narrow&&!!rail}><b className="mark" aria-hidden="true">↗</b><strong>TradingAgents</strong><span className="muted">{showData?'数据管理':'投研对话'}</span>
      {showData?<button ref={dataReturn} className="history-toggle" onClick={closeData}>‹ 返回投研</button>:<><button ref={dataHeader} className="history-toggle" onClick={e=>openData(e.currentTarget)}>数据管理</button><button aria-expanded={rail?.kind==='history'} onClick={e=>rail?.kind==='history'?closeRail():openRail({kind:'history'},e.currentTarget)}>运行历史</button></>}
    </header>
    {showData&&<DataManager/>}
    <div className="workspace" data-rail={!!rail} hidden={showData}>
      <main className="chat" inert={narrow&&!!rail}>
        <div className="timeline">
          <div className="conversation">
            {message&&<div className="question-bubble"><small>你{chartSymbol?' · '+chartSymbol:''}</small><p className="report">{message}</p></div>}
            <section className="overview" data-run-id={verifiedRunId} data-root-session-id={selectedRun?.rootSessionId??selectedReceipt?.rootSessionId??selectedSummary?.rootSessionId}>
              <div className="assistant"><b className="mark" aria-hidden="true">↗</b><div className="assistant-body">
                <div className="byline"><strong>TradingAgents</strong>{verifiedRunId&&<span className="muted">运行 {verifiedRunId}</span>}</div>
                {!runId?<h1>开始一轮投研</h1>:<p className="status-copy" role="status" data-status={runError?undefined:currentStatus}>{runError?(selectedRun?'上次确认：'+statusLabel(selectedRun.outcome??selectedRun.status):'运行详情暂不可用'):currentStatus?(!selectedRun&&!selectedReceipt?'上次回执：':'')+statusLabel(selectedRun?.outcome??currentStatus):'正在向宿主读取运行记录'}</p>}
                {!runId&&<p className="muted">想研究哪只股票？直接输入股票名称或代码，再加上你想弄清的问题。</p>}
                {runError&&<p className="muted" role="status">回读中断：{runError}{lastSync?' · 上次成功 '+lastSync:''}。不会重新提交。<button onClick={()=>setReadEpoch(x=>x+1)}>重试读取</button></p>}
                {legacyChecking&&listError&&<p className="muted" role="status">尚无法确认上次运行状态。 <button onClick={()=>setReadEpoch(x=>x+1)}>重试读取历史</button></p>}
                {runId&&<button type="button" className="subtle" disabled={legacyChecking&&!legacyKnownActive} onClick={returnToComposer}>返回新研究</button>}
                {runId&&(chart&&chart.symbol===chartSymbol&&chart.asOf===chartDate?<Chart value={chart}/>:<p className="chart-notice">行情预览 · 未获得可展示的授权行情。 <button onClick={e=>openData(e.currentTarget)}>管理数据</button></p>)}
                <nav className="phases" aria-label="研究阶段">
                  {stages.map((stage,i)=>{
                    const native=selectedRun?.tasks?.find(task=>task.title===nativeTitles[stage.id])
                    const status=native?.status
                    return <button key={stage.id} data-stage={stage.id} data-native-current={phase===stage.id&&!!status} aria-pressed={activeStage===stage.id} disabled={!selectedRun} onClick={e=>activeStage===stage.id?closeRail():openRail({kind:'stage',stage:stage.id},e.currentTarget)}>
                      <span className="index">0{i+1}</span><strong>{stage.name}</strong>
                      <span className="phase-status"><i aria-hidden="true" className={stateDot(status??'pending')}/>{stage.id==='analyst'&&roster.length?`已完成 ${done}/${roster.length} 席`:status?statusLabel(status):'待宿主确认'}</span>
                      <span className="phase-meta">{stage.id==='analyst'&&roster.length?[live?`${live} 席进行中`:'',pending?`${pending} 席等待`:''].filter(Boolean).join(' · '):null}</span><span aria-hidden="true">↗</span>
                    </button>
                  })}
                </nav>
                {!!selectedRun?.timeline?.length&&<details className="receipts"><summary>宿主时间线</summary><ol>{selectedRun.timeline.map(e=><li key={e.id}><time dateTime={e.at}>{new Date(e.at).toLocaleString()}</time> · {eventNames[e.kind]??e.kind}{e.role?' · '+(roleLabels[e.role]??e.role):''}</li>)}</ol></details>}
                {report&&selectedRun?.stage==='complete'&&selectedRun.status==='completed'&&<section className="finished" data-published-report><p className="eyebrow">已发布 · {statusLabel(report.outcome)}</p><h2>研究报告</h2>{publication(report.synthesis)}{publication(report.risk)}</section>}
              </div></div>
            </section>
          </div>
        </div>
        <div className="composer"><div className="composer-inner">
          {(uncertain||submitError)&&<div role="alert" className="feedback"><strong><svg viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round"><circle cx="8" cy="8" r="6.5"/><path d="M8 4.7v3.5m0 2.8h.01"/></svg>{uncertain?'提交结果尚未确认':'未能提交研究'}</strong><p>{submitError}{uncertain?' 不会自动重提。':''}</p>{submitError&&<button type="button" onClick={e=>openData(e.currentTarget)}>检查数据来源</button>}{uncertain&&<button onClick={()=>void recover()} disabled={busy||!host}>回查这次提交</button>}</div>}
          <form onSubmit={submit}>
            {question.trim()&&<div className="fields" aria-label="标的识别">
              <span className="muted" role="status">{!host?'宿主投研服务未连接':!currentAnswer?'正在识别标的，尚未提交。识别后再按 Enter。':currentAnswer.failed?'暂时无法识别标的。':subject?`${subject.name} · ${subject.symbol}`:candidates.length?'找到多个标的，请确认。':'未找到标的，请试试完整股票名称或在问题里写明代码。'}</span>
              {currentAnswer?.failed&&<button type="button" onClick={()=>{setAnswer(null);setLookupEpoch(n=>n+1)}}>重新识别</button>}
              {candidates.length>1&&<label>确认标的<select value={choice} onChange={e=>{setChoice(e.target.value);setDateOverride('')}}><option value="">请选择</option>{candidates.map(item=><option key={item.symbol} value={item.symbol}>{item.name} · {item.symbol}</option>)}</select></label>}
              {subject&&!subject.asOf&&<span className="muted">未找到这只股票已授权的研究数据。若已有快照，请选择其截至日期。 <button type="button" onClick={e=>openData(e.currentTarget)}>去数据管理</button></span>}
              {subject&&<label>数据截至<input value={asOf} onChange={e=>setDateOverride(e.target.value)} type="date" required/></label>}
            </div>}
            <div className="send-line"><label className="question-input"><span className="sr-only">研究问题</span><textarea ref={composerInput} placeholder={waiting?'等待本轮研究回执…':'例如：分析茅台'} value={question} disabled={busy} onChange={e=>editQuestion(e.target.value)} onCompositionStart={()=>{composing.current=true}} onCompositionEnd={()=>{composing.current=false}} onKeyDown={event=>{
              if(!isResearchSendKey(event.key,event.shiftKey,composing.current||event.nativeEvent.isComposing,event.nativeEvent.keyCode))return
              event.preventDefault()
              if(!event.repeat&&host&&subject&&asOf&&!busy&&!waiting&&!uncertain)event.currentTarget.form?.requestSubmit()
            }} required maxLength={500}/></label><button type="submit" aria-label="发起研究" title="发起研究" disabled={!host||busy||waiting||!!uncertain||!subject||!asOf||!question.trim()}>↑</button></div>
            {waiting&&pendingRunId!==runId&&<p className="muted" role="status">上一轮提交尚未确认结束。 <button type="button" onClick={()=>setRunId(pendingRunId)}>查看该运行</button></p>}
            <p className="muted">{busy?'正在向宿主提交…':host?'Enter 发送 · Shift+Enter 换行 · 只做研究，不执行交易':'宿主投研服务未连接'}</p>
          </form>
          <p className="footer">TradingAgents · 证据可追溯</p>
        </div></div>
      </main>
      {rail&&<><div className="sheet-shade" aria-hidden="true" onClick={closeRail}/><aside className="detail-rail" ref={railRef} role={narrow?'dialog':undefined} aria-modal={narrow||undefined} aria-labelledby={titleId}>
        <div className="rail-top"><small className="eyebrow">{rail.kind==='history'?'投研工作台':`阶段详情 / 0${stageIndex(rail.stage)+1}`}</small><button ref={closeButton} aria-label="关闭详情" onClick={closeRail}>×</button></div>
        {rail.kind==='history'?<>
          <h2 id={titleId}>运行历史</h2><button className="subtle" onClick={()=>setReadEpoch(x=>x+1)} disabled={!host}>刷新历史</button>
          {listError&&<p className="muted" role="status">运行历史暂不可用：{listError}</p>}
          {runs.map(item=>{
            const state=historyDisplayState(item,selectedRun,!runError)
            return <button className="history-row" key={item.runId} data-run-id={item.runId} aria-pressed={item.runId===runId} disabled={legacyChecking&&!legacyKnownActive} onClick={()=>{if(item.runId!==legacyRunId)setLegacyRunId(null);setRunId(item.runId);closeRail()}}><strong>{item.symbol??item.runId}</strong><span>{state.isReceipt?'上次回执：':''}{statusLabel(state.status)}</span><small>{item.asOf} · {item.runId}</small></button>
          })}
          {!runs.length&&!listError&&<p className="muted">尚未收到宿主的运行记录。</p>}
        </>:<div className="detail-content" key={rail.evidenceId??rail.role??rail.stage}>
          {(rail.role||rail.evidenceId)&&<button ref={backButton} className="subtle" onClick={backRail}>‹ {rail.evidenceId?'返回详情':'返回席位'}</button>}
          {detail?<><h2 id={titleId}>证据 {detail.id}</h2><p className="report">{detail.summary}</p></>:activeRole?<>
            <h2 id={titleId}><RoleIcon role={activeRole.role}/>{roleLabels[activeRole.role]??activeRole.role}</h2>
            <p className="badge">{statusLabel(activeRole.status)}</p>
            {publications.length?publications.map(publication):<p className="muted">这席尚无可展示的已发布材料。</p>}
          </>:<>
            <h2 id={titleId}>{stageNames[rail.stage]}</h2>
            {rail.stage==='analyst'&&roster.length>0?<><p className="badge">已完成 {done}/{roster.length} 席</p><span className="muted"> 本轮启用 {roster.length} 席</span>
              <div className="role-list">{roster.map(seat=>{
                const product=seat.status==='completed'&&seat.taskId?selectedRun?.products?.filter(item=>item.stage==='analyst'&&item.role===seat.role&&item.taskId===seat.taskId).at(-1):undefined
                return <button key={seat.role} data-role={seat.role} onClick={e=>{nestedOpener.current=e.currentTarget;setRail({...rail,role:seat.role})}}>
                  <RoleIcon role={seat.role}/><span className="role-copy"><strong>{roleLabels[seat.role]??seat.role}</strong>{product&&<small className="seat-excerpt">{excerpt(product.text)}</small>}</span><small className="phase-status"><i aria-hidden="true" className={stateDot(seat.status)}/>{statusLabel(seat.status)}</small><span aria-hidden="true">›</span>
                </button>
              })}</div></>:publications.length?publications.map(publication):<p className="muted">尚无此阶段可展示的已发布材料。</p>}
          </>}
          {selectedRun&&isActive(selectedRun.status)&&<p className="rail-note muted">运行尚未结束，此详情不会随回执跳转。</p>}
        </div>}
      </aside></>}
    </div>
  </div>
}
export default TradingTerminal
