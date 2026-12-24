import React,{useEffect,useState} from 'react'
import {createMarketClient,marketLine,quoteChange,quoteTone,shortIndexName,type MarketView} from './market-api'

const refreshEvery=5*60_000
const openKey='tradingagents.market.open'
// Whether the strip was left open; a panel that may not keep anything simply starts closed.
const wasOpen=()=>{try{return localStorage.getItem(openKey)==='1'}catch{return false}}
const keepOpen=(open:boolean)=>{try{open?localStorage.setItem(openKey,'1'):localStorage.removeItem(openKey)}catch{}}

/**
 * The market at its last closed session, above every page. It is the same
 * whatever stock is being read, so it sits here and not inside a report.
 * Closed, it is two lines: each index's change, then the day in a few
 * figures. Open, it is the indices as tiles and every fact the service
 * states. Figures only; the colour follows the sign of a change, as on any
 * quote board. Nothing is drawn until there is a market to show, and a read
 * that fails keeps what was shown.
 */
export function MarketBar(){
  const [client]=useState(createMarketClient)
  const [view,setView]=useState<MarketView|null>()
  const [open,setOpen]=useState(wasOpen)
  useEffect(()=>{
    const controller=new AbortController()
    const read=()=>{void client.market(controller.signal).then(setView).catch(()=>{})}
    read()
    const timer=setInterval(()=>{if(!document.hidden)read()},refreshEvery)
    return ()=>{controller.abort();clearInterval(timer)}
  },[client])
  if(!view)return null
  const line=marketLine(view.figures)
  const older=(date:string)=>date===view.date?'':'（'+date.slice(5)+'）'
  return <section className="market-bar" aria-label="最近交易日市场" data-market-date={view.date} data-open={open||undefined}>
    <div className="market-bar-row">
      <p className="market-bar-when"><span className="eyebrow">市场</span><time dateTime={view.date}>{view.date.slice(5)} 收盘</time></p>
      {!open&&<ul className="index-strip" aria-label="主要指数">{view.indices.map(quote=>
        <li key={quote.name} data-tone={quoteTone(quote)} title={quote.name+older(quote.date)+' '+quote.close.toFixed(2)}>
          <span>{shortIndexName(quote.name)}</span><b>{quote.close.toFixed(2)}</b>{quoteChange(quote)&&<i>{quoteChange(quote)}</i>}</li>)}</ul>}
      <button type="button" className="link-button" aria-expanded={open} onClick={()=>{keepOpen(!open);setOpen(!open)}}>{open?'收起':'展开'}</button>
    </div>
    {!open&&!!line.length&&<dl className="market-line">{line.map(item=>
      <div key={item.label} data-tone={item.tone}><dt>{item.label}</dt><dd>{item.value}</dd></div>)}</dl>}
    {open&&<ul className="index-tiles" aria-label="主要指数">{view.indices.map(quote=>
      <li key={quote.name} data-tone={quoteTone(quote)}><small>{quote.name}{older(quote.date)}</small>
        <strong>{quote.close.toFixed(2)}</strong>{quoteChange(quote)&&<span>{quoteChange(quote)}</span>}</li>)}</ul>}
    {open&&!!view.facts.length&&<ul className="market-facts">{view.facts.map((fact,i)=><li key={i}>{fact}</li>)}</ul>}
  </section>
}
