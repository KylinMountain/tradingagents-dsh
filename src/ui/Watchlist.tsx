import {useSpotView,spotLabel} from './useSpot'
import {latestMovers,moverClock,moverNames,moverText,moverTone} from './mover-events'
import {useMovers,watchlistChanged} from './useMovers'
import {signedPct,tone} from './board-api'
import React,{useEffect,useRef,useState} from 'react'
import {stanceNames,studyDay} from './research-activity'
import {Loading} from './Loading'
import {StockName,type OpenQuote} from './Quote'
import {EarningsLine,EarningsStrip} from './EarningsCalendar'
import {AutoSwitch,useAutoOnList} from './WatchAuto'
import {checkedAt} from './watch-auto'
import {createWatchClient,findingLabel,leftOutText,updateRequest,watchCaveat,watchPrice,watchState,WatchAmbiguous,
  type WatchAction,type WatchItem,type WatchMatch,type Watchlist as List} from './watch-api'

// A check can turn up a dozen items; the newest few say whether to look, and the rest are one click away.
const findingsShown=3

/**
 * The watched stocks. A check compares today's evidence with each stock's
 * last study; it starts nothing. Updating a study is a message to the
 * conversation, like any other request.
 */
export function Watchlist({open,ask,quote}:{open:(runId:string)=>void;ask?:(text:string)=>void;quote?:OpenQuote}){
  const [client]=useState(createWatchClient)
  const [list,setList]=useState<List>()
  const [note,setNote]=useState(''), [query,setQuery]=useState('')
  const [matches,setMatches]=useState<readonly WatchMatch[]>([])
  const [busy,setBusy]=useState<string>()          // the symbol being worked on, or 'add'
  const [progress,setProgress]=useState<{done:number;total:number}>()
  const [all,setAll]=useState<ReadonlySet<string>>(new Set())   // the stocks whose findings are all shown
  const stop=useRef<AbortController>()
  useEffect(()=>{
    const controller=new AbortController()
    stop.current=controller
    void client.read(controller.signal).then(setList).catch(error=>{if(!controller.signal.aborted)setNote(error instanceof Error?error.message:'暂时读不到自选股。')})
    return ()=>controller.abort()
  },[client])
  useAutoOnList(()=>{void client.read(stop.current?.signal).then(setList).catch(()=>{})})
  async function act(action:WatchAction,key:string){
    setBusy(key);setNote('')
    try{
      setList(await client.act(action,stop.current?.signal))
      if(action.action!=='watch_check')watchlistChanged()
      return true
    }catch(error){
      if(stop.current?.signal.aborted)return false
      if(error instanceof WatchAmbiguous)setMatches(error.matches)
      setNote(error instanceof Error?error.message:'DSH 未确认这次操作。')
      return false
    }finally{setBusy(undefined)}
  }
  async function add(action:WatchAction){
    if(await act(action,'add')){setQuery('');setMatches([])}
  }
  // One stock at a time: each check is a round of data requests, and the list fills in as it goes.
  async function checkAll(items:readonly WatchItem[]){
    setProgress({done:0,total:items.length})
    for(const [i,item] of items.entries()){
      if(stop.current?.signal.aborted)break
      await act({action:'watch_check',symbol:item.symbol},item.symbol)
      setProgress({done:i+1,total:items.length})
    }
    setProgress(undefined)
  }
  const items=list?.items??[]
  const symbols=items.map(i=>i.symbol).filter(s=>/\.(SH|SZ)$/.test(s)).join(',')
  const {rows:quotes,left}=useSpotView('watch',symbols,!!symbols)
  const moved=latestMovers(useMovers(!!symbols))
  const working=!!busy||!!progress
  return <>
    <p className="muted brief-note">「检查变化」列出上次研究之后的新财报、公告和新闻，每只股票每天占一个研究额度。</p>
    <form className="watch-add" onSubmit={e=>{e.preventDefault();const text=query.trim();if(text)void add({action:'watch',query:text})}}>
      <label><span className="sr-only">股票名或代码</span>
        <input value={query} placeholder="股票名或代码" maxLength={40} onChange={e=>{setQuery(e.currentTarget.value);setMatches([])}}/></label>
      <button disabled={working||!query.trim()||(!!list&&items.length>=list.max)}>加入自选</button>
    </form>
    {matches.length>0&&<div className="watch-matches" role="group" aria-label="选择股票">
      {matches.map(m=><button type="button" key={m.symbol} disabled={working} onClick={()=>void add({action:'watch',symbol:m.symbol})}>{m.name} {m.symbol}</button>)}
    </div>}
    {note&&<p role="status" className="watch-note">{note}</p>}
    {!list?!note&&<Loading label="正在读取自选股…"/>:!items.length?<p className="muted">还没有自选股。</p>:<>
      <AutoSwitch stocks={items.filter(item=>item.last).length}/>
      <div className="watch-bar">
        <button type="button" disabled={working} onClick={()=>void checkAll(items)}>检查全部变化</button>
        <span className="muted" role="status">{progress?'正在检查 '+Math.min(progress.done+1,progress.total)+' / '+progress.total+'…':items.length+' / '+list.max+' 只'}</span>
      </div>
      <EarningsStrip items={items}/>
      {left&&<p className="muted" data-left-out={left.count}>{leftOutText(left)}</p>}
      {items.map(item=>{
        const state=watchState(item), check=item.check
        const price=watchPrice(check), caveat=watchCaveat(check)
        return <article className="watch-row" key={item.symbol} data-symbol={item.symbol} data-tone={state.tone} aria-busy={busy===item.symbol}>
          <header><strong><StockName symbol={item.symbol} name={item.name} open={quote}/></strong>{item.name!==item.symbol&&<small>{item.symbol}</small>}
             {quotes.filter(q=>q.ts_code===item.symbol).map(q=><span className="spot-price" key={q.ts_code} data-tone={tone(q.pct_chg)}>{q.price.toFixed(2)}　{signedPct(q.pct_chg)} <small>{spotLabel(q.trade_time)}</small></span>)}
             {left&&item.close&&!quotes.some(q=>q.ts_code===item.symbol)&&<span className="spot-price">{item.close.close.toFixed(2)} <small>{item.close.date.slice(5)} 收盘</small></span>}
            {[moved.get(item.symbol)].map(m=>m&&<span className="mover-badge" key={m.at+m.kind} data-tone={moverTone(m)} title={'今日异动 · '+moverClock(m)+' '+moverText(m)}>{moverClock(m)} {moverNames[m.kind]}</span>)}
            <span className="watch-state">{busy===item.symbol?'正在检查…':state.text}{check&&busy!==item.symbol&&!item.running&&<small> · {checkedAt(check.at)}</small>}</span></header>
          {item.last&&<p className="watch-last">上次研究 {studyDay(item.last)}
            {item.last.stance&&<> · <b data-stance={item.last.stance}>{stanceNames[item.last.stance]}</b></>}
            {item.last.mode==='quick'&&' · 快速研究，未复核'}
            {price&&' · '+price}
            <button type="button" className="inline-control" onClick={()=>open(item.last!.runId)}>查看</button></p>}
          {!item.last&&price&&<p className="watch-price">{price}</p>}
          <EarningsLine of={item.earnings}/>
          {!!check?.items.length&&<ul className="watch-findings">
            {check.items.slice(0,all.has(item.symbol)?undefined:findingsShown).map(f=><li key={f.id}><small>{findingLabel(f.kind)} · {f.date.slice(5)}</small>{f.text}</li>)}
          </ul>}
          {!!check&&check.items.length>findingsShown&&<button type="button" className="subtle watch-more" aria-expanded={all.has(item.symbol)}
            onClick={()=>setAll(shown=>{const next=new Set(shown);next.has(item.symbol)?next.delete(item.symbol):next.add(item.symbol);return next})}>
            {all.has(item.symbol)?'收起':'还有 '+(check.items.length-findingsShown)+' 条'}</button>}
          {caveat&&<p className="muted">{caveat}</p>}
          <div className="watch-actions">
            {ask&&<button type="button" disabled={item.running} data-primary={state.tone==='new'||state.tone==='never'||undefined}
              onClick={()=>ask(updateRequest(item))}>{item.last?'更新研究':'开始研究'}</button>}
            <button type="button" disabled={working} onClick={()=>void act({action:'watch_check',symbol:item.symbol},item.symbol)}>检查变化</button>
            <button type="button" className="subtle" disabled={working} onClick={()=>void act({action:'unwatch',symbol:item.symbol},item.symbol)}>移除</button>
          </div>
        </article>
      })}
    </>}
  </>
}
