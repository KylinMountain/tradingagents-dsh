import React,{useEffect,useRef,useState} from 'react'
import {createDataClient,DataRefusal,effortName,horizonInfo,licenseText,modelName,type DataAction,type DataView,type ModelChoice,type ResearchMode} from './data-api'
import {dataCss} from './data-css'
import {DataService} from './DataService'
import {AutoSwitch} from './WatchAuto'
import {RoleIcon,roleName} from './role-icons'
import {ownerHorizonIds} from './terminal-model'
import {aboutLinks,qqGroup} from './about'
import {qqGroupCode} from './about-qr'
import {updateSteps} from './update-api'
const errorText=(e:unknown)=>e instanceof Error?e.message:'暂未收到确认。'
const researchModes:readonly {id:ResearchMode;name:string;seats:readonly string[];note:string}[]=[
  {id:'quick',name:'快速',seats:['research_manager'],note:'总监直接写小结'},
  {id:'standard',name:'标准',seats:['desk_analyst','bull_researcher','bear_researcher','research_manager','reviewer'],note:'多空各写一边，独立复核'},
  {id:'full',name:'完整',seats:['desk_analyst','bull_researcher','bear_researcher','research_manager','trader','aggressive_analyst','neutral_analyst','conservative_analyst','risk_judge'],note:'多空轮流辩论，三方风控'},
]
/** One setting: its name on the left, what there is to choose on the right. */
function Setting({name,note,children,...rest}:{name:string;note?:string;children:React.ReactNode}&Record<`data-${string}`,unknown>){
  return <div className="setting" {...rest}><div><h3>{name}</h3>{note&&<p className="data-meta">{note}</p>}</div>{children}</div>
}

/** The model of the next study and how much its seats think, from what DSH has. seats: those of the chosen mode. */
function StudyModel({model,seats,available,run}:{model:ModelChoice;seats:readonly string[];available:boolean;run:(action:DataAction,describe:(view:DataView)=>string)=>void}){
  const key=(route:{provider:string;model:string})=>JSON.stringify([route.provider,route.model])
  const {chosen,current}=model, listed=!!chosen&&model.providers.some(p=>p.id===chosen.provider&&p.models.some(m=>m.id===chosen.model))
  const levels=(unset:string)=>['auto',...model.efforts].map(id=><option key={id} value={id}>{id==='auto'?unset:effortName(id)}</option>)
  return <>
    <Setting name="研究模型" note={model.pinned?'由部署的人指定':undefined} data-model>
      <div>
        <div className="model-line">
          {model.pinned?<p>{modelName(model,current)||'DSH 还没有可用的模型'}</p>
            :<select aria-label="研究模型" value={chosen?key(chosen):''} disabled={!available} onChange={e=>{
              const [provider,name]=e.currentTarget.value?JSON.parse(e.currentTarget.value) as string[]:[]
              run({action:'model',model:provider?{provider,model:name}:null},v=>'已保存：下次研究'+(v.model?.chosen?'用 '+modelName(v.model,v.model.chosen):'跟随 DSH 的模型'))
            }}>
              <option value="">{'跟随 DSH'+(current?'（'+modelName(model,current)+'）':'')}</option>
              {chosen&&!listed&&<option value={key(chosen)}>{chosen.model}</option>}
              {model.providers.map(p=><optgroup key={p.id} label={p.name}>
                {p.models.map(m=><option key={m.id} value={key({provider:p.id,model:m.id})}>{m.name}</option>)}
              </optgroup>)}
            </select>}
          {model.efforts.length>0&&<label>思考强度<select value={model.effort} disabled={!available} data-effort
            onChange={e=>run({action:'effort',effort:e.currentTarget.value},v=>'已保存：下次研究的思考强度为'+effortName(v.model?.effort??'auto'))}>{levels('自动')}</select></label>}
        </div>
        {model.missing&&<p role="alert" className="data-error">DSH 里没有这个模型了，请重新选。</p>}
        {!model.missing&&!model.efforts.length&&<p className="data-meta">{model.unread?'这个模型的思考档位暂时没读到':'这个模型在 DSH 里没有设置思考档位'}</p>}
      </div>
    </Setting>
    {model.efforts.length>0&&<Setting name="各席思考强度" data-seat-efforts>
      <div className="seat-efforts">
        {seats.map(role=><label key={role}><RoleIcon role={role}/><span>{roleName(role)}</span>
          <select value={model.seats[role]??'auto'} disabled={!available}
            onChange={e=>run({action:'effort',effort:e.currentTarget.value,seat:role},v=>'已保存：'+roleName(role)+'的思考强度'+(v.model?.seats[role]?'为'+effortName(v.model.seats[role]):'跟随上面'))}>{levels('跟随上面')}</select>
        </label>)}
      </div>
    </Setting>}
  </>
}

/** signIn: open on the sign-in form, for a page that sent the owner here for it. */
export function DataManager({signIn=false,signInShown}:{signIn?:boolean;signInShown?:()=>void}={}){
  const [client]=useState(createDataClient)
  const [view,setView]=useState<DataView|null>(null),[error,setError]=useState(''),[notice,setNotice]=useState('')
  const [busy,setBusy]=useState(false),[loading,setLoading]=useState(true)
  const lock=useRef(false),current=useRef(0),title=useRef<HTMLHeadingElement>(null)
  const mounted=useRef(false), accessDenied=useRef(false), readAbort=useRef<AbortController|null>(null)
  function clearDenied(e:DataRefusal){
    accessDenied.current=true;current.current++;readAbort.current?.abort()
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
  // What was saved is said for a moment; what went wrong is said in the same place.
  useEffect(()=>{if(!notice)return;const t=setTimeout(()=>setNotice(''),8_000);return ()=>clearTimeout(t)},[notice])
  async function run(action:DataAction,describe:(view:DataView)=>string){
    if(!mounted.current||lock.current)return
    lock.current=true;setBusy(true);setNotice('')
    const request=++current.current;readAbort.current?.abort();setLoading(false)
    try{
      const result=await client.act(action)
      if(!mounted.current||request!==current.current)return
      setView(result);setError('');setNotice(describe(result))
    }catch(e){
      if(!mounted.current||request!==current.current)return
      if(e instanceof DataRefusal&&e.denied){clearDenied(e);return}
      await refresh()
      if(mounted.current&&!accessDenied.current)setNotice(e instanceof DataRefusal?errorText(e):'未能确认操作结果。已尝试回读，未自动重试。')
    }finally{lock.current=false;if(mounted.current)setBusy(false)}
  }
  const available=!!view?.configured&&!error&&!loading&&!busy, study=view?.analysts
  return <main className="data-manager" data-data-manager aria-busy={loading||busy}>
    <style>{dataCss}</style>
    <h1 tabIndex={-1} ref={title}>设置</h1>
    {error&&<p role="alert" className="data-error">{error}{view?' 下面是上次读到的状态。':''} <button onClick={()=>void refresh()} disabled={loading||busy}>重新读取</button></p>}
    {view&&!view.configured&&<p role="alert" className="data-error">DSH 还没有设置数据保存位置，请联系部署的人。</p>}
    {!error&&loading&&!view&&<p role="status" className="data-meta">正在读取设置…</p>}
    <div className="data-notice" role="status">{notice&&<p>{notice}</p>}</div>
    {view&&<DataService signIn={signIn} signInShown={signInShown} cloud={view.cloud} available={available} busy={busy} notice={notice} clear={()=>setNotice('')} run={(action,describe)=>void run(action,describe)}/>}
    {study&&<section className="data-card">
      <h2>下一次研究</h2>
      {view?.license&&<Setting name="License" note="一个 license 同一时间只在一台设备上生效" data-license={view.license.state}>
        <p className={licenseText(view.license).ok?undefined:'data-error'} role="status">{licenseText(view.license).text}</p>
      </Setting>}
      <Setting name="研究模式" note="席位越多越慢，越费模型额度" data-mode>
        <div className="choices" role="radiogroup" aria-label="研究模式">
          {researchModes.filter(m=>study.modes.includes(m.id)).map(m=><label key={m.id} className="choice">
            <input type="radio" name="research-mode" checked={study.mode===m.id} disabled={!available}
              onChange={()=>void run({action:'mode',mode:m.id},v=>'已保存：下次研究用'+(researchModes.find(x=>x.id===v.analysts.mode)?.name??'')+'模式')}/>
            <strong>{m.name}<em>{m.seats.length} 席</em></strong>
            <span className="seats">{m.seats.map(role=><RoleIcon key={role} role={role}/>)}</span>
            <small>{m.note}</small>
          </label>)}
        </div>
      </Setting>
      {view?.model&&<StudyModel model={view.model} seats={researchModes.find(m=>m.id===study.mode)?.seats??[]} available={available} run={(action,describe)=>void run(action,describe)}/>}
      <Setting name="分析维度" note="报告里分开写；交易时段取到盘中行情时，短期之外另写一段盘中" data-horizons>
        <div className="choices" role="group" aria-label="分析维度">
          {ownerHorizonIds.map(id=>{
            const chosen=study.horizons, on=chosen.includes(id)
            return <label key={id} className="choice">
              <input type="checkbox" checked={on} disabled={!available||on&&chosen.length===1}
                onChange={e=>{const next=e.currentTarget.checked?[...chosen,id]:chosen.filter(x=>x!==id)
                  void run({action:'horizons',selected:ownerHorizonIds.filter(x=>next.includes(x))},v=>'已保存：下次研究看'+v.analysts.horizons.map(x=>horizonInfo[x].label).join('和'))}}/>
              <strong>{horizonInfo[id].label}</strong><small>{horizonInfo[id].note}</small>
            </label>})}
        </div>
      </Setting>
      <Setting name="多空辩论" note={study.mode==='quick'?'快速模式没有辩论':undefined} data-debate>
        <div className="choices" role="radiogroup" aria-label="多空辩论轮数">
          {([1,2] as const).map(n=><label key={n} className="choice">
            <input type="radio" name="debate-rounds" checked={study.rounds===n} disabled={!available||study.mode==='quick'}
              onChange={()=>void run({action:'debate',rounds:n},v=>'已保存：下次研究辩论 '+v.analysts.rounds+' 轮')}/>
            <strong>{n===1?'一轮':'两轮'}</strong><small>{n===1?'更快':'更充分，多用两三分钟'}</small>
          </label>)}
        </div>
      </Setting>
    </section>}
    {view?.configured&&<section className="data-card">
      <h2>自选股</h2>
      <Setting name="收盘后自动检查"><AutoSwitch named/></Setting>
    </section>}
    {view?.update&&<section className="data-card" data-version={view.update.current}>
      <h2>版本</h2>
      <Setting name="当前版本" note={view.update.off?'已关闭新版本检查':''}>
        <div>
          <p>{view.update.current}{view.update.latest?'，有新版本 '+view.update.latest:''}</p>
          {view.update.latest&&<p className="data-meta" data-update={view.update.latest}>{updateSteps}</p>}
        </div>
      </Setting>
    </section>}
    <section className="data-card about" data-about>
      <h2>关于</h2>
      {aboutLinks.map(link=><Setting key={link.name} name={link.name} note={link.note}>
        <p className="about-links">{link.links.map(l=>l.href.startsWith('mailto:')
          ?<a key={l.href} href={l.href} title="写邮件">{l.text}</a>
          :<a key={l.href} href={l.href} target="_blank" rel="noopener noreferrer">{l.text}</a>)}</p>
      </Setting>)}
      <Setting name="QQ 交流群" note={'群号 '+qqGroup.number} data-group>
        <div className="group-code">
          <img src={qqGroupCode} width={140} height={140} alt={'QQ 群 '+qqGroup.number+' 的二维码'}/>
          <p>用手机 QQ 扫码加入，或者<a href={qqGroup.href} target="_blank" rel="noopener noreferrer">打开入群链接</a></p>
        </div>
      </Setting>
    </section>
  </main>
}
