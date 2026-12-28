import {useEffect,useRef,useState} from 'react'
import {createDataClient,type Sponsor as Thanked} from './data-api'
import {alipayCode,wechatPayCode} from './sponsor-codes'

const Heart=()=><svg width="15" height="15" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
  <path d="M8 14.2 2.3 8.6a3.6 3.6 0 0 1 0-5.1 3.6 3.6 0 0 1 5.1 0l.6.6.6-.6a3.6 3.6 0 0 1 5.1 0 3.6 3.6 0 0 1 0 5.1Z"/></svg>

/** The button in the bar that opens the way to support the project. */
export function SponsorButton({open}:{open:()=>void}){
  return <button type="button" className="sponsor-open" title="赞助支持" aria-label="赞助支持" onClick={open}><Heart/><span>赞助</span></button>
}

/** The maintainer's two codes, for whoever wishes to support the project. Nothing in the plugin depends on it. */
export function Sponsor({close}:{close:()=>void}){
  const dialog=useRef<HTMLDialogElement>(null), pressedOutside=useRef(false)
  useEffect(()=>{const node=dialog.current;node?.showModal();return ()=>node?.close()},[])
  // The list is an extra: with none read, the codes stand alone.
  const [thanked,setThanked]=useState<readonly Thanked[]>([])
  useEffect(()=>{
    const stop=new AbortController()
    void createDataClient().sponsors(stop.signal).then(setThanked).catch(()=>{})
    return ()=>stop.abort()
  },[])
  return <dialog ref={dialog} className="sponsor" aria-labelledby="ta-sponsor" onClose={close}
    onPointerDown={e=>{pressedOutside.current=e.target===e.currentTarget}} onClick={e=>{if(pressedOutside.current&&e.target===e.currentTarget)close()}}>
    <header><h2 id="ta-sponsor"><Heart/>支持 TradingAgents-AShare</h2><button type="button" aria-label="关闭" onClick={close}>×</button></header>
    <p className="muted">你的支持是项目持续发展的动力</p>
    <div className="sponsor-codes">
      <figure><img src={wechatPayCode} width={200} alt="微信收款码"/><figcaption>微信支付</figcaption></figure>
      <figure><img src={alipayCode} width={200} alt="支付宝收款码"/><figcaption>支付宝</figcaption></figure>
    </div>
    <p className="muted">金额随意，心意最重要。转账时可以备注昵称和邮箱或 GitHub ID，方便致谢。</p>
    {thanked.length>0&&<section className="thanked" aria-labelledby="ta-thanked">
      <h3 id="ta-thanked">感谢支持<small>{thanked.length} 位</small></h3>
      <ul>{thanked.map((s,i)=><li key={i}>
        <span>{s.name}{s.github&&<a href={'https://github.com/'+s.github} target="_blank" rel="noopener noreferrer">@{s.github}</a>}</span>
        <small>{s.kind==='token'?'模型额度'+(s.provider?' · '+s.provider:''):'资金'} · {s.day}</small>
      </li>)}</ul>
    </section>}
  </dialog>
}
