import React,{useState} from 'react'
import type {OpenDetail} from './Research'
import type {TerminalRun} from './terminal-model'
import {balanceLine,tradingFacts,type Balance} from './trading-facts'

const shownAtFirst=3
const tone=(value:number)=>value>0?'up':value<0?'down':undefined
function Rows({rows,left}:{rows:readonly React.ReactNode[];left?:string}){
  const [all,setAll]=useState(false)
  return <><ul>{all?rows:rows.slice(0,shownAtFirst)}</ul>
    {(rows.length>shownAtFirst||left)&&<footer>{left&&<small>另有 {left} 条未列出</small>}{rows.length>shownAtFirst&&<button type="button" className="link-button" onClick={()=>setAll(value=>!value)}>{all?'收起':'再看 '+(rows.length-shownAtFirst)+' 条'}</button>}</footer>}</>
}
function BalanceLine({series}:{series:readonly Balance[]}){
  const path=balanceLine(series), first=series[0], last=series.at(-1)
  return path&&first&&last?<figure><svg viewBox="0 0 100 100" preserveAspectRatio="none" role="img" aria-label={'融资余额由 '+first.day+' 的 '+first.text+' 到 '+last.day+' 的 '+last.text}><path d={path}/></svg>
    <figcaption><span>{first.day.slice(5)} · {first.text}</span><span>{last.day.slice(5)} · {last.text}</span></figcaption></figure>:null
}

/** The stock's days on the list, its block trades and its margin balance, each where it has some. */
export function TradingFactsView({run,open}:{run:TerminalRun;open:OpenDetail}){
  const {list,block,margin}=tradingFacts(run)
  const head=(name:string,id:string,sessions?:string)=><header><h4>{name}</h4>{sessions&&<small>近 {sessions} 个交易日</small>}
    {run.runId&&<button type="button" className="source" data-evidence-id={id} onClick={event=>open({kind:'run',runId:run.runId,evidenceId:id},event.currentTarget)}>原文 ›</button>}</header>
  return <>
    {list&&<section className="traded" aria-label="龙虎榜">{head('龙虎榜',list.id,list.sessions)}
      <Rows left={list.left} rows={list.rows.map((row,i)=><li key={i}><time>{row.day}</time><p>{row.reason}{row.seats&&<small>{row.seats}</small>}</p>{row.net&&<b data-tone={tone(row.value)}><small>净额</small>{row.net}</b>}</li>)}/></section>}
    {block&&<section className="traded" aria-label="大宗交易">{head('大宗交易',block.id,block.sessions)}
      <Rows left={block.left} rows={block.rows.map((row,i)=><li key={i}><time>{row.day}</time><p>{row.price}{row.against&&<em>{row.against}</em>}{(row.buyer||row.seller)&&<small>{row.buyer&&<span>买方 {row.buyer}</span>}{row.seller&&<span>卖方 {row.seller}</span>}</small>}</p>{row.amount&&<b>{row.amount}</b>}</li>)}/></section>}
    {margin&&<section className="traded" aria-label="融资融券">{head('融资余额',margin.id)}
      <p className="traded-now"><b>{margin.now.text}</b><small>{margin.now.day}{margin.off&&'，此后不再是融资融券标的'}</small></p>
      <BalanceLine series={margin.series}/>
      {margin.moves.length>0&&<dl className="facts">{margin.moves.map(move=><div key={move.name}><dt>{move.name}</dt><dd data-tone={tone(move.value)}>{move.text}</dd></div>)}</dl>}</section>}
  </>
}
