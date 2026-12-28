import {useSpot,spotLabel} from './useSpot'
import React,{useEffect,useState} from 'react'
import {createMarketClient,marketLine,quoteChange,quoteTone,shortIndexName,type MarketView} from './market-api'
import {moverClock,moverMark,moverText,moverTone} from './mover-events'
import {moversCut,useMovers,useSeenMovers,useWatched} from './useMovers'

const refreshEvery=5*60_000
const openKey='tradingagents.market.open'
// Whether the strip was left open; a panel that may not keep anything simply starts closed.
const wasOpen=()=>{try{return localStorage.getItem(openKey)==='1'}catch{return false}}
const keepOpen=(open:boolean)=>{try{open?localStorage.setItem(openKey,'1'):localStorage.removeItem(openKey)}catch{}}

export function MarketBar({openMovers}:{openMovers?:()=>void}={}){
  const movers=useMovers(), watched=useWatched(), [seen,markSeen]=useSeenMovers()
  const mark=moverMark(movers,watched,seen), cut=moversCut()
  const [client]=useState(createMarketClient)
  const indices=useSpot('indices'), broad=useSpot('market')[0]
  const [closed,setView]=useState<MarketView|null>()
  const [open,setOpen]=useState(wasOpen)
  useEffect(()=>{
    const controller=new AbortController()
    const read=()=>{void client.market(controller.signal).then(setView).catch(()=>{})}
    read()
    const visible=()=>{if(!document.hidden)read()}
    document.addEventListener('visibilitychange',visible)
    const timer=setInterval(visible,refreshEvery)
    return ()=>{document.removeEventListener('visibilitychange',visible);controller.abort();clearInterval(timer)}
  },[client])
  const stamp=indices.map(q=>q.trade_time).sort().at(-1)
  const view:MarketView|null|undefined=stamp?{
    date:stamp.slice(0,10),indices:indices.map(q=>({name:q.name,date:q.trade_time.slice(0,10),close:q.price,pct:q.pct_chg})),
    figures:broad?{advances:broad.advances,declines:broad.declines,flat:broad.flat,upPct:broad.up_pct,medianPct:broad.median_pct,amount:broad.amount_yi,limitUp:broad.limit_up??undefined,limitDown:broad.limit_down??undefined}:undefined,
    facts:broad?['沪深 '+broad.count+' 只 · 市场统计截至 '+broad.trade_time.slice(11,19)]:[],
  }:closed
  if(!view)return null
  const line=marketLine(view.figures)
  const older=(date:string)=>date===view.date?'':'（'+date.slice(5)+'）'
  return <section className="market-bar" aria-label="最近交易日市场" data-market-date={view.date} data-open={open||undefined}>
    <div className="market-bar-row">
      <p className="market-bar-when" title={stamp?'北京时间 · 指数约每 10 秒刷新':'未取得盘中行情，展示已同步的收盘数据'}><span className="eyebrow">市场</span><time dateTime={stamp??view.date}>{stamp?spotLabel(stamp):view.date.slice(5)+' 收盘'}</time></p>
      {!open&&<ul className="index-strip" aria-label="主要指数">{view.indices.map(quote=>
        <li key={quote.name} data-tone={quoteTone(quote)} title={quote.name+older(quote.date)+' '+quote.close.toFixed(2)}>
          <span>{shortIndexName(quote.name)}</span><b>{quote.close.toFixed(2)}</b>{quoteChange(quote)&&<i>{quoteChange(quote)}</i>}</li>)}</ul>}
      {/* The toggle belongs to the indices and sits with them; the mark of the session's events leads to their list. */}
      <button type="button" className="link-button" aria-expanded={open} onClick={()=>{keepOpen(!open);setOpen(!open)}}>{open?'收起指数':'展开指数'}</button>
      {mark.total>0&&<button type="button" className="movers-mark" data-fresh={mark.fresh>0||undefined} onClick={openMovers}
        title={(cut?'今日盘中异动，全市场最新的 '+mark.total+' 条':'今日盘中异动 '+mark.total+' 条')+(mark.mine?'，其中自选股 '+mark.mine+' 条':'')}>异动 {mark.total}{cut&&'+'}{mark.mine>0&&<b>自选 {mark.mine}</b>}<i aria-hidden="true">›</i></button>}
    </div>
    {/* A watched stock moved since the owner last looked: said once, on every page, until it is opened or put away. */}
    {mark.newest&&<p className="movers-alert" role="status" data-tone={moverTone(mark.newest)}>
      <span className="eyebrow">自选异动</span>
      <button type="button" className="movers-alert-text" onClick={openMovers}><time dateTime={mark.newest.at}>{moverClock(mark.newest)}</time>
        <strong>{mark.newest.name}</strong><span>{moverText(mark.newest)}</span>
        {mark.fresh>1&&<small>等 {mark.fresh} 条</small>}<i aria-hidden="true">查看 ›</i></button>
      <button type="button" className="link-button" onClick={()=>markSeen(movers[0].at)}>知道了</button>
    </p>}
    {(!open||!!stamp)&&!!line.length&&<dl className="market-line">{stamp&&broad&&<div><dt>沪深统计</dt><dd>{broad.trade_time.slice(11,19)}</dd></div>}{line.map(item=>
      <div key={item.label} data-tone={item.tone}><dt>{item.label}</dt><dd>{item.value}</dd></div>)}</dl>}
    {open&&!stamp&&<p className="muted">当前显示最近已同步的收盘行情，交易日通常从北京时间 16:00 起同步。</p>}
    {open&&<ul className="index-tiles" aria-label="主要指数">{view.indices.map(quote=>
      <li key={quote.name} data-tone={quoteTone(quote)}><small>{quote.name}{older(quote.date)}</small>
        <strong>{quote.close.toFixed(2)}</strong>{quoteChange(quote)&&<span>{quoteChange(quote)}</span>}</li>)}</ul>}
    {open&&!!view.facts.length&&<ul className="market-facts">{view.facts.map((fact,i)=><li key={i}>{fact}</li>)}</ul>}
  </section>
}
