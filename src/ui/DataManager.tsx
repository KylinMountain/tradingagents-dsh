import {Chart} from './Chart'
import React,{useEffect,useRef,useState} from 'react'
import {
  analystInfo, canBuy, cloudText, coverageRows, createDataClient, DataRefusal, horizonInfo,
  MAX_PACKET_BYTES, type DataAction, type DataView, type ResearchMode, type SavedChart,
} from './data-api'
import {dataCss} from './data-css'
import {horizonIds} from './terminal-model'
const labels:Record<string,string>={market:'日线行情',fundamentals:'公司财报',news:'资讯',smart_money:'资金流',market_analyst:'日线行情',fundamentals_analyst:'公司财报',news_analyst:'资讯',smart_money_analyst:'资金流',social_media_analyst:'舆情',macro_analyst:'宏观与行业',volume_price_analyst:'量价关系'}
const coverageLabel=(key:string)=>Object.hasOwn(labels,key)?labels[key]:key
const attemptNames:Record<string,string>={saved:'快照已验收',unchanged:'内容相同，当前快照未变',historical_duplicate:'此快照已在历史中；本次未切换当前快照',failed:'处理失败，未覆盖上次快照'}
const sourceName=(source:string)=>source==='baostock'?'旧版行情快照':source==='operator'?'本地文件':'导入的授权 JSON'
const timeText=(value:string)=>new Date(value).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false})
const errorText=(e:unknown)=>e instanceof Error?e.message:'暂未收到确认。'
const researchModes:readonly {id:ResearchMode;name:string;short:string;note:string}[]=[
  {id:'quick',name:'快速',short:'快速',note:'研究总监一席直接读证据并写出小结，不经复核，最快'},
  {id:'standard',name:'标准（默认）',short:'标准',note:'一位分析师读全部资料，多空研究员各写一边，研究总监综合，再加一位独立复核，共 5 席'},
  {id:'full',name:'完整',short:'完整',note:'按分工设多位分析师，再加交易员和三方风控，共 15 席，最慢'},
]

export function DataManager(){
  const [client]=useState(createDataClient)
  const [view,setView]=useState<DataView|null>(null),[error,setError]=useState(''),[notice,setNotice]=useState('')
  const [busy,setBusy]=useState(false),[loading,setLoading]=useState(true)
  const [chartNotice,setChartNotice]=useState(''),[chartSymbol,setChartSymbol]=useState(''),[chartDay,setChartDay]=useState('')
  const [savedChart,setSavedChart]=useState<SavedChart|null>(null)
  const lock=useRef(false),file=useRef<HTMLInputElement>(null),current=useRef(0),title=useRef<HTMLHeadingElement>(null)
  const mounted=useRef(false), accessDenied=useRef(false), readAbort=useRef<AbortController|null>(null)
  function clearDenied(e:DataRefusal){
    accessDenied.current=true;current.current++;readAbort.current?.abort()
    setSavedChart(null);setChartNotice('');setChartSymbol('');setChartDay('')
    setView(null);setNotice('');setLoading(false);setError(e.message)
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
  const [pasted,setPasted]=useState('')
  const [email,setEmail]=useState(''),[code,setCode]=useState(''),[codeTo,setCodeTo]=useState(''),[resendAt,setResendAt]=useState(0),[now,setNow]=useState(Date.now())
  useEffect(()=>{if(resendAt<=now)return;const t=setTimeout(()=>setNow(Date.now()),1000);return ()=>clearTimeout(t)},[resendAt,now])
  const wait=Math.max(0,Math.ceil((resendAt-now)/1000))
  function sendCode(to:string){void run(()=>({action:'login_code',email:to}),()=>{setCodeTo(to);setCode('');setResendAt(Date.now()+60_000);setNow(Date.now());return '验证码已发到 '+to+'，10 分钟内有效。没收到可以看看垃圾邮件。'})}
  const [seats,setSeats]=useState<readonly string[]>([])
  const savedSeats=view?.analysts.selected.join()
  useEffect(()=>{if(view)setSeats(view.analysts.selected)},[savedSeats])
  async function inspectChart(){
    if(!mounted.current||lock.current||!chartSymbol.trim()||!chartDay)return
    lock.current=true;setBusy(true)
    const request=++current.current;readAbort.current?.abort();setLoading(false)
    const controller=new AbortController();readAbort.current=controller
    const symbol=chartSymbol.trim().toUpperCase()
    setChartNotice('');setSavedChart(null)
    try{
      const chart=await client.chart(symbol,chartDay,controller.signal)
      if(!mounted.current||current.current!==request)return
      if(chart){setSavedChart(chart);setChartSymbol(symbol)}
      else setChartNotice('这只股票在这个日期之前没有日线。')
    }catch(e){
      if(!mounted.current||current.current!==request)return
      if(e instanceof DataRefusal&&e.denied)clearDenied(e)
      else setChartNotice(errorText(e))
    }finally{lock.current=false;if(mounted.current)setBusy(false)}
  }
  async function run(make:()=>Promise<DataAction>|DataAction,describe?:(view:DataView)=>string){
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
      setNotice(describe?describe(result):attemptNames[result.lastAttempt?.status??'']??'没有收到本次资料导入结果。')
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
  const latest=view?.latest, attempt=view?.lastAttempt
  const available=!!view?.configured&&!error&&!loading&&!busy
  const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).format()
  const coverage=coverageRows(latest)
  const missing=coverage.filter(([,status])=>status==='missing').map(([key])=>coverageLabel(key))
  const ready=coverage.filter(([,status])=>status==='available').length
  const bars=view?.bars
  const barsText=!view?'':!view.configured?'DSH 还没有设置数据保存位置，请联系部署的人。'
    :'研究时会自动取行情、财报、公告和新闻，取过的存在本地，下次直接用。一般不用改这里。'
  const quotaLimit=view?.cloud.account?.limit??view?.cloud.limit, quotaLeft=view?.cloud.account?.remaining??view?.cloud.remaining
  const quota=quotaLimit&&quotaLeft!==undefined?{limit:quotaLimit,remaining:Math.max(0,Math.min(quotaLeft,quotaLimit))}:null
  return <main className="data-manager" data-data-manager aria-busy={loading||busy}>
    <style>{dataCss}</style>
    <h1 tabIndex={-1} ref={title}>设置</h1>
    <p className="data-lede" id="ta-bars-scope">{barsText}</p>
    {error&&<p role="alert" className="data-error">{error}{view?' 下面是上次读到的状态。':''} <button onClick={()=>void refresh()} disabled={loading||busy}>重新读取</button></p>}
    {!error&&loading&&!view&&<p role="status" className="data-meta">正在读取设置…</p>}
    {!!(busy||notice)&&<p role="status" className="data-notice">{busy?'正在处理…':notice}</p>}
    {view&&!view.cloud.enabled&&<section className="data-group" data-cloud>
      <div className="data-heading"><h2>数据服务</h2></div>
      <p>云端数据服务还没开通，暂时取不到行情和资料。开通后这里会显示额度和升级入口。</p>
    </section>}
    {view?.cloud.enabled&&<section className="data-group" data-cloud>
      <div className="data-heading"><h2>数据服务</h2>
        {canBuy(view.cloud)&&<a className="data-upgrade" href={view.cloud.upgradeUrl} target="_blank" rel="noopener noreferrer">{view.cloud.ownKey?'续费或换套餐':'升级套餐'}</a>}</div>
      <p data-cloud-state={view.cloud.code??view.cloud.state}>{cloudText(view.cloud)}</p>
      {quota&&<div className="quota" role="meter" aria-label="今天剩余额度" aria-valuemin={0} aria-valuemax={quota.limit} aria-valuenow={quota.remaining}
        data-low={quota.remaining/quota.limit<=0.2||undefined}><span style={{width:Math.round(100*quota.remaining/quota.limit)+'%'}}/></div>}
      {view.cloud.account?.expiresAt&&<p className="data-meta">套餐有效期至 {timeText(view.cloud.account.expiresAt)}，到期前续费会顺延，key 不用换。</p>}
      {view.cloud.account?.earlyUser&&view.cloud.account.discountPercent&&canBuy(view.cloud)&&!view.cloud.ownKey
        &&<p className="data-meta" data-early-user>你是早期用户，第一次购买优惠 {view.cloud.account.discountPercent}%。</p>}
      {view.cloud.ownKey?<div className="data-schedule" data-signed-in>
        <p>已登录{view.cloud.email?<>：<strong>{view.cloud.email}</strong></>:''}</p>
        <button type="button" disabled={!available} onClick={()=>void run(()=>({action:'logout'}),()=>'已在这台电脑上退出，回到免费额度。套餐还在账户上，随时可以再登录。')}>退出登录</button>
      </div>:<>
        <p className="data-meta">不登录也能用，每台电脑每天有免费额度。买过套餐的话，用购买时的邮箱登录就能恢复，换电脑、重装插件都一样。付款在 TradingAgents 的购买页面用支付宝完成，插件里不经手付款信息。</p>
        <h3 className="data-subhead">登录 / 恢复购买</h3>
        {!codeTo?<form className="data-schedule" data-login onSubmit={e=>{e.preventDefault();const to=email.trim();if(to)sendCode(to)}}>
          <label>邮箱<input type="email" autoComplete="email" inputMode="email" required placeholder="购买时用的邮箱" value={email} onChange={e=>setEmail(e.currentTarget.value)}/></label>
          <button disabled={!available||!email.trim()}>获取验证码</button>
        </form>:<form className="data-schedule" data-login onSubmit={e=>{e.preventDefault()
          void run(()=>({action:'login',email:codeTo,code:code.trim()}),v=>{setCodeTo('');setCode('');return v.cloud.ownKey?'已登录'+(v.cloud.email?' '+v.cloud.email:'')+'，套餐已恢复到这台电脑。':'没有登录成功，请再试一次。'})}}>
          <label>验证码<input autoComplete="one-time-code" inputMode="numeric" pattern="\d{6}" maxLength={6} required placeholder="6 位数字" value={code}
            onChange={e=>setCode(e.currentTarget.value.replace(/\D/g,''))}/></label>
          <button disabled={!available||code.length!==6}>登录</button>
          <button type="button" className="link-button" disabled={!available||wait>0} onClick={()=>sendCode(codeTo)}>{wait>0?wait+' 秒后可重发':'重新发送'}</button>
          <button type="button" className="link-button" onClick={()=>{setCodeTo('');setCode('')}}>换个邮箱</button>
        </form>}
        <details className="data-key">
          <summary>有 key？直接粘贴</summary>
          <form className="data-schedule" onSubmit={e=>{e.preventDefault();const key=pasted.trim();if(!key)return
            void run(()=>({action:'cloud_key',key}),v=>{setPasted('');return v.cloud.ownKey?'key 已生效，绑定到这台电脑。':'key 没有生效。'})}}>
            <label>key<input type="password" autoComplete="off" spellCheck={false} value={pasted} placeholder="购买结果页上的 key" onChange={e=>setPasted(e.currentTarget.value)}/></label>
            <button disabled={!available||!pasted.trim()}>保存</button>
          </form>
        </details>
      </>}
    </section>}
    <section className="data-group" data-mode>
      <div className="data-heading"><h2>研究模式</h2></div>
      <p className="data-meta">决定下一次研究用多少席位。席位越多越慢，也越费模型额度。已经开始的研究不受影响。</p>
      <div className="debate-rounds" role="radiogroup" aria-label="研究模式">
        {researchModes.filter(m=>!view||view.analysts.modes.includes(m.id)).map(m=><label key={m.id} className="debate-choice">
          <input type="radio" name="research-mode" checked={view?.analysts.mode===m.id} disabled={!available}
            onChange={()=>void run(()=>({action:'mode',mode:m.id}),v=>'已保存：下次研究用'+(researchModes.find(x=>x.id===v.analysts.mode)?.short??'')+'模式。')}/>
          <span><strong>{m.name}</strong><small>{m.note}</small></span>
        </label>)}
      </div>
    </section>
    <section className="data-group" data-horizons>
      <div className="data-heading"><h2>分析维度</h2></div>
      <p className="data-meta">短期和中长期看的资料不同，结论也可能不同，报告里分开写。勾选下一次研究要看的维度，至少保留一个。提问里说了“短线”“长期”的，那一次只看说到的维度。{view?.analysts.mode==='full'&&'完整模式按分析师分工，不分维度。'}</p>
      <div className="debate-rounds" role="group" aria-label="分析维度">
        {horizonIds.map(id=>{
          const chosen=view?.analysts.horizons??horizonIds, on=chosen.includes(id)
          return <label key={id} className="debate-choice">
            <input type="checkbox" checked={on} disabled={!available||on&&chosen.length===1}
              onChange={e=>{const next=e.currentTarget.checked?[...chosen,id]:chosen.filter(x=>x!==id)
                void run(()=>({action:'horizons',selected:horizonIds.filter(x=>next.includes(x))}),v=>'已保存：下次研究看'+v.analysts.horizons.map(x=>horizonInfo[x].label).join('和')+'。')}}/>
            <span><strong>{horizonInfo[id].label}</strong><small>{horizonInfo[id].note}</small></span>
          </label>})}
      </div>
    </section>
    <section className="data-group" data-debate>
      <div className="data-heading"><h2>多空辩论</h2></div>
      <p className="data-meta">多头和空头研究员来回辩论几轮，再交给研究总监。一轮更快、更省；两轮论证更充分，大约多用两三分钟。{view?.analysts.mode==='quick'&&'快速模式没有多空辩论，这一项暂不生效。'}</p>
      <div className="debate-rounds" role="radiogroup" aria-label="多空辩论轮数">
        {([1,2] as const).map(n=><label key={n} className="debate-choice">
          <input type="radio" name="debate-rounds" checked={view?.analysts.rounds===n} disabled={!available}
            onChange={()=>void run(()=>({action:'debate',rounds:n}),v=>'已保存：下次研究辩论 '+v.analysts.rounds+' 轮。')}/>
          <span><strong>{n===1?'一轮（默认）':'两轮'}</strong><small>{n===1?'更快，适合日常':'更充分，适合重点股票'}</small></span>
        </label>)}
      </div>
    </section>
    {/* The analysts by desk belong to the full flow, which is offered only where a study states a stance. */}
    {view?.analysts.modes.includes('full')&&<section className="data-group" data-analysts>
      <div className="data-heading"><h2>分析师</h2></div>
      <p className="data-meta">只在完整模式下生效：勾选要用的分析师，至少保留一位。已经开始的研究不受影响。灰色的分析师缺少专门的数据源，结论会更依赖推断。</p>
      <form className="analyst-list" onSubmit={e=>{e.preventDefault()
        void run(()=>({action:'analysts',selected:seats}),v=>'已保存：下次研究用 '+v.analysts.selected.length+' 位分析师。')}}>
        {(view?.analysts.all??[]).map(id=>{
          const info=Object.hasOwn(analystInfo,id)?analystInfo[id]:{label:id,data:'全部资料'}
          const on=seats.includes(id)
          return <label key={id} className="analyst-row" data-limited={!!info.limit||undefined}>
            <input type="checkbox" checked={on} disabled={on&&seats.length===1}
              onChange={e=>{const checked=e.currentTarget.checked;setSeats(list=>checked?[...list,id]:list.filter(x=>x!==id))}}/>
            <span><strong>{info.label}</strong><small>自动数据：{info.data}</small>{info.limit&&<small className="analyst-limit">{info.limit}</small>}</span>
          </label>
        })}
        <button disabled={!available||!seats.length||seats.slice().sort().join()===view?.analysts.selected.slice().sort().join()}>保存</button>
      </form>
    </section>}
    <details className="data-group data-snapshots" data-bars>
      <summary>查看日线</summary>
      <form className="data-schedule" onSubmit={e=>{e.preventDefault();void inspectChart()}}>
        <label>股票代码<input required placeholder="600000.SH" value={chartSymbol} onChange={e=>setChartSymbol(e.currentTarget.value)}/></label>
        <label>截至日期<input type="date" required max={today} value={chartDay} onChange={e=>setChartDay(e.currentTarget.value)}/></label>
        <button disabled={!available} aria-describedby="ta-bars-scope">查看 K 线</button>
      </form>
      <p className="data-meta">只用已收盘的交易日，最多约 8 个月。当天日线 16:00 后可取。</p>
      {chartNotice&&<p className="data-meta" role="status">{chartNotice}</p>}
      {savedChart&&<div data-directory-chart><Chart value={savedChart}/></div>}
    </details>
    <details className="data-group data-snapshots">
      <summary>导入投研资料（可选）</summary>
      <p>可选。不导入也能研究：研究开始时会自动从云端取行情、财务、公告和新闻。导入了同一股票同一日期的资料，就优先用导入的。这里不会发起研究。</p>
      {view&&!view.configured&&<p>请先在 DSH 的 TradingAgents 插件配置中设置可写的 <code>receiptDirectory</code>。</p>}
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
      {attempt.activeSnapshot&&<p className="data-meta">已保留 {attempt.activeSnapshot.symbol} · 截至 {attempt.activeSnapshot.asOf} · {attempt.activeSnapshot.version}</p>}
      {attempt.status==='failed'&&attempt.code&&<p className="data-meta">{new DataRefusal(attempt.code).message}</p>}
    </details>}
  </main>
}
