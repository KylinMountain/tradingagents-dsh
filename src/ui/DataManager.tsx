import {Chart} from './Chart'
import React,{useEffect,useRef,useState} from 'react'
import {coverageRows,createDataClient,DataRefusal,MAX_PACKET_BYTES,type DataAction,type DataView,type SyncScope,type SyncSource,type SavedChart} from './data-api'
import {parseChart} from './client-api'
import type {TerminalChart} from './TradingTerminal'
import {dataCss} from './data-css'
const labels:Record<string,string>={market:'日线行情',fundamentals:'公司财报',news:'资讯',smart_money:'资金流',market_analyst:'日线行情',fundamentals_analyst:'公司财报',news_analyst:'资讯',smart_money_analyst:'资金流',social_media_analyst:'舆情',macro_analyst:'宏观与行业',volume_price_analyst:'量价关系'}
const coverageLabel=(key:string)=>Object.hasOwn(labels,key)?labels[key]:key
const attemptNames:Record<string,string>={saved:'快照已验收',unchanged:'内容相同，当前快照未变',historical_duplicate:'此快照已在历史中；本次未切换当前快照',failed:'处理失败，未覆盖上次快照',queued:'已排队',running:'处理中'}
const sourceName=(source:string)=>source==='baostock'?'BaoStock 日线':source==='operator'?'宿主配置的本地源':'导入的授权 JSON'
const timeText=(value:string)=>new Date(value).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false})
const scheduleResult:Record<string,string>={saved:'已同步',unchanged:'内容未变',historical_duplicate:'历史重复，未替换',failed:'失败，保留上次快照',skipped:'跳过',skipped_busy:'已有同步，已跳过',no_new_data:'没有新数据',completed:'已同步',claimed:'同步处理中',interrupted:'同步中断，可手动重试'}
const errorText=(e:unknown)=>e instanceof Error?e.message:'暂未收到宿主确认。'
export function DataManager(){
  const [client]=useState(createDataClient)
  const settings=useRef<HTMLDetailsElement>(null), settingsSummary=useRef<HTMLElement>(null)
  const [view,setView]=useState<DataView|null>(null),[error,setError]=useState(''),[notice,setNotice]=useState('')
  const [busy,setBusy]=useState(false),[loading,setLoading]=useState(true),[time,setTime]=useState<string|null>(null)
  const [symbol,setSymbol]=useState(''),[start,setStart]=useState(''),[cutoff,setCutoff]=useState('')
  const [scope,setScope]=useState<SyncScope>('symbol'),[enableDraft,setEnableDraft]=useState<boolean|null>(null)
  const [sourceDraft,setSourceDraft]=useState<SyncSource|null>(null)
  const restoredSchedule=useRef(false)
  const [providerBusy,setProviderBusy]=useState(false),[preview,setPreview]=useState<TerminalChart|null>(null)
  const [chartNotice,setChartNotice]=useState(''),[chartSymbol,setChartSymbol]=useState(''),[chartDay,setChartDay]=useState('')
  const [savedChart,setSavedChart]=useState<SavedChart|null>(null)
  const providerAbort=useRef<AbortController|null>(null)
  const lock=useRef(false),file=useRef<HTMLInputElement>(null),current=useRef(0),title=useRef<HTMLHeadingElement>(null)
  const mounted=useRef(false), accessDenied=useRef(false), readAbort=useRef<AbortController|null>(null)
  function clearDenied(e:DataRefusal){
    accessDenied.current=true;current.current++;readAbort.current?.abort();providerAbort.current?.abort();setPreview(null);setSavedChart(null);setChartNotice('');setChartSymbol('');setChartDay('');setView(null);setTime(null);setEnableDraft(null);setSourceDraft(null);setScope('symbol');setSymbol('');restoredSchedule.current=false;setNotice('');setLoading(false);setError(e.message)
  }
  async function refresh(){
    if(!mounted.current)return
    const request=++current.current
    readAbort.current?.abort()
    const controller=new AbortController();readAbort.current=controller
    setLoading(true)
    try{const next=await client.read(controller.signal);if(mounted.current&&current.current===request){accessDenied.current=false;setView(next);setError('')}}
    catch(e){if(mounted.current&&current.current===request){if(e instanceof DataRefusal&&e.denied)clearDenied(e);else {setError(errorText(e));setNotice('')}}}
    finally{if(mounted.current&&current.current===request)setLoading(false)}
  }
  useEffect(()=>{mounted.current=true;title.current?.focus();void refresh();return()=>{mounted.current=false;current.current++;readAbort.current?.abort();providerAbort.current?.abort()}},[])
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
  useEffect(()=>{if(view?.marketSnapshot?.asOf)setChartDay(draft=>draft||view.marketSnapshot!.asOf)},[view?.marketSnapshot?.asOf])
  useEffect(()=>{
    if(!view||restoredSchedule.current)return
    restoredSchedule.current=true
    const saved=view.schedule
    if(saved){setScope(saved.scope);if(saved.scope==='symbol')setSymbol(saved.symbol)}
  },[view])
  async function readSavedChart(symbol:string,asOf:string,request:number,signal?:AbortSignal){
    setChartNotice('')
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
      const provider=input.action==='fetch_baostock'?new AbortController():null
      if(provider){providerAbort.current=provider;setProviderBusy(true)}
      const result=await client.act(input,provider?.signal)
      if(!mounted.current||request!==current.current)return
      setView(result);setLoading(false);setError('')
      if(input.action==='schedule'){
        setTime(null);setEnableDraft(null)
        setNotice(result.schedule?.enabled===input.enabled&&result.schedule.scope===input.scope&&result.schedule.time===input.time?(input.enabled?'排程已保存；以下显示宿主实际状态。':'排程已关闭。'):'宿主未确认本次排程变更。')
      }else if(input.action==='set_directory'){
        setNotice(result.dataDirectory.selection===input.selection?'目录选择已保存。':'宿主未确认目录选择。')
      }else{
        setNotice(attemptNames[result.lastAttempt?.status??'']??'已收到宿主回执；当前没有明确的处理结果。')
        if(input.action==='sync_market'&&input.scope==='single'&&input.symbol)await readSavedChart(input.symbol,input.asOf,request)
        if(input.action==='fetch_baostock'&&result.lastAttempt?.status!=='historical_duplicate'){
          try{
            const response=await fetch('/api/tradingagents/research?'+new URLSearchParams({symbol:input.symbol,asOf:input.asOf}),
              {credentials:'same-origin',cache:'no-store',signal:provider?AbortSignal.any([provider.signal,AbortSignal.timeout(12_000)]):AbortSignal.timeout(12_000)})
            if(!mounted.current||current.current!==request)return
            if(response.status===401||response.status===403){
              clearDenied(new DataRefusal(response.status===401?'UNAUTHORIZED':'FORBIDDEN'));return
            }
            const raw=await response.json()
            if(!mounted.current||current.current!==request)return
            if(raw?.ok===false&&typeof raw.code==='string'){
              const refusal=new DataRefusal(raw.code)
              if(refusal.denied){clearDenied(refusal);return}
            }
            if(response.ok&&raw?.ok===true){
              const chart=parseChart(raw.chart,input.symbol,input.asOf)
              if(chart?.source==='BaoStock')setPreview(chart)
            }
          }catch{}
        }
      }
    }catch(e){
      if(!mounted.current||request!==current.current)return
      if(e instanceof DataRefusal&&e.denied){clearDenied(e);return}
      if(sent)await refresh()
      if(mounted.current&&!accessDenied.current)setNotice(!sent||e instanceof DataRefusal?errorText(e):'未能确认操作结果。已尝试回读，未自动重试。')
    }finally{lock.current=false;providerAbort.current=null;if(mounted.current){setBusy(false);setProviderBusy(false)}}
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
  const isMarket=scope==='market'
  const source:SyncSource=isMarket?'directory':sourceDraft??(view?.baoStockConfigured?'baostock':'directory')
  const scopeReady=source==='directory'?!!view?.marketSourceConfigured:!!view?.baoStockConfigured
  const shanghaiDay=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'})
  const today=shanghaiDay.format(new Date()), cutoffBeforeToday=shanghaiDay.format(new Date(Date.now()-86400000))
  const requestedEnabled=enableDraft??schedule?.enabled??false
  const scopeName=(value:SyncScope)=>value==='market'?'全部股票':'单只股票'
  const scheduleReady=!!view?.marketSourceConfigured&&!!view?.dataDirectory.configured
  const quickSync=!!view?.configured&&!!view.sourceConfigured&&!view.baoStockConfigured&&!view.marketSourceConfigured
  const lastUpdated=[latest?.importedAt,view?.marketSnapshot?.importedAt].filter((v):v is string=>!!v).sort().at(-1)
  const lastScheduled=schedule?.lastRun
  const scheduleIsLatest=!!lastScheduled&&(!attempt||lastScheduled.at>attempt.at)
  const latestFailure=scheduleIsLatest
    ? (lastScheduled.status==='failed'?scheduledFailure??'定时同步未完成':null)
    : (attempt?.status==='failed'?(attempt.code?new DataRefusal(attempt.code).message:'同步未完成'):null)
  const lastUnchanged=scheduleIsLatest
    ? ['unchanged','no_new_data'].includes(lastScheduled.status)
    : ['unchanged','historical_duplicate'].includes(attempt?.status??'')
  function syncNow(){
    if(loading||busy||error)return
    if(quickSync&&available){void run(()=>({action:'sync'}));return}
    if(settings.current){settings.current.open=true;settingsSummary.current?.focus()}
  }
  const coverage=coverageRows(latest)
  const missing=coverage.filter(([,status])=>status==='missing').map(([key])=>coverageLabel(key))
  const ready=coverage.filter(([,status])=>status==='available').length
  return <main className="data-manager" data-data-manager aria-busy={loading}>
    <style>{dataCss}</style>
    <h1 tabIndex={-1} ref={title}>数据管理</h1>
    {error&&<p role="alert" className="data-error">{error}{view?' 以下为上次确认的状态。':''} <button onClick={()=>void refresh()} disabled={loading||busy}>重新读取</button></p>}
    {!error&&loading&&!view&&<p role="status">正在读取宿主的数据目录…</p>}
    <section className="data-summary" aria-label="上次更新">
      <div><small>{error&&lastUpdated?'上次确认的更新':'上次更新'}</small><p><strong>{lastUpdated?timeText(lastUpdated):view?'暂无已验收数据':'待确认'}</strong></p>
        <p>{quickSync?'从已配置的本地证据文件读取，不联网。':view?'先在同步设置选择来源和范围。':''}</p>
        {latestFailure&&!error&&<p role="status">最近同步失败：{latestFailure}。此前数据保留。</p>}
        {lastUnchanged&&!error&&!notice&&<p>最近一次同步未更新数据。</p>}
        {!!(busy||notice)&&<p role="status">{busy?'等待宿主处理…':notice}</p>}
      </div>
      <button type="button" className="data-accent" onClick={syncNow} disabled={loading||busy||!!error}>{quickSync?'立即同步':'设置同步'}</button>
    </section>
    <details className="data-settings" ref={settings}>
    <summary ref={settingsSummary}>同步设置</summary>
    <section className="data-summary" aria-label="最近验收快照"  data-latest-version={latest?.version}>
      <div><div className="data-summary-title"><span className="badge">{latest?(missing.length?'有缺项':ready?'快照已校验':'已通过格式校验 · 覆盖未声明'):view?(view.configured?'尚无已校验快照':'未配置'):'待宿主确认'}</span>
      <strong>{latest?`本地快照 · ${latest.symbol} · 截至 ${latest.asOf}`:'本地证据快照'}</strong></div>
      <p>{latest?(missing.length?'缺项：'+missing.join('、'):'仅覆盖来源声明的项目。'):'仅使用宿主验收的授权数据。'}</p></div>
      {latest&&<div><small>快照版本</small><p>{latest.version}</p></div>}
    </section>
    <div className="data-columns">
      <div className="data-main">
        <section>
          <div className="data-heading"><h2>来源与目录</h2><button className="data-accent" onClick={()=>file.current?.click()} disabled={!available}>导入快照</button></div>
          <input ref={file} type="file" accept=".json,application/json" hidden aria-label="选择授权 JSON 快照" onChange={e=>{const selected=e.currentTarget.files?.[0];e.currentTarget.value='';choose(selected)}}/>
          <p className="data-meta">当前读取 · {latest?sourceName(latest.source):'暂无已验收快照'} · 单文件 JSON（最多 48,000 字节）</p>
          <div className="data-table"><table className="data-coverage"><thead><tr><th>数据类型</th><th>来源</th><th>截至</th><th>状态</th></tr></thead>
            <tbody>{coverage.map(([key,status])=><tr key={key}><th scope="row">{coverageLabel(key)}</th><td>{status==='available'&&latest?sourceName(latest.source):'—'}</td><td>{status==='available'?latest?.asOf:'—'}</td><td><span className={status==='missing'?'data-missing':status==='available'?'badge':'data-neutral'}>{status==='available'?'已覆盖':status==='missing'?'缺项':'未声明'}</span></td></tr>)}</tbody>
          </table></div>
          {!!view?.snapshots.length&&<details className="data-snapshots"><summary>已验收快照（{view.snapshots.length}）</summary><ul>{view.snapshots.map((s,i)=><li key={i}>{s.symbol} · 截至 {s.asOf} · {s.version} · {sourceName(s.source)}</li>)}</ul></details>}
        </section>
        <section className="data-sync">
          <div className="data-heading"><h2>数据同步</h2><button className="data-accent" disabled={!available||!view?.sourceConfigured} onClick={()=>void run(()=>({action:'sync'}))}>读取本地证据文件</button></div>
          <p className="data-meta">{view?.sourceConfigured?'已配置本地证据文件；此操作独立于下方的授权同步目录。':'未确认本地证据文件；这不影响已配置的授权同步目录。'}</p>
          <fieldset className="data-schedule">
            <legend>同步范围（手动与定时共用）</legend>
            <label><input type="radio" name="ta-sync-scope" checked={!isMarket} onChange={()=>setScope('symbol')}/> 单只股票</label>
            <label><input type="radio" name="ta-sync-scope" checked={isMarket} onChange={()=>setScope('market')}/> 全部股票</label>
          </fieldset>
          {!isMarket&&<label>单股数据来源 <select value={source} onChange={e=>setSourceDraft(e.currentTarget.value==='directory'?'directory':'baostock')}>
            <option value="baostock">BaoStock 日线</option><option value="directory">授权目录</option>
          </select></label>}
          <form className="data-schedule" onSubmit={e=>{e.preventDefault();if(available&&scopeReady)void run(()=>source==='directory'?(isMarket?{action:'sync_market',asOf:cutoff,scope:'all'}:{action:'sync_market',asOf:cutoff,scope:'single',symbol:symbol.trim().toUpperCase()}):{action:'fetch_baostock',symbol:symbol.trim().toUpperCase(),start,asOf:cutoff})}}>
            <h3>{source==='directory'?'从授权目录同步':'从 BaoStock 获取日线'}</h3>
            <p className="data-meta">{source==='directory'?'只同步已授权目录中的标的，不逐只联网。以最近导入回执的覆盖数为准。':'仅更新日线，不启动投研；需要宿主准备匹配的授权证据。'}</p>
            {!scopeReady&&<p className="data-meta">{source==='directory'?'尚无可用的授权目录源。':'宿主尚未配置 BaoStock。'}</p>}
            {!isMarket&&<><label>标的<input required placeholder="600000.SH" value={symbol} onChange={e=>setSymbol(e.currentTarget.value)}/></label></>}
            {source==='baostock'&&<label>开始日期<input type="date" required max={cutoff||cutoffBeforeToday} value={start} onChange={e=>setStart(e.currentTarget.value)}/></label>}
            <label>截至日期<input type="date" required max={source==='directory'?today:cutoffBeforeToday} value={cutoff} onChange={e=>setCutoff(e.currentTarget.value)}/></label>
            <button disabled={!available||!scopeReady}>{source==='directory'?'同步授权目录':'获取日线'}</button>
            {!isMarket&&providerBusy&&<button type="button" onClick={()=>providerAbort.current?.abort()}>取消请求</button>}
          </form>
          {view?.marketSnapshot&&<div data-market-snapshot>
            <p>最近验收 · {view.marketSnapshot.scope==='all'?'全部股票':view.marketSnapshot.symbol??'单只股票'} · 截至 {view.marketSnapshot.asOf}</p>
            <p className="data-meta">来源文件声明 {view.marketSnapshot.symbols} 只标的，市场覆盖未核实。</p>
          </div>}
          <form className="data-schedule" onSubmit={e=>{e.preventDefault();void inspectChart()}}>
            <label>K 线标的<input required placeholder="600000.SH" value={chartSymbol} onChange={e=>setChartSymbol(e.currentTarget.value)}/></label>
            <label>K 线截至<input type="date" required max={today} value={chartDay} onChange={e=>setChartDay(e.currentTarget.value)}/></label>
            <button disabled={!available}>查看已同步 K 线</button>
          </form>
          {chartNotice&&<p className="data-meta" role="status">{chartNotice}</p>}
          {savedChart&&<div data-directory-chart><p className="data-meta">上次从授权目录确认的行情 · 实际末根 {savedChart.lastBarDate}</p><Chart value={savedChart}/></div>}
          {preview&&<div data-baostock-chart>
            <p className="data-meta">上次从宿主确认的 BaoStock 行情</p>
            <Chart value={preview}/>
            <p className="data-meta">{preview.symbol} · {preview.bars.length} 根日线 · {preview.bars[0]?.date} 至 {preview.bars.at(-1)?.date} · 最后收盘 {preview.bars.at(-1)?.close}</p>
          </div>}
          <p>定时采集 · <span className="badge">{schedule?.enabled?(schedule.status==='ready'?'已启用':'已保存 · 当前不可用'):'未启用'}</span></p>
          {schedule&&<p className="data-meta">已保存范围：{scopeName(schedule.scope)}{schedule.scope==='symbol'&&schedule.symbol?' · '+schedule.symbol:''} · {schedule.time} 北京时间</p>}
          <p className="data-meta">按北京时间每日检查授权目录，只同步截至当天实际存在的最新日期。宿主需在线，不启动投研。BaoStock 仅支持手动获取。</p>
          {!scheduleReady&&<p className="data-meta">没有可用的授权目录源，不能启用。</p>}
          {view&&<form className="data-schedule" onSubmit={e=>{e.preventDefault();if(!available||(requestedEnabled&&!scheduleReady))return
            const base={action:'schedule' as const,time:time??schedule?.time??'19:30',timezone:'Asia/Shanghai' as const,days:'daily' as const,enabled:requestedEnabled,source:'directory' as const}
            void run(()=>isMarket?{...base,scope:'market'}:{...base,scope:'symbol',symbol:symbol.trim().toUpperCase()})
          }}>
            <label><span>启用定时采集</span><input type="checkbox" checked={requestedEnabled} disabled={!scheduleReady&&!requestedEnabled} onChange={e=>setEnableDraft(e.currentTarget.checked)}/></label>
            <label>采集时间<input type="time" required value={time??schedule?.time??'19:30'} onChange={e=>setTime(e.currentTarget.value)}/></label>
            <button disabled={!available||(requestedEnabled&&(!scheduleReady||(!isMarket&&!symbol.trim())))}>保存排程</button>
          </form>}
          <dl><dt>最近验收</dt><dd>{latest?timeText(latest.importedAt):'—'}</dd>
            <dt>下次同步</dt><dd>{schedule?.enabled&&schedule.status==='ready'&&schedule.nextRun?timeText(schedule.nextRun):'未排期'}</dd>
            <dt>最近定时结果</dt><dd>{schedule?.lastRun?`${timeText(schedule.lastRun.at)} · ${schedule.lastRun.scope?scopeName(schedule.lastRun.scope)+(schedule.lastRun.symbol?' '+schedule.lastRun.symbol:'')+' · ':''}${Object.hasOwn(scheduleResult,schedule.lastRun.status)?scheduleResult[schedule.lastRun.status]:'状态待核实'}`:'—'}{scheduledFailure&&<p className="data-meta">{scheduledFailure}</p>}</dd></dl>
          <button type="button" disabled={loading||busy} onClick={()=>void refresh()}>刷新同步状态</button>
          <p className="data-meta">同步只更新数据。失败不会覆盖上次验收快照。</p>
        </section>
      </div>
      <aside className="data-side">
        <section><h2>来源连接</h2><p className="data-meta">仅显示连接状态，不显示路径或凭据。</p>
          <div className="data-source"><div><strong>本地证据文件</strong><p className="data-meta">宿主指定的单个证据文件，与目录同步独立。</p></div><span className="badge">{view?(view.sourceConfigured?'已配置':'未配置'):'待确认'}</span></div>
          <div className="data-source"><div><strong>授权同步目录</strong><p className="data-meta">仅可选择宿主授权的目录，不提交路径。</p></div>
            {view?.dataDirectory.configured?<select aria-label="授权数据目录" disabled={!available} value={view.dataDirectory.selection??''} onChange={e=>void run(()=>({action:'set_directory',selection:e.currentTarget.value||null}))}>
              <option value="">默认授权目录</option>{view.dataDirectory.choices.map(choice=><option key={choice} value={choice}>{choice}</option>)}
            </select>:<span className="data-neutral">未配置</span>}
          </div>
          {['AKShare','Tushare','Wind','同花顺 / iFinD'].map(name=><div className="data-source" key={name}><strong>{name}</strong><span className="data-neutral">未接入</span></div>)}
        </section>
        <section className="data-recent"><h2>最近记录</h2>
          <p data-last-attempt={attempt?.status}>{attempt?`${error?'上次确认 · ':''}${timeText(attempt.at)} · ${attemptNames[attempt.status]}`:'暂无宿主处理记录。'}</p>
          {attempt?.activeSnapshot&&<p className="data-meta">{error?'上次确认的同标的快照':'该标的当前快照'}：{attempt.activeSnapshot.symbol} · 截至 {attempt.activeSnapshot.asOf} · {attempt.activeSnapshot.version}</p>}
          {attempt?.status==='failed'&&attempt.code&&<p className="data-meta">{new DataRefusal(attempt.code).message}</p>}
          <p className="data-message" role="status">{busy?'等待宿主处理…':notice}</p>
        </section>
      </aside>
    </div>
    </details>
  </main>
}
