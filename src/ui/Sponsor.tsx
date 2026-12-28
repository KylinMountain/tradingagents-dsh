import React,{useEffect,useRef,useState} from 'react'
import {createDataClient,type Sponsor as Thanked} from './data-api'
import {alipayCode,wechatPayCode} from './sponsor-codes'
import {hueOf,initialOf,thanksLayout} from './thanks'

const Heart=()=><svg width="15" height="15" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
  <path d="M8 14.2 2.3 8.6a3.6 3.6 0 0 1 0-5.1 3.6 3.6 0 0 1 5.1 0l.6.6.6-.6a3.6 3.6 0 0 1 5.1 0 3.6 3.6 0 0 1 0 5.1Z"/></svg>

/** A name's disc: its first character on a colour of its own, in place of a picture. */
const Disc=({name}:{name:string})=><i className="disc" aria-hidden="true" style={{'--hue':hueOf(name)} as React.CSSProperties}>{initialOf(name)}</i>

/** One who worked on the code: the picture the list carries, or the disc of the name, linked to the account. */
const face=(s:Thanked)=>{
  const picture=s.avatar?<img src={s.avatar} width={40} height={40} alt={s.name}/>:<Disc name={s.name}/>
  return s.github?<a href={'https://github.com/'+s.github} target="_blank" rel="noopener noreferrer" aria-label={s.name}>{picture}</a>:picture
}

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
  const [open,setOpen]=useState<ReadonlySet<string>>(new Set()), layout=thanksLayout(thanked,open)
  const [page,setPage]=useState<'give'|'thanks'>('give')
  useEffect(()=>{
    const stop=new AbortController()
    void createDataClient().sponsors(stop.signal).then(setThanked).catch(()=>{})
    return ()=>stop.abort()
  },[])
  const thanks=layout.total>0
  return <dialog ref={dialog} className="sponsor" aria-labelledby="ta-sponsor" onClose={close}
    onPointerDown={e=>{pressedOutside.current=e.target===e.currentTarget}} onClick={e=>{if(pressedOutside.current&&e.target===e.currentTarget)close()}}>
    <header><h2 id="ta-sponsor"><Heart/>支持 TradingAgents-AShare</h2><button type="button" aria-label="关闭" onClick={close}>×</button></header>
    {/* The codes are a page of their own: however long the list grows, it is never in their way. */}
    {thanks&&<div className="sponsor-tabs" role="tablist" aria-label="支持项目">
      <button type="button" role="tab" aria-selected={page==='give'} onClick={()=>setPage('give')}>赞助</button>
      <button type="button" role="tab" aria-selected={page==='thanks'} onClick={()=>setPage('thanks')}>感谢名单<small>{layout.total}</small></button>
    </div>}
    {(!thanks||page==='give')&&<div className="sponsor-page" role={thanks?'tabpanel':undefined}>
      <p className="muted">你的支持是项目持续发展的动力</p>
      <div className="sponsor-codes">
        <figure><img src={wechatPayCode} width={200} alt="微信收款码"/><figcaption>微信支付</figcaption></figure>
        <figure><img src={alipayCode} width={200} alt="支付宝收款码"/><figcaption>支付宝</figcaption></figure>
      </div>
      <p className="muted">金额随意，心意最重要。转账时可以备注昵称和邮箱或 GitHub ID，方便致谢。</p>
    </div>}
    {thanks&&page==='thanks'&&<div className="sponsor-page thanked" role="tabpanel">
      {layout.groups.map(group=><section className="thanked-group" key={group.kind} data-kind={group.kind}>
        <h3>{group.title}<small>{group.count} 位</small></h3>
        {group.form==='faces'
          ?<ul className="faces">{group.items.map((s,i)=><li key={i} title={s.name}>{face(s)}</li>)}</ul>
          :group.form==='cards'
          ?<ul className="thanks-cards">{group.items.map((s,i)=><li key={i}>
            <Disc name={s.name}/>
            <div><strong>{s.name}{s.github&&<a href={'https://github.com/'+s.github} target="_blank" rel="noopener noreferrer">@{s.github}</a>}</strong>
              <small>{s.provider?s.provider+' · ':''}{s.day}</small></div>
          </li>)}</ul>
          :<ul className="wall">{group.items.map((s,i)=><li key={i} title={s.day}>{s.github
            ?<a href={'https://github.com/'+s.github} target="_blank" rel="noopener noreferrer"><Disc name={s.name}/><span>{s.name}</span></a>
            :<><Disc name={s.name}/><span>{s.name}</span></>}</li>)}</ul>}
        {group.folded>0&&<button type="button" className="wall-more" onClick={()=>setOpen(new Set([...open,group.kind]))}>展开全部 {group.count} 位</button>}
      </section>)}
    </div>}
  </dialog>
}
