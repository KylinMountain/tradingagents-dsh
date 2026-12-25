import React,{useState} from 'react'
import {answerPieces,flowAmounts,flowDays,flowItem,itemsOf,results,risers,valuation,type Piece} from './desk-model'
import {evidenceLabel} from './report-view'
import {boardRows,cardItems,indexRows,indexSpans,marketFacts,newsOrder,newsShown} from './study-stream'
import type {OpenDetail} from './Research'
import type {TerminalEvidence,TerminalRun} from './terminal-model'

/** Each kind of evidence drawn from the Host's own wording. An item worded another way is shown as its text. */
type View={run:TerminalRun;open:OpenDetail}
export const tone=(value:number)=>value>0?'up':value<0?'down':undefined
const opener=({run,open}:View,id:string)=>(event:React.MouseEvent<HTMLButtonElement>)=>open({kind:'run',runId:run.runId,evidenceId:id},event.currentTarget)

/** A way to an item's own text. A study still being gathered has no record to open yet. */
export function Source({id,...view}:View&{id?:string}){
  return id&&view.run.runId?<button type="button" className="source" data-evidence-id={id} onClick={opener(view,id)}>原文 ›</button>:null
}
function Items({items,room,...view}:View&{items:readonly TerminalEvidence[];room?:number}){
  return <div className="news">{items.map(item=>view.run.runId?<button type="button" key={item.id} data-evidence-id={item.id} onClick={opener(view,item.id)}>{evidenceLabel(item,room)}</button>:
    <p key={item.id}>{evidenceLabel(item,room)}</p>)}</div>
}

/** Text with the figures the study's evidence states marked in the colour of their kind; pressing one opens its source. */
export function Figures({pieces,...view}:View&{pieces:readonly Piece[]}){
  return <>{pieces.map((piece,i)=>piece.evidenceIds?
    <button type="button" className="figure" key={i} data-family={piece.family}
      title={'这个数字见于：'+piece.evidenceIds.map(id=>evidenceLabel(view.run.evidence!.find(item=>item.id===id)!)).join('、')}
      onClick={opener(view,piece.evidenceIds[0])}>{piece.text}</button>:<span key={i}>{piece.text}</span>)}</>
}
export const FigureText=({text,...view}:View&{text:string})=><Figures {...view} pieces={answerPieces(text,view.run.evidence??[])}/>

/** Bars either side of zero, the longest filling its side. */
function Balance({rows}:{rows:readonly {name:string;text:string;value:number;note?:string}[]}){
  const most=Math.max(...rows.map(row=>Math.abs(row.value)),1e-9)
  return <dl className="balance">{rows.map(row=><div key={row.name}><dt>{row.name}{row.note&&<small>{row.note}</small>}</dt>
    <dd><i data-tone={tone(row.value)} style={{width:Math.abs(row.value)/most*50+'%',left:row.value<0?50-Math.abs(row.value)/most*50+'%':'50%'}}/></dd>
    <dd data-tone={tone(row.value)}>{row.text}</dd></div>)}</dl>
}

const daysShown=10
export function FlowView({run}:View){
  const item=flowItem(run), amounts=flowAmounts(item), days=flowDays(item).slice(0,daysShown)
  if(!item)return null
  if(days.length)return <><p className="muted">主力逐日净流入，最近 {days.length} 个交易日</p><Balance rows={days}/></>
  return amounts.length?<Balance rows={amounts}/>:<p>{item.summary}</p>
}

export function ValuationView({run}:View){
  const item=itemsOf(run,'val')[0], value=valuation(item)
  if(!item||!value)return null
  const range=value.pe!==undefined&&value.low!==undefined&&value.high!==undefined&&value.high>value.low?
    Math.max(0,Math.min(100,(value.pe-value.low)/(value.high-value.low)*100)):undefined
  return <>
    {range!==undefined&&<div className="range">
      <p><b>{value.pe}</b> 市盈率 TTM</p>
      <div className="range-bar"><i style={{left:range+'%'}}/></div>
      <p className="muted"><span>{value.low}</span><span>近 {value.days} 个交易日</span><span>{value.high}</span></p></div>}
    <dl className="facts">{value.facts.filter(fact=>range===undefined||fact.name!=='市盈率 TTM').slice(0,6).map(fact=><div key={fact.name}><dt>{fact.name}</dt><dd>{fact.value}</dd></div>)}</dl>
    {!value.facts.length&&<p>{item.summary}</p>}
  </>
}

export const growthKey=<><i data-bar="revenue"/>营收 <i data-bar="profit"/>归母净利</>
export function ResultsView({run,open}:View){
  const rows=results(run), items=itemsOf(run,'fin')
  if(!rows.length)return items.length?<Items run={run} open={open} items={items}/>:null
  const most=Math.max(...rows.flatMap(row=>[Math.abs(row.revenue??0),Math.abs(row.profit??0)]),1e-9)
  return <div className="growth">{rows.map(row=><button type="button" key={row.id} data-evidence-id={row.id} disabled={!run.runId} onClick={opener({run,open},row.id)}>
    <span className="growth-bars">{([['revenue',row.revenue],['profit',row.profit]] as const).map(([name,number])=><span key={name} data-sign={number!==undefined&&number<0?'down':'up'}>
      {number===undefined?<small>无</small>:<><i data-bar={name} style={{height:Math.abs(number)/most*42+'px'}}/><small>{(number>0?'+':'')+number.toFixed(2)}%</small></>}</span>)}</span>
    <strong>{row.name}</strong></button>)}</div>
}

export function Breadth({run}:{run:TerminalRun}){
  const rose=risers(run)
  return rose===undefined?null:<div className="breadth"><p><b>{rose}%</b> 的股票当日上涨</p><div><i style={{width:rose+'%'}}/></div></div>
}
const strongest=8
/** The indices as a table of moves, each cell as strong as its move against the largest of its span. */
export function IndexView({run,open}:View){
  const items=cardItems(run,'index'), index=items.find(item=>item.id.startsWith('mkt-idx-')), market=items.find(item=>!item.id.startsWith('mkt-idx-'))
  const rows=indexRows(index), most=indexSpans.map((_,i)=>Math.max(...rows.map(row=>Math.abs(row.moves[i]?.value??0)),1e-9))
  const facts=marketFacts(market).slice(0,3)
  return <>
    <Breadth run={run}/>
    {rows.length>0&&<table className="indices"><thead><tr><th scope="col">指数</th><th scope="col">收盘</th>{indexSpans.map(span=><th scope="col" key={span}>{span}</th>)}</tr></thead>
      <tbody>{rows.map(row=><tr key={row.name}><th scope="row">{row.name}</th><td>{row.close}</td>{row.moves.map((move,i)=>
        <td key={i} data-heat={move&&tone(move.value)} style={move&&{'--heat':Math.round(12+Math.abs(move.value)/most[i]*48)+'%'} as React.CSSProperties}>{move?.text??'—'}</td>)}</tr>)}</tbody></table>}
    {index&&!rows.length&&<p>{index.summary}</p>}
    {facts.length>0&&<ul className="plain">{facts.map((fact,i)=><li key={i}>{fact}</li>)}</ul>}
    {market&&!facts.length&&<Items run={run} open={open} items={[market]}/>}
  </>
}
export function BoardView({run,open}:View){
  const items=cardItems(run,'board'), rows=boardRows(items)
  if(!rows.length)return <Items run={run} open={open} items={items}/>
  return <>
    <p className="muted">成员近期涨跌的中位数，由强到弱{rows.length>strongest&&'，共 '+rows.length+' 个，列出前 '+strongest+' 个'}</p>
    <Balance rows={[...rows].sort((a,b)=>b.value-a.value).slice(0,strongest).map(row=>({...row,note:row.rank&&'第 '+row.rank}))}/>
  </>
}
export function NewsView({run,open}:View){
  const [all,setAll]=useState(false), items=newsOrder(run)
  return items.length?<>
    <Items run={run} open={open} items={all?items:items.slice(0,newsShown)} room={40}/>
    {items.length>newsShown&&<button type="button" className="link-button" onClick={()=>setAll(value=>!value)}>{all?'收起':'再看 '+(items.length-newsShown)+' 条'}</button>}
  </>:null
}
