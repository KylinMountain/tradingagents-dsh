import React,{useEffect,useRef,useState} from 'react'
import {qqGroup} from './about'
import {canBuy,cloudText,withoutPlan,earlyPrice,expiry,period,planName,quotaLeft,spentDetail,usedUp,wayOn,yuan,type CloudState,type DataAction,type DataView} from './data-api'

type Act={available:boolean;run(action:DataAction,describe:(view:DataView)=>string):void}

const day=(value:string)=>new Date(value).toLocaleDateString('zh-CN',{timeZone:'Asia/Shanghai',year:'numeric',month:'long',day:'numeric'})
// What one stock of the day's allowance brings, in the colours those kinds have on every other page.
const contents:readonly [string,string][]=[['market','日线行情'],['flow','资金流向'],['val','估值'],['fin','财报'],['brd','所属板块'],['news','公告新闻']]

const monthDay=(value:string)=>new Date(value).toLocaleDateString('zh-CN',{timeZone:'Asia/Shanghai',month:'numeric',day:'numeric'}).replace('/',' 月 ')+' 日'
/** A plan while there is no paying for one online: the group whose owner turns it on. Its code is at the foot of this page. */
const AskGroup=({children}:{children:string})=><>{children} QQ 群 <a href={qqGroup.href} target="_blank" rel="noopener noreferrer">{qqGroup.number}</a> 找群主开通套餐，二维码在本页最下面。</>

/** A mark a stock: what an allowance is, drawn to scale. */
function Marks({count,left=count,columns}:{count:number;left?:number;columns:number}){
  const rows=Math.ceil(count/columns), step=10
  return <svg className="marks" viewBox={`0 0 ${columns*step-2} ${rows*step-2}`} aria-hidden="true">
    {Array.from({length:count},(_,i)=><rect key={i} x={i%columns*step} y={Math.floor(i/columns)*step} width="8" height="8" rx="2" data-used={i>=left||undefined}/>)}
  </svg>
}

function Today({cloud}:{cloud:CloudState}){
  const quota=quotaLeft(cloud), trouble=cloudText(cloud), spent=quota?.left===0, month=quota?.month
  const detail=spent?spentDetail(cloud):undefined, said=detail&&usedUp(detail)
  const name=cloud.ownKey&&!withoutPlan(cloud)?'套餐额度':cloud.keyed&&!cloud.ownKey?'部署时设置的额度':cloud.account?.promo?'限时免费':'免费额度'
  return <div className="service-today">
    <h3>{!quota?'研究额度':said?said.what:spent?'今天的额度用完了':'今天还能研究'}</h3>
    {quota&&<>
      <p className="quota-count"><strong>{quota.left}</strong> / {quota.limit} 只股票</p>
      <div className="quota" role="meter" aria-label="今天剩余额度" aria-valuemin={0} aria-valuemax={quota.limit} aria-valuenow={quota.left}
        data-low={quota.left/quota.limit<=.2||undefined}>
        {quota.limit<=10?<Marks count={quota.limit} left={quota.left} columns={quota.limit}/>:<span className="quota-bar"><i style={{width:100*quota.left/quota.limit+'%'}}/></span>}
      </div>
      {month&&<p className="quota-month">本月还剩 <b>{month.left}</b> / {month.limit} 只{said?'':'，'+monthDay(month.resetAt)+'恢复'}</p>}
    </>}
    {said?<p className="service-trouble" data-cloud-state="CLOUD_QUOTA_EXHAUSTED">{said.back}。{wayOn(detail!)==='group'?<AskGroup>想继续用，可以加</AskGroup>:said.way&&said.way+'。'}</p>
      :trouble&&!(spent&&cloud.code==='CLOUD_QUOTA_EXHAUSTED')?<p className="service-trouble" data-cloud-state={cloud.code}>{trouble}</p>
      :<p className="data-meta" data-cloud-state={cloud.code??cloud.state}>{name}，每天 0 点{month?'、每月 1 日':''}恢复</p>}
    <h3 className="service-contents">每只股票包含</h3>
    <ul>{contents.map(([family,text])=><li key={family} data-family={family}>{text}</li>)}</ul>
  </div>
}

function Buy({cloud,onLeave}:{cloud:CloudState;onLeave():void}){
  const open=canBuy(cloud), offer=cloud.offer
  const link=(text:string)=><a className="buy" data-buy href={cloud.upgradeUrl} target="_blank" rel="noopener noreferrer" onClick={onLeave}>{text}</a>
  if(!offer)return open?<div className="service-plan" data-plan><h3>研究更多股票</h3>{link('查看套餐和价格')}</div>:null
  const {free,signedIn,plan}=offer, early=earlyPrice(cloud)
  // To scale, by the month when the service has monthly numbers.
  const of=(x:{daily:number;monthly?:number})=>plan.monthly?x.monthly??0:x.daily
  const rows:readonly [string,number][]=[['不登录',of(free)],...(signedIn&&of(signedIn)>of(free)?[['登录后',of(signedIn)] as [string,number]]:[]),[plan.name,of(plan)]]
  return <div className="service-plan" data-plan>
    <h3>{plan.name}，{plan.monthly?'每月 '+plan.monthly+' 只股票，每天最多 '+plan.daily+' 只':'每天 '+plan.daily+' 只股票'}</h3>
    {of(plan)<=400&&<dl className="scale">
      {rows.map(([name,n])=>n>0&&<React.Fragment key={name}><dt>{name} {n}</dt><dd style={{'--share':Math.min(n,40)/40} as React.CSSProperties}><Marks count={n} columns={Math.min(n,40)}/></dd></React.Fragment>)}
    </dl>}
    <ul className="gains">
      {plan.daily>=30&&free.daily<30&&<li>自选股每天全部检查一遍</li>}
      {plan.computers>free.computers&&<li>{plan.computers} 台电脑共用，换机登录即恢复</li>}
    </ul>
    <p className="price">¥<strong>{yuan(plan.cents)}</strong>{plan.cents<plan.listCents?<>首{period(plan.days)}，之后 ¥{yuan(plan.listCents)} / {period(plan.days)}</>:<>/ {period(plan.days)}</>}</p>
    {early&&<p className="data-meta" data-early-user>早期用户首次购买只要 ¥{yuan(early)}</p>}
    {open?link('看全部套餐'):<p data-closed><AskGroup>还不能在线付款，可以加</AskGroup>{cloud.upgradeUrl&&<> <a href={cloud.upgradeUrl} target="_blank" rel="noopener noreferrer">看全部套餐</a></>}</p>}
    <p className="data-meta">资料种类与免费版相同，模型费用另算</p>
  </div>
}

function Account({cloud,available,run}:{cloud:CloudState}&Act){
  const ends=cloud.account?.expiresAt, near=ends?expiry(ends):undefined, offer=cloud.offer, free=withoutPlan(cloud)
  return <div className="service-plan" data-signed-in>
    <h3>{planName(cloud.account?.plan,cloud.account?.planName)||'你的套餐'}</h3>
    <dl className="account">
      {cloud.email&&<><dt>账户</dt><dd>{cloud.email}</dd></>}
      {ends&&<><dt>有效期至</dt><dd data-soon={!!near||undefined}>{day(ends)}{near&&'，'+near.text}</dd></>}
      {offer&&!free&&canBuy(cloud)&&offer.plan.name===cloud.account?.planName&&<><dt>续费</dt><dd>¥{yuan(offer.plan.listCents)} / {period(offer.plan.days)}{ends&&!near?.ended&&'，从到期日顺延'}</dd></>}
    </dl>
    {free&&!canBuy(cloud)&&!cloud.account?.promo&&wayOn(spentDetail(cloud)??{})!=='group'&&<p className="data-meta"><AskGroup>想要更多额度，可以加</AskGroup></p>}
    <div className="service-actions">
      {canBuy(cloud)&&<a className="buy" data-buy href={cloud.upgradeUrl} target="_blank" rel="noopener noreferrer">{free?'开通套餐':'续费或升级'}</a>}
      <button type="button" disabled={!available} onClick={()=>run({action:'logout'},()=>'已退出，回到免费额度')}>退出登录</button>
    </div>
  </div>
}

/** What a sign-in has got to. It outlives the dialog, so closing that does not waste a code already sent. */
type Draft={email:string;sentTo:string;resendAt:number}
const noDraft:Draft={email:'',sentTo:'',resendAt:0}

/** Signing in, in a dialog of its own. What the service answers is said here, since the page behind is out of reach. */
function SignIn({paid,buyUrl,draft,setDraft,close,available,busy,notice,run}:{paid:boolean;buyUrl?:string;draft:Draft;setDraft(change:Partial<Draft>):void;close():void;busy:boolean;notice:string}&Act){
  const dialog=useRef<HTMLDialogElement>(null), first=useRef<HTMLInputElement>(null), codeInput=useRef<HTMLInputElement>(null)
  const {email,sentTo,resendAt}=draft, pressedOutside=useRef(false)
  const [code,setCode]=useState(''),[key,setKey]=useState(''),[byKey,setByKey]=useState(false)
  const [now,setNow]=useState(Date.now())
  useEffect(()=>{const node=dialog.current;node?.showModal();return ()=>node?.close()},[])
  useEffect(()=>first.current?.focus(),[byKey])
  useEffect(()=>{if(resendAt<=now)return;const t=setTimeout(()=>setNow(Date.now()),1000);return ()=>clearTimeout(t)},[resendAt,now])
  useEffect(()=>{if(sentTo)codeInput.current?.focus()},[sentTo])
  const to=email.trim(), wait=to===sentTo?Math.max(0,Math.ceil((resendAt-now)/1000)):0
  const done=(view:DataView)=>{
    if(!view.cloud.ownKey)return '没有登录成功，请再试一次'
    setDraft(noDraft);close();return '已登录'+(view.cloud.email?' '+view.cloud.email:'')
  }
  const sendCode=()=>run({action:'login_code',email:to},()=>{setDraft({sentTo:to,resendAt:Date.now()+60_000});setCode('');setNow(Date.now());return '验证码已发送，10 分钟内有效'})
  return <dialog ref={dialog} className="signin" aria-labelledby="ta-signin" onClose={close}
    onPointerDown={e=>{pressedOutside.current=e.target===e.currentTarget}} onClick={e=>{if(pressedOutside.current&&e.target===e.currentTarget)close()}}>
    <form data-login onSubmit={e=>{e.preventDefault()
      if(byKey)run({action:'cloud_key',key:key.trim()},done)
      else run({action:'login',email:sentTo,code},done)}}>
      <header><h2 id="ta-signin">{paid?'付款后登录':'登录'}</h2><button type="button" aria-label="关闭" onClick={close}>×</button></header>
      <p className="data-meta">{byKey?'粘贴付款成功页上的 key':paid?'用付款时的邮箱，套餐自动恢复':'用邮箱登录；买过套餐的用付款时的邮箱，套餐自动恢复'}</p>
      {byKey?<label>key<input type="password" autoComplete="off" spellCheck={false} ref={first} required value={key} onChange={e=>setKey(e.currentTarget.value)}/></label>:<>
        <label>邮箱<span className="with-button">
          <input type="email" autoComplete="email" inputMode="email" ref={first} required placeholder="you@example.com" value={email} onChange={e=>setDraft({email:e.currentTarget.value})}
            onKeyDown={e=>{
              // 登录 is the form's button and waits for a code, so Enter here asks for one.
              if(e.key!=='Enter'||e.nativeEvent.isComposing||to===sentTo&&code.length===6)return
              e.preventDefault()
              if(available&&to&&wait===0&&e.currentTarget.reportValidity())sendCode()}}/>
          <button type="button" disabled={!available||!to||wait>0} onClick={sendCode}>{wait>0?wait+' 秒后重发':sentTo&&to===sentTo?'重新发送':'获取验证码'}</button>
        </span></label>
        <label>验证码<input ref={codeInput} autoComplete="one-time-code" inputMode="numeric" pattern="\d{6}" maxLength={6} placeholder="6 位数字" value={code}
          onChange={e=>setCode(e.currentTarget.value.replace(/\D/g,''))}/></label>
      </>}
      <p className="signin-notice" role="status">{busy?'正在处理…':notice}</p>
      <button className="buy" disabled={!available||(byKey?!key.trim():code.length!==6||!sentTo||to!==sentTo)}>登录</button>
      <button type="button" className="link-button" onClick={()=>setByKey(!byKey)}>{byKey?'用邮箱登录':'用 key 登录'}</button>
      {buyUrl&&<a className="link-button" href={buyUrl} target="_blank" rel="noopener noreferrer">购买或续费</a>}
    </form>
  </dialog>
}

/** The day's and the month's allowance, what more of it costs and brings, and the account that pays for it. */
export function DataService({cloud,busy,notice,clear,signIn:asked=false,signInShown,...act}:{cloud:CloudState;busy:boolean;notice:string;clear():void;signIn?:boolean;signInShown?:()=>void}&Act){
  const [signIn,setSignIn]=useState<'open'|'paid'|undefined>(asked?'open':undefined),[draft,setDraft]=useState(noDraft)
  useEffect(()=>{if(asked)signInShown?.()},[])
  const show=(why:'open'|'paid')=>{clear();setSignIn(why)}
  if(!cloud.enabled)return <section className="data-card" data-cloud>
    <h2>数据服务</h2>
    <p>云端数据服务还没开通，暂时取不到行情和资料。</p>
  </section>
  return <section className="data-card" data-cloud>
    <header><h2>数据服务</h2>{(!cloud.ownKey||cloud.code==='CLOUD_AUTH_FAILED')&&<button type="button" data-signin onClick={()=>show('open')}>登录</button>}</header>
    <div className="service">
      <Today cloud={cloud}/>
      {/* Whoever goes to the purchase page comes back to sign in. While everything is free there is nothing to buy. */}
      {cloud.ownKey?<Account cloud={cloud} {...act}/>:!cloud.account?.promo&&<Buy cloud={cloud} onLeave={()=>show('paid')}/>}
    </div>
    {signIn&&<SignIn paid={signIn==='paid'} buyUrl={canBuy(cloud)?cloud.upgradeUrl:undefined} draft={draft} setDraft={change=>setDraft(was=>({...was,...change}))}
      close={()=>setSignIn(undefined)} busy={busy} notice={notice} {...act}/>}
  </section>
}
