import {Chart} from './Chart'
import React,{useEffect,useRef,useState} from 'react'
import {
  coverageRows, createDataClient, dataOverview, directorySchedule, marketControl, DataRefusal,
  MAX_PACKET_BYTES, type DataAction, type DataView, type SavedChart,
} from './data-api'
import {dataCss} from './data-css'
const labels:Record<string,string>={market:'日线行情',fundamentals:'公司财报',news:'资讯',smart_money:'资金流',market_analyst:'日线行情',fundamentals_analyst:'公司财报',news_analyst:'资讯',smart_money_analyst:'资金流',social_media_analyst:'舆情',macro_analyst:'宏观与行业',volume_price_analyst:'量价关系'}
const coverageLabel=(key:string)=>Object.hasOwn(labels,key)?labels[key]:key
const attemptNames:Record<string,string>={saved:'快照已验收',unchanged:'内容相同，当前快照未变',historical_duplicate:'此快照已在历史中；本次未切换当前快照',failed:'处理失败，未覆盖上次快照',queued:'已排队',running:'处理中'}
const sourceName=(source:string)=>source==='baostock'?'BaoStock 日线':source==='operator'?'本地文件':'导入的授权 JSON'
const timeText=(value:string)=>new Date(value).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false})
const scheduleResult:Record<string,string>={saved:'已同步',unchanged:'内容未变',historical_duplicate:'历史重复，未替换',failed:'失败，保留上次快照',skipped:'跳过',skipped_busy:'已有同步，已跳过',no_new_data:'没有新数据',completed:'已同步',claimed:'同步处理中',interrupted:'同步中断，可手动重试'}
const errorText=(e:unknown)=>e instanceof Error?e.message:'暂未收到确认。'
export function DataManager(){
  const [client]=useState(createDataClient)
  const settings=useRef<HTMLDetailsElement>(null), settingsSummary=useRef<HTMLElement>(null)
  const [view,setView]=useState<DataView|null>(null),[error,setError]=useState(''),[notice,setNotice]=useState('')
  const [busy,setBusy]=useState(false),[loading,setLoading]=useState(true),[time,setTime]=useState<string|null>(null)
  const [enableDraft,setEnableDraft]=useState<boolean|null>(null)
  const [chartNotice,setChartNotice]=useState(''),[chartSymbol,setChartSymbol]=useState(''),[chartDay,setChartDay]=useState('')
  const [savedChart,setSavedChart]=useState<SavedChart|null>(null)
  const lock=useRef(false),file=useRef<HTMLInputElement>(null),current=useRef(0),title=useRef<HTMLHeadingElement>(null)
  const mounted=useRef(false), accessDenied=useRef(false), readAbort=useRef<AbortController|null>(null)
  function clearDenied(e:DataRefusal){
    accessDenied.current=true;current.current++;readAbort.current?.abort()
    setSavedChart(null);setChartNotice('');setChartSymbol('');setChartDay('')
    setView(null);setTime(null);setEnableDraft(null);setNotice('');setLoading(false);setError(e.message)
  }
  async function refresh(){
    if(!mounted.current)return
    const request=++current.current
    readAbort.current?.abort()
    const controller=new AbortController();readAbort.current=controller
    setLoading(true)
    try{
      const next=await client.read(controller.signal)
      if(mounted.current&&current.current===request){
        accessDenied.current=false;setView(next);setError('')
      }
    }
    catch(e){if(mounted.current&&current.current===request){if(e instanceof DataRefusal&&e.denied)clearDenied(e);else {setError(errorText(e));setNotice('')}}}
    finally{if(mounted.current&&current.current===request)setLoading(false)}
  }
  useEffect(()=>{mounted.current=true;title.current?.focus();void refresh();return()=>{mounted.current=false;current.current++;readAbort.current?.abort()}},[])
  useEffect(()=>{
    if(!['queued','running'].includes(view?.lastAttempt?.status??'')||error||busy)return
    const id=window.setTimeout(()=>void refresh(),2500)
    return ()=>window.clearTimeout(id)
  },[view,error,busy])
  const nextRun=view?.schedule?.status==='ready'&&view.schedule.enabled?view.schedule.nextRun:null
  const claimed=view?.schedule?.lastRun?.status==='claimed'
  useEffect(()=>{
    if((!nextRun&&!claimed)||busy||error)return
    // Host evaluates due rules every five seconds; read after that first tick.
    const due=nextRun?Date.parse(nextRun)+6500-Date.now():2500
    const id=window.setTimeout(()=>{if(!lock.current)void refresh()},claimed||due<=0?2500:Math.min(due,86400000))
    return ()=>window.clearTimeout(id)
  },[nextRun,claimed,view,busy,error])
  useEffect(()=>{
    setChartDay(view?.marketSnapshot?.asOf??'')
    setSavedChart(null);setChartNotice('')
  },[view?.dataDirectory.selection, view?.marketSnapshot?.asOf, view?.marketSnapshot?.importedAt])
  async function readSavedChart(symbol:string,asOf:string,request:number,signal?:AbortSignal){
    setChartNotice('');setSavedChart(null)
    try{
      const chart=await client.chart(symbol,asOf,signal)
      if(!mounted.current||current.current!==request)return
      if(chart){setSavedChart(chart);setChartSymbol(symbol);setChartDay(asOf)}
      else setChartNotice('该标的和截至日期暂无已同步 K 线。')
    }catch(e){
      if(!mounted.current||current.current!==request)return
      if(e instanceof DataRefusal&&e.denied)clearDenied(e)
      else setChartNotice(errorText(e))
    }
  }
  async function inspectChart(){
    if(!mounted.current||lock.current||!chartSymbol.trim()||!chartDay)return
    lock.current=true;setBusy(true)
    const request=++current.current;readAbort.current?.abort();setLoading(false)
    const controller=new AbortController();readAbort.current=controller
    try{await readSavedChart(chartSymbol.trim().toUpperCase(),chartDay,request,controller.signal)}
    finally{lock.current=false;if(mounted.current)setBusy(false)}
  }
  async function run(make:()=>Promise<DataAction>|DataAction){
    if(!mounted.current||lock.current)return
    lock.current=true;setBusy(true);setNotice('')
    const request=++current.current;readAbort.current?.abort();setLoading(false)
    let sent=false
    try{
      const input=await make()
      if(!mounted.current||request!==current.current)return
      sent=true
      const result=await client.act(input)
      if(!mounted.current||request!==current.current)return
      setView(result);setLoading(false);setError('')
      if(input.action==='schedule'){
        setTime(null);setEnableDraft(null)
        const saved=result.schedule
        const confirmed=!!saved&&saved.enabled===input.enabled&&saved.scope===input.scope&&saved.time===input.time
          &&(input.scope!=='symbol'||(saved.scope==='symbol'&&saved.symbol===input.symbol))
        setNotice(confirmed?(input.enabled?'已保存目录的每日同步。':'已关闭定时同步。'):'未能确认定时设置，请重新检查。')
      }else if(input.action==='set_directory'){
        setNotice(result.dataDirectory.selection===input.selection?'目录已切换，未同步。':'未能确认目录选择。')
      }else if(input.action==='sync_market'){
        const receipt=result.lastAttempt
        if(receipt?.marketScope==='all'&&receipt.marketSymbols&&receipt.marketAsOf
          &&(receipt.status==='saved'||receipt.status==='unchanged')){
          const outcome=receipt.status==='saved'?'已同步':'内容无变化'
          setNotice(outcome+' · '+receipt.marketAsOf+' · 目录内 '+receipt.marketSymbols+' 只股票')
        }else setNotice('没有收到本次行情的完整结果，请检查最近记录。')
      }else{
        setNotice(attemptNames[result.lastAttempt?.status??'']??'没有收到本次资料导入结果。')
      }
    }catch(e){
      if(!mounted.current||request!==current.current)return
      if(e instanceof DataRefusal&&e.denied){clearDenied(e);return}
      if(sent)await refresh()
      if(mounted.current&&!accessDenied.current)setNotice(!sent||e instanceof DataRefusal?errorText(e):'未能确认操作结果。已尝试回读，未自动重试。')
    }finally{lock.current=false;if(mounted.current)setBusy(false)}
  }
  function choose(selected:File|undefined){
    if(!selected)return
    void run(async()=>{
      if(selected.size>MAX_PACKET_BYTES)throw Error('文件超过 48,000 字节，未发送。')
      const bytes=await selected.arrayBuffer()
      try{return {action:'import',packet:JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes))}}
      catch{throw Error('无法读取授权 JSON，未发送。')}
    })
  }
  const latest=view?.latest, schedule=view?.schedule, attempt=view?.lastAttempt
  const scheduledFailure=schedule?.lastRun?.status==='failed'&&schedule.lastRun.code?new DataRefusal(schedule.lastRun.code).message:null
  const available=!!view?.configured&&!error&&!loading&&!busy
  const {label,action}=marketControl(view)
  const directory=view?.dataDirectory
  const legacy=schedule?.scope==='symbol'&&schedule.symbol?schedule:null
  const requestedEnabled=enableDraft??(!legacy&&!!schedule?.enabled)
  const scheduleReady=!!view?.marketSourceConfigured&&!!directory?.configured
  const canSaveSchedule=available&&(requestedEnabled?scheduleReady:!!schedule?.enabled)
  const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).format()
  const overview=dataOverview(view)
  const recent=overview.attempt
  const latestFailure=recent?.status==='failed'
    ? (recent.code?new DataRefusal(recent.code).message:recent.kind==='scheduled'?'定时同步未完成':'同步未完成')
    : null
  const lastUnchanged=!!recent&&['unchanged','historical_duplicate','no_new_data'].includes(recent.status)
  function syncNow(){
    if(loading||busy||error)return
    if(action&&available){void run(()=>action);return}
    if(settings.current){settings.current.open=true;settingsSummary.current?.focus()}
    setNotice('')
    void refresh()
  }
  const coverage=coverageRows(latest)
  const missing=coverage.filter(([,status])=>status==='missing').map(([key])=>coverageLabel(key))
  const ready=coverage.filter(([,status])=>status==='available').length
  const snapshot=view?.marketSnapshot
  const directoryName=directory?.selection??'默认目录'
  const nextStep=!view?'':!view.configured?'DSH 尚未设置数据保存位置。':!directory?.configured
    ?'尚未接入行情。投研资料和行情分开更新。'
    :!view.marketSourceConfigured?'当前目录不可读，请检查授权或更换目录。'
    :!directory.latestFileDate?'目录中还没有可用的行情文件。'
    :'同步「'+directoryName+'」最新文件中的全部股票，不联网。'
  const visibleNotice=notice===latestFailure?'':notice
  return <main className="data-manager" data-data-manager aria-busy={loading||busy}>
    <style>{dataCss}</style>
    <h1 tabIndex={-1} ref={title}>数据管理</h1>
    {error&&<p role="alert" className="data-error">{error}{view?' 以下为上次确认的状态。':''} <button onClick={()=>void refresh()} disabled={loading||busy}>重新读取</button></p>}
    {!error&&loading&&!view&&<p role="status">正在读取数据目录…</p>}
    <section className="data-summary" aria-label="上次更新">
      <div>
        <small>{error&&overview.datasets.length?'上次确认的更新':'上次更新'}</small>
        {overview.datasets.length===0&&<p><strong>{view?'暂无已验收数据':'待确认'}</strong></p>}
        {overview.datasets.map(row=><p key={row.kind}>
          <strong>{row.kind==='research'?'投研资料':snapshot?.scope==='single'?'历史行情 · '+(snapshot.symbol??'旧版记录'):'目录行情 · '+snapshot?.symbols+' 只'}</strong>
          {' · 数据截至 '+row.asOf+' · '+timeText(row.importedAt)+' 验收'}
        </p>)}
        <p id="ta-market-scope">{nextStep}</p>
        {recent&&latestFailure&&!error&&!busy&&<p role="status">最近尝试 {timeText(recent.at)} 失败：{latestFailure}</p>}
        {recent&&lastUnchanged&&!error&&!notice&&<p>最近尝试 {timeText(recent.at)}：未更新数据。</p>}
        {!!(busy||visibleNotice)&&<p role="status">{busy?'正在处理…':visibleNotice}</p>}
      </div>
      {!!view&&<button type="button" className="data-accent" aria-describedby="ta-market-scope" onClick={syncNow} disabled={loading||busy||!!error}>{label}</button>}
    </section>
    <details className="data-settings" ref={settings}>
      <summary ref={settingsSummary}>同步设置</summary>
      <section className="data-group">
        <div className="data-heading">
          <h2>行情目录</h2>
          <button type="button" disabled={loading||busy} onClick={()=>{setNotice('');void refresh()}}>重新检查</button>
        </div>
        {view&&!view.configured&&<p>请先在 DSH 的 TradingAgents 插件配置中设置可写的 <code>receiptDirectory</code>。</p>}
        {directory?.configured?<div className="data-source">
          <span>当前目录</span>
          <select aria-label="授权数据目录" disabled={!available} value={directory.selection??''} onChange={e=>{
            const selection=e.currentTarget.value||null
            void run(()=>({action:'set_directory',selection}))
          }}>
            <option value="">默认目录</option>
            {directory.selection&&!directory.choices.includes(directory.selection)&&<option disabled value={directory.selection}>{directory.selection}（不可用）</option>}
            {directory.choices.map(choice=><option key={choice} value={choice}>{choice}</option>)}
          </select>
        </div>:<p>请在 DSH 的 TradingAgents 插件配置里，把 <code>dataDirectoryRoot</code> 指向已有的本地行情目录。配置生效后，点「重新检查」。</p>}
        {directory?.latestFileDate
          ?<p className="data-meta">来源文件截至 {directory.latestFileDate}。同步只覆盖文件里的股票，不代表全市场。</p>
          :<p className="data-meta">目录应包含 market-YYYY-MM-DD.json 文件，日期不晚于北京时间今天。投研资料文件不能替代它。</p>}
        {snapshot&&<details className="data-snapshots" data-market-snapshot>
          <summary>查看已同步的 K 线</summary>
          <form className="data-schedule" onSubmit={e=>{e.preventDefault();void inspectChart()}}>
            <label>股票代码<input required placeholder="600000.SH" value={chartSymbol} onChange={e=>setChartSymbol(e.currentTarget.value)}/></label>
            <label>截至日期<input type="date" required max={today} value={chartDay} onChange={e=>setChartDay(e.currentTarget.value)}/></label>
            <button disabled={!available}>查看 K 线</button>
          </form>
          {chartNotice&&<p className="data-meta" role="status">{chartNotice}</p>}
          {savedChart&&<div data-directory-chart><p className="data-meta">{savedChart.symbol} · 最后交易日 {savedChart.lastBarDate}</p><Chart value={savedChart}/></div>}
        </details>}
      </section>
      {(scheduleReady||schedule?.enabled||schedule?.lastRun)&&<section className="data-group">
        <div className="data-heading"><h2>定时同步</h2><span className="badge">{schedule?.enabled?(schedule.status==='ready'?'已启用':'暂不可用'):'未启用'}</span></div>
        {legacy?.enabled&&<p>原计划为每天 {legacy.time} 同步 {legacy.symbol}。只有选中下方选项并保存后，才会改为同步目录内全部股票。</p>}
        <form className="data-schedule" onSubmit={e=>{
          e.preventDefault()
          if(canSaveSchedule)void run(()=>directorySchedule(schedule,requestedEnabled,time??schedule?.time??'19:30'))
        }}>
          <label className="data-checkbox">
            <input type="checkbox" checked={requestedEnabled} disabled={!available||(!scheduleReady&&!requestedEnabled)} onChange={e=>setEnableDraft(e.currentTarget.checked)}/>
            每日同步目录内全部股票
          </label>
          {requestedEnabled&&<label>北京时间<input type="time" required value={time??schedule?.time??'19:30'} onChange={e=>setTime(e.currentTarget.value)}/></label>}
          {(requestedEnabled||schedule?.enabled)&&<button disabled={!canSaveSchedule}>{!requestedEnabled?'关闭原计划':legacy?.enabled?'改为每日同步目录全部':'保存定时设置'}</button>}
        </form>
        {schedule?.enabled&&schedule.status==='ready'&&schedule.nextRun&&<p className="data-meta">下次检查 {timeText(schedule.nextRun)}（北京时间），届时 DSH 需保持运行。</p>}
        {schedule?.lastRun&&<p className="data-meta">最近定时结果 · {timeText(schedule.lastRun.at)} · {schedule.lastRun.symbol??(schedule.lastRun.scope==='market'?'目录全部':'历史计划')} · {scheduleResult[schedule.lastRun.status]??'状态待核实'} {scheduledFailure}</p>}
      </section>}
      <details className="data-group data-snapshots">
        <summary>投研资料</summary>
        <p>这里更新本地的研究依据，不会同步行情或发起研究。</p>
        <div className="data-heading">
          <button onClick={()=>file.current?.click()} disabled={!available}>导入资料文件</button>
          {view?.sourceConfigured&&<button onClick={()=>void run(()=>({action:'sync'}))} disabled={!available}>读取已配置的投研资料</button>}
        </div>
        <input ref={file} type="file" accept=".json,application/json" hidden aria-label="选择授权 JSON 快照" onChange={e=>{const selected=e.currentTarget.files?.[0];e.currentTarget.value='';choose(selected)}}/>
        <p className="data-meta">单文件 JSON（最多 48,000 字节）</p>
        {latest&&<div data-latest-version={latest.version}>
          <p><strong>{latest.symbol}</strong> · 截至 {latest.asOf} · {sourceName(latest.source)}</p>
          <p className="data-meta">{missing.length?'缺项：'+missing.join('、'):ready?'仅显示已声明的覆盖范围。':'未声明覆盖范围。'}</p>
          <div className="data-table"><table className="data-coverage"><thead><tr><th>类型</th><th>截至</th><th>状态</th></tr></thead>
            <tbody>{coverage.map(([key,status])=><tr key={key}><th scope="row">{coverageLabel(key)}</th><td>{status==='available'?latest.asOf:'—'}</td><td><span className={status==='missing'?'data-missing':status==='available'?'badge':'data-neutral'}>{status==='available'?'已覆盖':status==='missing'?'缺项':'未声明'}</span></td></tr>)}</tbody>
          </table></div>
        </div>}
        {!!view?.snapshots.length&&<details className="data-snapshots"><summary>已验收快照（{view.snapshots.length}）</summary><ul>{view.snapshots.map((s,i)=><li key={i}>{s.symbol} · 截至 {s.asOf} · {s.version} · {sourceName(s.source)}</li>)}</ul></details>}
      </details>
      {attempt&&<details className="data-group data-snapshots">
        <summary>最近记录</summary>
        <p data-last-attempt={attempt.status}>{timeText(attempt.at)} · {attemptNames[attempt.status]}</p>
        {attempt.marketAsOf&&<p>行情截至 {attempt.marketAsOf} · 已读取 {attempt.marketSymbols} 只股票</p>}
        {attempt.activeSnapshot&&<p className="data-meta">已保留 {attempt.activeSnapshot.symbol} · 截至 {attempt.activeSnapshot.asOf} · {attempt.activeSnapshot.version}</p>}
        {attempt.status==='failed'&&attempt.code&&<p className="data-meta">{new DataRefusal(attempt.code).message}</p>}
      </details>}
    </details>
  </main>
}
