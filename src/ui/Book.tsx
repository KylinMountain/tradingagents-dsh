import React,{useEffect,useRef,useState} from 'react'
import {bookChart,bookOf,createBookClient,draftOf,figureStats,inOrder,money,onBooks,orderText,pickText,plot,reasonText,settingsText,stamp,stateOf,typedSettings,
  type BookAccount,type BookPoint,type Books,type SettingsDraft} from './book-api'
import {createDataClient} from './data-api'
import {Loading} from './Loading'
import {signed,toneOf} from './market-api'
import {StockName,type OpenQuote} from './Quote'
import type {SavedScreen} from './screen-api'

const refreshEvery=5*60_000, lookEvery=60*60_000
const shownAtFirst=20, listsAtFirst=5
const short=(date:string)=>date.slice(5)
const said=(error:unknown)=>error instanceof Error?error.message:'DSH 未确认这次操作。'
const shares=(value:number)=>Number.isInteger(value)?String(value):value.toFixed(2)

/** Whether this installation keeps books, as the Host's data view says. Until it has said so, and whenever it cannot be asked, it does not. */
export function useBookOffered(on:boolean){
  const [client]=useState(createDataClient)
  const [offered,setOffered]=useState(false)
  useEffect(()=>{
    if(!on){setOffered(false);return}
    const controller=new AbortController()
    const read=()=>{void client.read(controller.signal).then(view=>setOffered(view.book===true)).catch(()=>{/* What was said last stands. */})}
    read()
    const visible=()=>{if(!document.hidden)read()}
    const timer=setInterval(visible,lookEvery)
    return ()=>{controller.abort();clearInterval(timer)}
  },[client,on])
  return on&&offered
}

/** The account's change and the equal-weight market's from the same day, as two lines on one scale. The pointer, a tap or the arrow keys pick a session; the newest is read when none is picked. */
function BookChart({account}:{account:BookAccount}){
  const [pointed,point]=useState<number>()
  const {points,y,base,own,ew,marks}=bookChart(account), n=points.length
  if(n<2)return null
  const at=pointed!==undefined&&pointed<n?pointed:n-1, shown=points[at] as BookPoint
  const reading=[{label:'模拟持仓',value:signed(shown.pct),tone:toneOf(shown.pct)},{label:'等权',value:signed(shown.ew),tone:toneOf(shown.ew)},{label:'净值',value:money(shown.equity,0),tone:undefined}]
  const step:Record<string,number>={ArrowLeft:at-1,ArrowRight:at+1,PageUp:at-20,PageDown:at+20,Home:0,End:n-1}
  // Each session is a column of one; the lines run from the middle of the first to the middle of the last.
  return <figure className="slab chart">
    <figcaption><strong>模拟持仓与等权市场</strong>
      <p className="chart-read"><time dateTime={shown.session}>{short(shown.session)}</time>
        {reading.map(item=><span key={item.label} data-tone={item.tone} data-line={item.label==='等权'?'ew':item.label==='模拟持仓'?'own':undefined}>{item.label} <b>{item.value}</b></span>)}</p>
    </figcaption>
    <div className="chart-plot" role="slider" tabIndex={0} aria-label={account.name+' 模拟持仓走势，左右键逐日查看'} aria-valuemin={1} aria-valuemax={n} aria-valuenow={at+1}
      aria-valuetext={short(shown.session)+'，'+reading.map(item=>item.label+' '+item.value).join('，')}
      onMouseLeave={()=>point(undefined)} onBlur={()=>point(undefined)}
      onKeyDown={event=>{
        const to=step[event.key]
        if(to===undefined)return
        event.preventDefault()
        point(Math.max(0,Math.min(n-1,to)))
      }}>
      <svg viewBox={'0 0 '+n+' 100'} preserveAspectRatio="none" aria-hidden="true">
        {points.map((p,i)=><g key={p.session} data-at={i===at||undefined}><rect className="chart-band" x={i} y={0} width={1} height={100}/></g>)}
        <path className="chart-base" d={'M0 '+base+'H'+n}/>
        <g className="trend-line book-ew" transform={'translate(.5 '+plot.top+')'}><path d={ew}/></g>
        <g className="trend-line" data-tone={toneOf((points[n-1] as BookPoint).pct)} transform={'translate(.5 '+plot.top+')'}><path d={own}/></g>
        {points.map((p,i)=><rect key={p.session} className="chart-hit" x={i} y={0} width={1} height={100} onMouseEnter={()=>point(i)} onClick={()=>point(i)}/>)}
      </svg>
      <i className="trend-dot" style={{left:(at+.5)/n*100+'%',top:y(shown.pct)+'%'}}/>
      {marks.map(mark=><span className="trend-mark" key={mark.text} style={{top:mark.at+'%'}} aria-hidden="true">{mark.text}</span>)}
    </div>
    <div className="chart-axis" aria-hidden="true"><time>{short((points[0] as BookPoint).session)}</time>{n>6&&<time>{short((points[Math.floor((n-1)/2)] as BookPoint).session)}</time>}
      <time>{short((points[n-1] as BookPoint).session)}</time></div>
  </figure>
}

/** A table that shows its first rows and the rest when asked. */
function Some<T>({rows,most,unit,children}:{rows:readonly T[];most:number;unit:string;children:(rows:readonly T[])=>React.ReactNode}){
  const [all,setAll]=useState(false)
  return <>{children(all?rows:rows.slice(0,most))}
    {!all&&rows.length>most&&<button type="button" className="subtle" onClick={()=>setAll(true)}>显示全部 {rows.length} {unit}</button>}</>
}

function Account({account,first,quote,close}:{account:BookAccount;/** Shown open when the page is. */first:boolean;quote?:OpenQuote;close:(id:string)=>Promise<string|undefined>}){
  const [shown,setShown]=useState(first), [closing,setClosing]=useState(false), [busy,setBusy]=useState(false), [note,setNote]=useState('')
  const state=stateOf(account), last=account.marks.at(-1), pct=(account.equity/account.settings.capital-1)*100
  const waiting=account.orders.filter(order=>!['done','cancelled'].includes(order.state)), trades=[...account.trades??[]].reverse()
  const done=async()=>{
    setBusy(true);setNote('')
    const wrong=await close(account.id)
    setBusy(false);setClosing(false)
    if(wrong)setNote(wrong)
  }
  return <article className="screen-saved book-account" data-book={account.id} data-state={state?.kind??'running'} aria-busy={busy}>
    <header>
      <button type="button" className="screen-name" aria-expanded={shown} onClick={()=>setShown(!shown)}>{account.name}</button>
      {state&&<em className="book-state" data-kind={state.kind}>{state.label}</em>}
      <span className="muted">{last?short(last.session)+' 收盘 · ':''}净值 {money(account.equity,0)} · <b data-tone={toneOf(pct)}>{signed(pct)}</b></span>
      {!account.closed&&<span className="screen-tools">{closing?<><button type="button" disabled={busy} onClick={()=>void done()}>确定关闭</button><button type="button" onClick={()=>setClosing(false)}>取消</button></>
        :<button type="button" disabled={busy} onClick={()=>setClosing(true)}>关闭模拟持仓</button>}</span>}
    </header>
    {state&&<p className="book-status" data-kind={state.kind}>{state.text}</p>}
    {note&&<p role="alert" className="watch-note">{note}</p>}
    {shown&&<div className="book-body book-figures">
      <p className="muted screen-caption">{settingsText(account.settings)} · {stamp(account.opened).slice(0,5)} 开</p>
      <dl className="stats">{figureStats(account).map(stat=><div className="slab" key={stat.label}>
        <dt>{stat.label}</dt><dd data-tone={stat.tone}>{stat.value}</dd>{stat.note&&<dd className="stat-note">{stat.note}</dd>}</div>)}</dl>
      <BookChart account={account}/>
      <h4 className="book-head">持仓 <small>{account.holdings.length} / {account.settings.names} 只 · 现金 {money(account.cash,0)}</small></h4>
      {account.holdings.length>0&&<div className="screen-table" tabIndex={0} role="region" aria-label="持仓"><table>
        <thead><tr><th scope="col">股票</th><th scope="col">股数</th><th scope="col">成本</th><th scope="col">收盘</th><th scope="col">浮动</th><th scope="col">市值</th><th scope="col">买入</th><th scope="col">已持有</th></tr></thead>
        <tbody>{account.holdings.map(h=>{const move=(h.last/h.cost-1)*100;return <tr key={h.code} data-symbol={h.code}>
          <th scope="row"><StockName symbol={h.code} name={h.name} open={quote}/>{!h.traded&&<em className="screen-new">当日无成交</em>}<small>{h.code.slice(0,6)}</small></th>
          <td>{shares(h.shares)}</td><td>{h.cost.toFixed(3)}</td><td>{h.last.toFixed(2)}</td><td data-tone={toneOf(move)}>{signed(move)}</td><td>{money(h.shares*h.last,0)}</td><td>{short(h.bought)}</td><td>{h.held} 日</td></tr>})}</tbody>
      </table></div>}
      {waiting.length>0&&<><h4 className="book-head">待成交 <small>{waiting.length} 笔 · 下一交易日开盘</small></h4>
        <div className="screen-table" tabIndex={0} role="region" aria-label="待成交"><table>
          <thead><tr><th scope="col">股票</th><th scope="col">方向</th><th scope="col">原因</th><th scope="col">决定于</th><th scope="col">预算</th><th scope="col">状态</th></tr></thead>
          <tbody>{waiting.map(o=><tr key={o.id} data-symbol={o.code}>
            <th scope="row"><StockName symbol={o.code} name={o.name} open={quote}/><small>{o.code.slice(0,6)}</small></th>
            <td>{o.side==='buy'?'买入':'卖出'}</td><td>{reasonText(o.reason)}</td><td>{short(o.decided)} 收盘</td><td>{o.budget===undefined?'—':money(o.budget,0)}</td><td>{orderText(o)}</td></tr>)}</tbody>
        </table></div></>}
      {account.trades&&<><h4 className="book-head">成交记录 <small>{trades.length} 笔</small></h4>
        {trades.length>0&&<Some rows={trades} most={shownAtFirst} unit="笔">{rows=><div className="screen-table" tabIndex={0} role="region" aria-label="成交记录"><table>
          <thead><tr><th scope="col">股票</th><th scope="col">成交日</th><th scope="col">方向</th><th scope="col">价格</th><th scope="col">股数</th><th scope="col">金额</th><th scope="col">费用</th><th scope="col">原因</th></tr></thead>
          <tbody>{rows.map(t=><tr key={t.order} data-symbol={t.code}>
            <th scope="row"><StockName symbol={t.code} name={t.name} open={quote}/><small>{t.code.slice(0,6)}</small></th>
            <td>{short(t.session)} 开盘</td><td>{t.side==='buy'?'买入':'卖出'}</td><td>{t.price.toFixed(2)}</td><td>{shares(t.shares)}</td><td>{money(t.amount,0)}</td>
            <td>{money(t.commission+t.stamp+t.transfer+t.slippage)}</td><td>{reasonText(t.reason)}<small>{short(t.decided)} 收盘决定</small></td></tr>)}</tbody>
        </table></div>}</Some>}</>}
      {account.lists&&<><h4 className="book-head">每日名单 {account.lists.length>0&&<small>近 {account.lists.length} 个交易日</small>}</h4>
        {account.lists.length>0&&<Some rows={account.lists} most={listsAtFirst} unit="个交易日">{rows=><ol className="book-lists">{rows.map(list=><li key={list.session}>
          <time dateTime={list.session}>{short(list.session)}</time>
          <span className="book-picks">{list.late&&<em>记录晚于次日 09:15，未下单</em>}{list.ruleChanged&&<em>策略条件有改动</em>}
            {list.stocks.length?list.stocks.map(pick=><span key={pick.code} data-pick={pick.state??'none'}><StockName symbol={pick.code} name={pick.name} open={quote}/><small>{pickText(pick)}</small></span>)
              :<small>名单为空</small>}</span>
        </li>)}</ol>}</Some>}</>}
    </div>}
  </article>
}

/** The owner's books: one paper account to a strategy, with what the rules did in it. The page reports; it concludes nothing. */
export function Book({quote}:{quote?:OpenQuote}){
  const [client]=useState(createBookClient)
  const [books,setBooks]=useState<Books>(), [whole,setWhole]=useState<Record<string,BookAccount>>({}), [note,setNote]=useState('')
  const stop=useRef<AbortController>()
  useEffect(()=>{
    const controller=new AbortController()
    stop.current=controller
    const record=(now:Books)=>{
      // Each account's own record carries its trades and lists; one that cannot be read just now keeps what the list said of it.
      for(const {id} of now.accounts)void client.one(id,controller.signal).then(account=>setWhole(old=>({...old,[id]:account})),()=>{})
    }
    const read=()=>{void client.read(controller.signal).then(now=>{setBooks(now);setNote('');record(now)}).catch(error=>{if(!controller.signal.aborted)setNote(said(error))})}
    read()
    const off=onBooks(now=>{setBooks(now);record(now)})
    // A session is settled some while after its close, while the page may be open.
    const timer=setInterval(()=>{if(!document.hidden)read()},refreshEvery)
    return ()=>{controller.abort();off();clearInterval(timer)}
  },[client])
  const close=async(id:string)=>{try{await client.close(id,stop.current?.signal);return undefined}catch(error){return stop.current?.signal.aborted?undefined:said(error)}}
  const accounts=books?inOrder(books.accounts):[]
  return <>
    {!!accounts.length&&<div className="screen-top"><h3 className="screen-head">我的模拟持仓 <small>{accounts.filter(a=>!a.closed).length} 个在运行</small></h3></div>}
    {note&&<p role="status" className="watch-note">{note}</p>}
    {!books?!note&&<Loading label="正在读取模拟持仓…"/>:!accounts.length?<p className="muted">还没有模拟持仓。</p>:
      // The whole record takes the summary's place once it is read, unless the summary has moved on since.
      accounts.map((account,i)=>{const full=whole[account.id];return <Account key={account.id} first={i===0&&!account.closed} quote={quote} close={close}
        account={full&&full.marks.length>=account.marks.length?{...full,closed:account.closed,closedWhy:account.closedWhy,frozen:account.frozen,waiting:account.waiting}:account}/>})}
  </>
}

/** On a strategy that runs every day: the way to its book, or the settings to open one with. They are set once. */
export function BookStart({item,books,go,changed}:{item:SavedScreen;books:Books;/** Leads to the page of the books. */go:()=>void;changed:(books:Books)=>void}){
  const [client]=useState(createBookClient)
  const [draft,setDraft]=useState<SettingsDraft>(), [busy,setBusy]=useState(false), [note,setNote]=useState('')
  const has=bookOf(books,item.id)
  if(has)return <div className="book-start"><span className="muted">模拟持仓运行中 · {stamp(has.opened).slice(0,5)} 开</span><button type="button" className="subtle" onClick={go}>看模拟持仓</button></div>
  if(!draft)return <div className="book-start"><button type="button" onClick={()=>{setDraft(draftOf(books.defaults));setNote('')}}>开模拟持仓</button></div>
  const set=(key:keyof SettingsDraft)=>(event:React.ChangeEvent<HTMLInputElement>)=>setDraft({...draft,[key]:event.currentTarget.value})
  async function open(){
    const settings=typedSettings(draft as SettingsDraft)
    if(typeof settings==='string')return setNote(settings)
    setBusy(true);setNote('')
    try{changed(await client.open(item.id,settings));setDraft(undefined)}
    catch(error){setNote(said(error))}
    finally{setBusy(false)}
  }
  return <form className="book-start" aria-label={item.name+' 的模拟持仓设置'} aria-busy={busy} onSubmit={event=>{event.preventDefault();void open()}}>
    <div className="book-settings">
      <label><span>本金（元）</span><input inputMode="decimal" value={draft.capital} maxLength={13} disabled={busy} onChange={set('capital')}/></label>
      <label><span>最多持有（只）</span><input inputMode="numeric" value={draft.names} maxLength={2} disabled={busy} onChange={set('names')}/></label>
      <label><span>持有期限（交易日）</span><input inputMode="numeric" placeholder="不限" value={draft.hold} maxLength={3} disabled={busy} onChange={set('hold')}/></label>
      <label><span>止损（收盘低于成本 %）</span><input inputMode="decimal" placeholder="不用" value={draft.stop} maxLength={5} disabled={busy} onChange={set('stop')}/></label>
      <label><span>高点回撤（低于持有期最高收盘 %）</span><input inputMode="decimal" placeholder="不用" value={draft.trail} maxLength={5} disabled={busy} onChange={set('trail')}/></label>
      <label className="book-check"><input type="checkbox" checked={draft.leave} disabled={busy} onChange={event=>setDraft({...draft,leave:event.currentTarget.checked})}/>不再符合策略时卖出</label>
    </div>
    <div className="screen-acts"><button type="submit" data-primary disabled={busy}>{busy?'正在开模拟持仓…':'开模拟持仓'}</button>
      {!busy&&<button type="button" onClick={()=>{setDraft(undefined);setNote('')}}>取消</button>}</div>
    {note&&<p role="alert" className="watch-note">{note}</p>}
  </form>
}
