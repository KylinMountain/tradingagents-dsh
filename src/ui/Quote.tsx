import React,{useEffect,useRef,useState} from 'react'
import {signedPct,studyRequest,tone} from './board-api'
import {DeskChart} from './DeskChart'
import {Loading} from './Loading'
import {moverClock,moverNames,moverText,moverTone} from './mover-events'
import {qqGroup} from './about'
import {createQuoteClient,exRightsNote,newestLive,quotable,quotePrice,settleDue,triedAgain,type Tried,QuoteRefusal,type Quote,type QuoteSubject} from './quote-api'
import {useMovers,useWatched,watchlistChanged} from './useMovers'
import {spotLabel,useSpot} from './useSpot'
import {createWatchClient} from './watch-api'

export type OpenQuote=(stock:QuoteSubject,trigger:HTMLButtonElement)=>void

/** A stock's name in a list: pressing it opens the stock's quote beside the page. Plain text where there is none to open. */
export function StockName({symbol,name,open}:QuoteSubject&{open?:OpenQuote}){
  return open&&quotable(symbol)?<button type="button" className="stock-name" title="看行情" aria-label={name+'，看行情'}
    onClick={event=>open({symbol,name},event.currentTarget)}>{name}</button>:<>{name}</>
}

/**
 * One stock as it stands: its price and the day's change, its last sessions as
 * bars, how far it has moved, and what the session noticed of it. All of it
 * happened. Studying the stock is a message to the conversation, as in the lists.
 */
export function StockQuote({stock,ask,signIn}:{stock:QuoteSubject;ask?:(text:string)=>void;signIn?:()=>void}){
  const {symbol,name}=stock
  const [client]=useState(createQuoteClient), [watch]=useState(createWatchClient)
  const [quote,setQuote]=useState<Quote|null>(), [refused,setRefused]=useState<QuoteRefusal>(), [epoch,setEpoch]=useState(0)
  const [adding,setAdding]=useState(false), [note,setNote]=useState('')
  const watched=useWatched().has(symbol), movers=useMovers().filter(m=>m.symbol===symbol)
  // The same live price the lists show; the service's own word on the day stands in where that has none.
  const [newest]=useState(newestLive), spot=newest(useSpot('watch',symbol,!!quote)[0]), settled=useRef<Tried>({times:0,at:0})
  useEffect(()=>{
    const stop=new AbortController()
    setRefused(undefined)
    void client.quote(symbol,stop.signal).then(setQuote)
      .catch(error=>{if(!stop.signal.aborted)setRefused(error instanceof QuoteRefusal?error:new QuoteRefusal('CLOUD_UNAVAILABLE'))})
    return ()=>stop.abort()
  },[client,symbol,epoch])
  // After the close the day's own bar takes the place of its last price, in a panel left open too.
  useEffect(()=>{
    if(!quote)return
    const stop=new AbortController()
    const check=()=>{
      if(document.hidden||!settleDue(quote,newest(),Date.now(),settled.current))return
      settled.current=triedAgain(settled.current,Date.now())
      void client.quote(symbol,stop.signal).then(next=>{if(next&&next.date>=quote.date)setQuote(next)}).catch(()=>{/* what is shown stays */})
    }
    check()
    const timer=setInterval(check,60_000)
    document.addEventListener('visibilitychange',check)
    return ()=>{stop.abort();clearInterval(timer);document.removeEventListener('visibilitychange',check)}
  },[client,symbol,quote])
  async function add(){
    setAdding(true);setNote('')
    try{await watch.act({action:'watch',symbol});watchlistChanged()}
    catch(error){setNote(error instanceof Error?error.message:'DSH 未确认这次操作。')}
    finally{setAdding(false)}
  }
  const now=quote&&quotePrice(quote,spot), left=quote?.allowance
  return <div className="quote" data-quote={symbol}>
    <p className="quote-code">{symbol}</p>
    {refused?<div role="status" className="quote-refused" data-code={refused.code}><p>{refused.message}</p>
        {refused.way==='group'&&<p><a href={qqGroup.href} target="_blank" rel="noopener noreferrer">打开入群链接</a></p>}
        {refused.way==='sign-in'&&signIn&&<button type="button" data-primary onClick={signIn}>登录</button>}
        {refused.passing&&<button type="button" onClick={()=>setEpoch(x=>x+1)}>重新读取</button>}</div>:
      quote===undefined?<Loading label="正在读取行情…" rows={6}/>:
      !quote||!now?<p className="muted" role="status">近 120 个交易日没有这只股票的成交记录。</p>:<>
        <p className="quote-price" data-tone={tone(now.pct)}><strong>{now.price.toFixed(2)}</strong><b>{signedPct(now.pct)}</b>
          <small>{now.live?spotLabel(now.live.trade_time):quote.date.slice(5)+' 收盘'}</small></p>
      </>}
    <p className="quote-actions">
      {ask&&<button type="button" onClick={()=>ask(studyRequest({symbol,name:quote?.name??name}))}>研究</button>}
      {watched?<small>已在自选</small>:<button type="button" disabled={adding} onClick={()=>void add()}>{adding?'正在加入…':'加自选'}</button>}
      {note&&<small role="status">{note}</small>}
    </p>
    {quote&&now&&<>
      <DeskChart value={{symbol,asOf:quote.date,source:quote.source,adjustment:quote.adjustment,bars:quote.bars}} quote={{live:now.live}}/>
      <dl className="quote-facts">
        {quote.moves.map(move=><div key={move.sessions}><dt>近 {move.sessions} 日</dt><dd data-tone={tone(move.pct)}>{signedPct(move.pct)}</dd></div>)}
        <div><dt>{quote.bars.length} 日最高</dt><dd>{quote.high.price.toFixed(2)}<small>{quote.high.date.slice(5)}</small></dd></div>
        <div><dt>{quote.bars.length} 日最低</dt><dd>{quote.low.price.toFixed(2)}<small>{quote.low.date.slice(5)}</small></dd></div>
      </dl>
      <p className="muted">日线、均线和统计截至 {quote.date.slice(5)} 收盘，价格未复权，来自 {quote.source}。{exRightsNote(quote.exRights)}</p>
    </>}
    {movers.length>0&&<section className="quote-movers" aria-label="今日异动"><h3>今日异动</h3>
      <ul>{movers.map(m=><li key={m.at+m.kind} data-tone={moverTone(m)}><time dateTime={m.at}>{moverClock(m)}</time><b>{moverNames[m.kind]}</b>
        <span>{m.kind==='surge'||m.kind==='plunge'||m.kind==='volume'?moverText(m):m.price.toFixed(2)+' 元，当日 '+signedPct(m.pct)}</span></li>)}</ul></section>}
    {left&&<p className="muted">今天还能看 {left.remaining} 只股票的行情{left.month&&'，本月还剩 '+left.month.remaining+' 只'}，看过的当天再看不算。</p>}
  </div>
}
