import React,{useState} from 'react'
import {answerPieces,chips,flowAmounts,flowDays,flowItem,holders,itemsOf,results,risers,valuation,type Piece} from './desk-model'
import {evidenceLabel,evidenceParts} from './report-view'
import {boardRows,cardItems,indexRows,indexSpans,marketFacts,newsOrder,newsShown} from './study-stream'
import type {OpenDetail} from './Research'
import {tradingFacts} from './trading-facts'
import {TradingFactsView} from './TradingFactsView'
import type {TerminalEvidence,TerminalRun} from './terminal-model'

/** Each kind of evidence drawn from the Host's own wording. An item worded another way is shown as its text. */
/** pick: where an item's text is shown beside the list, pressing its row puts it there. quoted: the items' text stands beside the view, which then does not repeat it. */
type View={run:TerminalRun;open:OpenDetail;pick?:(id:string)=>void;picked?:string;quoted?:boolean}
export const tone=(value:number)=>value>0?'up':value<0?'down':undefined
const opener=({run,open,pick}:View,id:string)=>(event:React.MouseEvent<HTMLButtonElement>)=>pick?pick(id):open({kind:'run',runId:run.runId,evidenceId:id},event.currentTarget)

/** A way to an item's own text. A study still being gathered has no record to open yet. */
export function Source({id,...view}:View&{id?:string}){
  return id&&view.run.runId?<button type="button" className="source" data-evidence-id={id} onClick={opener(view,id)}>原文 ›</button>:null
}
/** An item's own text: its facts one by one, and the page the analyst read, where there is one. */
export function EvidenceText({item,unfolded}:{item:TerminalEvidence;unfolded?:boolean}){
  const {facts,link}=evidenceParts(item.summary)
  return <>
    {facts.length>1?<ul className="evidence-facts">{facts.map((fact,i)=><li key={i}>{fact}</li>)}</ul>:<p className="report">{facts[0]??item.summary}</p>}
    {item.article&&<details open={unfolded}><summary>分析师读过的原文</summary><p className="report">{item.article}</p></details>}
    {link&&<p><a href={link} target="_blank" rel="noopener noreferrer">阅读原文</a></p>}
  </>
}
function Items({items,room,...view}:View&{items:readonly TerminalEvidence[];room?:number}){
  return <div className="news">{items.map(item=>view.pick||view.run.runId?<button type="button" key={item.id} data-evidence-id={item.id} aria-pressed={view.pick&&view.picked===item.id} onClick={opener(view,item.id)}>{evidenceLabel(item,room)}</button>:
    <p key={item.id}>{evidenceLabel(item,room)}</p>)}</div>
}

/** Text with the figures the study's evidence states marked in the colour of their kind; pressing one opens its source. */
export function Figures({pieces,...view}:View&{pieces:readonly Piece[]}){
  // An answer's own cards have no record to open: its figures are marked and no more.
  const seen=(piece:Piece)=>'这个数字见于：'+piece.evidenceIds!.map(id=>evidenceLabel(view.run.evidence!.find(item=>item.id===id)!)).join('、')
  return <>{pieces.map((piece,i)=>piece.evidenceIds&&!view.run.runId?<span className="figure" key={i} data-family={piece.family} title={seen(piece)}>{piece.text}</span>:piece.evidenceIds?
    <button type="button" className="figure" key={i} data-family={piece.family}
      title={seen(piece)}
      onClick={opener(view,piece.evidenceIds[0])}>{piece.text}</button>:<span key={i}>{piece.text}</span>)}</>
}
/** cited: the items the text says it rests on, whose figures are then looked for in them alone. */
export const FigureText=({text,cited,...view}:View&{text:string;cited?:readonly string[]})=><Figures {...view} pieces={answerPieces(text,view.run.evidence??[],cited)}/>

/** Bars either side of zero, the longest filling its side. */
export function Balance({rows}:{rows:readonly {name:string;text:string;value:number;note?:string}[]}){
  const most=Math.max(...rows.map(row=>Math.abs(row.value)),1e-9)
  return <dl className="balance">{rows.map(row=><div key={row.name}><dt>{row.name}{row.note&&<small>{row.note}</small>}</dt>
    <dd><i data-tone={tone(row.value)} style={{width:Math.abs(row.value)/most*50+'%',left:row.value<0?50-Math.abs(row.value)/most*50+'%':'50%'}}/></dd>
    <dd data-tone={tone(row.value)}>{row.text}</dd></div>)}</dl>
}

const daysShown=10
/** The money flow, and under it who traded the stock as the exchanges publish it. */
export function FlowView(view:View){
  // An analyst that read the seats alone has nothing to draw from: they are named, as text.
  if(!flowItem(view.run)&&!Object.keys(tradingFacts(view.run)).length)return <Items {...view} items={itemsOf(view.run,'flow')}/>
  return <><MoneyFlow {...view}/><TradingFactsView {...view}/></>
}
function MoneyFlow({run}:View){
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

/**
 * The estimated chips by price, the highest band on top as on a price axis:
 * a band under the close in the colour of a rise, one over it in that of a
 * fall, and the band the close is in marked.
 */
export function ChipView({run}:View){
  const item=cardItems(run,'chip')[0], value=chips(item)
  if(!item)return null
  if(!value)return <p>{item.summary}</p>
  const {bands,close}=value, most=Math.max(...bands.map(band=>band.pct),1e-9)
  const holds=(band:{low?:number;high?:number})=>close!==undefined&&(band.low===undefined||close>=band.low)&&(band.high===undefined||close<band.high)
  const side=(band:{low?:number;high?:number})=>close===undefined||holds(band)?undefined:band.high!==undefined&&band.high<=close?'up':'down'
  return <>
    {value.profit!==undefined&&<div className="breadth" data-chips><p><b>{value.profit}%</b> 的筹码成本低于收盘{close!==undefined&&' '+close}（估算）</p><div><i style={{width:value.profit+'%'}}/></div></div>}
    {bands.length>2&&<ol className="chips" aria-label="各价位的筹码占比，由高到低">{[...bands].reverse().map((band,i)=>
      <li key={i} data-tone={side(band)} data-close={holds(band)||undefined}>
        <span>{band.low===undefined?band.high+' 以下':band.high===undefined?band.low+' 以上':band.low+' – '+band.high}</span>
        <b><i style={{width:band.pct/most*100+'%'}}/></b><em>{band.pct}%</em></li>)}</ol>}
    <dl className="facts" data-ranges>{value.facts.map(fact=><div key={fact.name}><dt>{fact.name}</dt><dd>{fact.value}</dd></div>)}</dl>
    <p className="muted">红色价位的成本低于收盘，绿色高于收盘；按日线与换手率估算。</p>
  </>
}

/** Who holds the float, the largest first and those who left the list last, and the number of holders at the last periods. */
export function HolderView({run}:View){
  const value=holders(run), items=itemsOf(run,'hold')
  if(!items.length)return null
  if(!value)return <>{items.map(item=><p key={item.id}>{item.summary}</p>)}</>
  const {rows,top,counts}=value, most=Math.max(...counts.map(count=>count.num),1), last=counts.at(-1)
  return <>
    {top&&<div className="breadth" data-holders><p><b>{top.ratio}%</b> 的流通股由前十大流通股东持有{top.move&&'，较上期 '+top.move}</p><div><i style={{width:Math.min(100,top.ratio)+'%'}}/></div></div>}
    {rows.length>0&&<table className="holders"><thead><tr><th scope="col">前十大流通股东</th><th scope="col">占流通股</th><th scope="col">较上期</th></tr></thead>
      <tbody>{rows.map((row,i)=><tr key={i} data-left={row.mark==='退出'||undefined}><th scope="row">{row.name}{row.mark&&<mark>{row.mark}</mark>}</th><td>{row.mark==='退出'&&row.ratio&&'上期 '}{row.ratio??'—'}</td><td>{row.change||'—'}</td></tr>)}</tbody></table>}
    {value.when&&<p className="muted">{value.when}{value.scaled&&'，变动已按送转折算'}</p>}
    {last&&<div className="holder-counts"><p>股东户数 <b>{last.num.toLocaleString('en-US')}</b>户{value.countNote&&<span>较上期 {value.countNote}</span>}</p>
      {counts.length>1&&<ol aria-label="各期股东户数，由远到近">{counts.map(count=><li key={count.end} title={count.end+'：'+count.num.toLocaleString('en-US')+' 户'}><i style={{height:Math.max(2,count.num/most*46)+'px'}}/>{count.end.slice(2,7)}</li>)}</ol>}
      {value.countWhen&&value.countWhen!==value.when&&<p>{value.countWhen}</p>}</div>}
  </>
}

export const growthKey=<><i data-bar="revenue"/>营收 <i data-bar="profit"/>归母净利</>
export function ResultsView({run,open,pick,picked}:View){
  const rows=results(run), items=itemsOf(run,'fin')
  if(!rows.length)return items.length?<Items {...{run,open,pick,picked}} items={items}/>:null
  const most=Math.max(...rows.flatMap(row=>[Math.abs(row.revenue??0),Math.abs(row.profit??0)]),1e-9)
  return <div className="growth">{rows.map(row=><button type="button" key={row.id} data-evidence-id={row.id} aria-pressed={pick&&picked===row.id} disabled={!pick&&!run.runId} onClick={opener({run,open,pick},row.id)}>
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
export function IndexView({run,open,quoted}:View){
  const items=cardItems(run,'index'), index=items.find(item=>item.id.startsWith('mkt-idx-')), market=items.find(item=>!item.id.startsWith('mkt-idx-'))
  const rows=indexRows(index), most=indexSpans.map((_,i)=>Math.max(...rows.map(row=>Math.abs(row.moves[i]?.value??0)),1e-9))
  const facts=quoted?[]:marketFacts(market).slice(0,3)
  return <>
    <Breadth run={run}/>
    {rows.length>0&&<table className="indices"><thead><tr><th scope="col">指数</th><th scope="col">收盘</th>{indexSpans.map(span=><th scope="col" key={span}>{span}</th>)}</tr></thead>
      <tbody>{rows.map(row=><tr key={row.name}><th scope="row">{row.name}</th><td>{row.close}</td>{row.moves.map((move,i)=>
        <td key={i} data-heat={move&&tone(move.value)} style={move&&{'--heat':Math.round(12+Math.abs(move.value)/most[i]*48)+'%'} as React.CSSProperties}>{move?.text??'—'}</td>)}</tr>)}</tbody></table>}
    {index&&!rows.length&&<p>{index.summary}</p>}
    {facts.length>0&&<ul className="plain">{facts.map((fact,i)=><li key={i}>{fact}</li>)}</ul>}
    {market&&!quoted&&!facts.length&&<Items run={run} open={open} items={[market]}/>}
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
export function NewsView({run,open,pick,picked}:View){
  const [all,setAll]=useState(false), items=newsOrder(run)
  return items.length?<>
    <Items {...{run,open,pick,picked}} items={all?items:items.slice(0,newsShown)} room={40}/>
    {items.length>newsShown&&<button type="button" className="link-button" onClick={()=>setAll(value=>!value)}>{all?'收起':'再看 '+(items.length-newsShown)+' 条'}</button>}
  </>:null
}
