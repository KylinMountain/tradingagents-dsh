import React,{useEffect,useState} from 'react'
import {signedPct,studyRequest} from './board-api'
import {filterMovers,moverClock,moverCounts,moverKinds,moverNames,moverText,moverTone,type Mover,type MoverFilter} from './mover-events'
import {SheetSection} from './Sheet'
import {moversCut,useSeenMovers,watchlistChanged} from './useMovers'
import {createWatchClient} from './watch-api'
import {StockName,type OpenQuote} from './Quote'

// The newest dozen say what is going on now; the day's list can run to hundreds.
const shownAtFirst=12

/**
 * The session's movers on the market page: what moved sharply, when, and by
 * how much, for the whole market or the watched stocks. A row can be studied
 * or put on the watchlist; the page says what happened and nothing of what follows.
 */
export function Movers({rows,watched,ask,quote}:{rows:readonly Mover[];watched:ReadonlySet<string>;ask?:(text:string)=>void;quote?:OpenQuote}){
  const [client]=useState(createWatchClient)
  const [filter,setFilter]=useState<MoverFilter>({watched:false,kind:'all'})
  const [all,setAll]=useState(false), [note,setNote]=useState(''), [busy,setBusy]=useState('')
  const [,markSeen]=useSeenMovers()
  const newest=rows[0]?.at
  // Looking at the list is what "seen" means: the mark above the pages stops calling these new.
  useEffect(()=>{if(newest)markSeen(newest)},[newest])
  if(!rows.length)return null
  const scoped=filterMovers(rows,{...filter,kind:'all'},watched), counts=moverCounts(scoped), mine=rows.filter(m=>watched.has(m.symbol)).length
  const list=filterMovers(rows,filter,watched), shown=all?list:list.slice(0,shownAtFirst), cut=moversCut()
  async function watch(m:Mover){
    setBusy(m.symbol);setNote('')
    try{await client.act({action:'watch',symbol:m.symbol});watchlistChanged()}
    catch(error){setNote(error instanceof Error?error.message:'DSH 未确认这次操作。')}
    finally{setBusy('')}
  }
  return <SheetSection title="盘中异动" caption="MOVERS" anchor="movers"
    note="全市场每分钟比对一次：几分钟内的快速涨跌、成交突然放大、触及涨停跌停和涨停打开。">
    <div className="board-bar movers-bar">
      <div role="group" aria-label="范围">
        <button type="button" aria-pressed={!filter.watched} onClick={()=>{setFilter({...filter,watched:false});setAll(false)}} title={cut?'全市场最新的 '+rows.length+' 条；自选股当天的异动全部列出':undefined}>全部 {rows.length}{cut&&'+'}</button>
        <button type="button" aria-pressed={filter.watched} onClick={()=>{setFilter({...filter,watched:true});setAll(false)}}>自选 {mine}</button>
      </div>
      <div role="group" aria-label="类型">
        <button type="button" aria-pressed={filter.kind==='all'} onClick={()=>{setFilter({...filter,kind:'all'});setAll(false)}}>全部类型</button>
        {moverKinds.filter(kind=>counts[kind]>0||filter.kind===kind).map(kind=>
          <button type="button" key={kind} aria-pressed={filter.kind===kind} onClick={()=>{setFilter({...filter,kind});setAll(false)}}>{moverNames[kind]} {counts[kind]}</button>)}
      </div>
    </div>
    {note&&<p role="status" className="watch-note">{note}</p>}
    {!list.length?<p className="muted">{filter.watched&&!mine?'自选股今天还没有异动。':'没有符合条件的异动。'}</p>:
      <ul className="movers" data-all={!filter.watched||undefined} aria-label="今日异动，最新在前">{shown.map(m=>{
        const own=watched.has(m.symbol)
        return <li key={m.at+m.symbol+m.kind} data-kind={m.kind} data-move={moverTone(m)} data-watched={own||undefined}>
          <time dateTime={m.at}>{moverClock(m)}</time>
          <p className="mover-who"><strong><StockName symbol={m.symbol} name={m.name} open={quote}/></strong><small>{m.symbol}</small>{own&&<i>自选</i>}</p>
          <p className="mover-what"><b>{moverNames[m.kind]}</b>{m.kind==='surge'||m.kind==='plunge'||m.kind==='volume'?<span>{moverText(m)}</span>:null}</p>
          <p className="mover-price" data-tone={m.pct>0?'up':m.pct<0?'down':undefined}><span>{m.price.toFixed(2)}</span><span>当日 {signedPct(m.pct)}</span></p>
          <p className="mover-actions">
            {ask&&<button type="button" onClick={()=>ask(studyRequest(m))}>研究</button>}
            {!own&&/\.(SH|SZ)$/.test(m.symbol)&&<button type="button" className="subtle" disabled={!!busy} onClick={()=>void watch(m)}>{busy===m.symbol?'正在加入…':'加自选'}</button>}
          </p>
        </li>})}
      </ul>}
    {list.length>shownAtFirst&&<button type="button" className="subtle watch-more" aria-expanded={all} onClick={()=>setAll(!all)}>{all?'收起':'还有 '+(list.length-shownAtFirst)+' 条'}</button>}
  </SheetSection>
}
