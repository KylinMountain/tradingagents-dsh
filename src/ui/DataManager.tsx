import {Chart} from './Chart'
import React,{useEffect,useRef,useState} from 'react'
import {coverageRows,createDataClient,DataRefusal,MAX_PACKET_BYTES,type DataAction,type DataView} from './data-api'
import {parseChart} from './client-api'
import type {TerminalChart} from './TradingTerminal'
import {dataCss} from './data-css'
const labels:Record<string,string>={market:'日线行情',fundamentals:'公司财报',news:'资讯',smart_money:'资金流',market_analyst:'日线行情',fundamentals_analyst:'公司财报',news_analyst:'资讯',smart_money_analyst:'资金流',social_media_analyst:'舆情',macro_analyst:'宏观与行业',volume_price_analyst:'量价关系'}
const coverageLabel=(key:string)=>Object.hasOwn(labels,key)?labels[key]:key
const attemptNames:Record<string,string>={saved:'快照已验收',unchanged:'内容相同，当前快照未变',historical_duplicate:'此快照已在历史中；本次未切换当前快照',failed:'处理失败，未覆盖上次快照',queued:'已排队',running:'处理中'}
const sourceName=(source:string)=>source==='baostock'?'BaoStock 日线':source==='operator'?'宿主配置的本地源':'导入的授权 JSON'
const timeText=(value:string)=>new Date(value).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false})
const errorText=(e:unknown)=>e instanceof Error?e.message:'暂未收到宿主确认。'
export function DataManager(){
  const [client]=useState(createDataClient)
  const [view,setView]=useState<DataView|null>(null),[error,setError]=useState(''),[notice,setNotice]=useState('')
  const [busy,setBusy]=useState(false),[loading,setLoading]=useState(true),[time,setTime]=useState<string|null>(null)
  const [symbol,setSymbol]=useState(''),[start,setStart]=useState(''),[cutoff,setCutoff]=useState('')
  const [providerBusy,setProviderBusy]=useState(false),[preview,setPreview]=useState<TerminalChart|null>(null)
  const providerAbort=useRef<AbortController|null>(null)
  const lock=useRef(false),file=useRef<HTMLInputElement>(null),current=useRef(0),title=useRef<HTMLHeadingElement>(null)
  const mounted=useRef(false), accessDenied=useRef(false), readAbort=useRef<AbortController|null>(null)
  function clearDenied(e:DataRefusal){
    accessDenied.current=true;current.current++;readAbort.current?.abort();providerAbort.current?.abort();setPreview(null);setView(null);setTime(null);setNotice('');setLoading(false);setError(e.message)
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
        setTime(null)
        setNotice(result.schedule?.status==='unavailable'&&result.schedule.time===input.time?'排程草稿已保存，定时采集仍关闭。':'宿主回读未确认草稿，定时采集仍关闭。')
      }else{
        setNotice(attemptNames[result.lastAttempt?.status??'']??'已收到宿主回执；当前没有明确的处理结果。')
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
  const available=!!view?.configured&&!error&&!loading&&!busy
  const coverage=coverageRows(latest)
  const missing=coverage.filter(([,status])=>status==='missing').map(([key])=>coverageLabel(key))
  const ready=coverage.filter(([,status])=>status==='available').length
  return <main className="data-manager" data-data-manager aria-busy={loading}>
    <style>{dataCss}</style>
    <p className="eyebrow">设置 / 数据与同步</p>
    <h1 tabIndex={-1} ref={title}>数据管理</h1>
    <p className="data-intro">先看覆盖与缺项。每轮投研锁定启动时验收的证据快照。</p>
    {error&&<p role="alert" className="data-error">{error}{view?' 以下为上次确认的状态。':''} <button onClick={()=>void refresh()} disabled={loading||busy}>重新读取</button></p>}
    {!error&&loading&&!view&&<p role="status">正在读取宿主的数据目录…</p>}
    <section className="data-summary" aria-label="最近验收快照" data-latest-version={latest?.version}>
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
          <div className="data-heading"><h2>同步</h2><button className="data-accent" disabled={!available||!view?.sourceConfigured} onClick={()=>void run(()=>({action:'sync'}))}>立即同步</button></div>
          <p className="data-meta">{view?.sourceConfigured?'读取宿主配置的固定本地源。':'宿主未确认可同步的固定本地源。'}</p>
          <form className="data-schedule" onSubmit={e=>{e.preventDefault();void run(()=>({action:'fetch_baostock',symbol:symbol.trim().toUpperCase(),start,asOf:cutoff}))}}>
            <h3>从 BaoStock 获取日线</h3>
            <p className="data-meta">发送标的与日期，无需登录。仅更新行情，不启动投研。</p>
            {!view?.baoStockConfigured&&<p className="data-meta">宿主尚未配置 BaoStock。</p>}
            <label>标的<input required placeholder="600000.SH" value={symbol} onChange={e=>setSymbol(e.currentTarget.value)}/></label>
            <label>开始日期<input type="date" required value={start} onChange={e=>setStart(e.currentTarget.value)}/></label>
            <label>截至日期<input type="date" required value={cutoff} onChange={e=>setCutoff(e.currentTarget.value)}/></label>
            <button disabled={!available||!view?.baoStockConfigured}>获取日线</button>
            {providerBusy&&<button type="button" onClick={()=>providerAbort.current?.abort()}>取消请求</button>}
          </form>
          {preview&&<div data-baostock-chart>
            <p className="data-meta">上次从宿主确认的 BaoStock 行情</p>
            <Chart value={preview}/>
            <p className="data-meta">{preview.symbol} · {preview.bars.length} 根日线 · {preview.bars[0]?.date} 至 {preview.bars.at(-1)?.date} · 最后收盘 {preview.bars.at(-1)?.close}</p>
          </div>}
          <p>定时采集 · <span className="badge">未启用</span></p>
          <p className="data-meta">尚无采集服务和交易日历，不能启用。保存草稿不会排期或发起投研。</p>
          {view&&!schedule&&<p className="data-meta">排程草稿状态待核实，不影响导入或同步。</p>}
          {schedule&&<form className="data-schedule" onSubmit={e=>{e.preventDefault();void run(()=>({action:'schedule',time:time??schedule.time,timezone:'Asia/Shanghai',days:'trading-days',enabled:false}))}}>
            <label>采集时间<input type="time" required value={time??schedule.time} onChange={e=>setTime(e.currentTarget.value)}/></label>
            <label>时区<input value={schedule.timezone} readOnly/></label><button disabled={!available}>保存排程草稿</button>
          </form>}
          <dl><dt>最近验收</dt><dd>{latest?timeText(latest.importedAt):'—'}</dd><dt>下次同步</dt><dd>未排期</dd></dl>
          <p className="data-meta">同步只更新数据。失败不会覆盖上次验收快照。</p>
        </section>
      </div>
      <aside className="data-side">
        <section><h2>来源连接</h2><p className="data-meta">仅显示连接状态，不显示路径或凭据。</p>
          <div className="data-source"><div><strong>本地授权证据源</strong><p className="data-meta">由宿主配置，只读取相同来源。</p></div><span className="badge">{view?(view.sourceConfigured?'已配置':'未配置'):'待确认'}</span></div>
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
  </main>
}
