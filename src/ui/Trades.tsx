import React,{useEffect,useRef,useState} from 'react'
import {Loading} from './Loading'
import {createTradeClient,dayText,draftOf,emptyDraft,gainText,money,price,problemText,sideText,todayField,tradeStats,typedTrade,TradeRefusal,
  type Review,type TradeDraft,type TradeInput,type TradeMatch,type TradeRow,type Trades as Record} from './trade-api'

const shownAtFirst=20
const said=(error:unknown)=>error instanceof Error?error.message:'DSH 未确认这次操作。'

/** A table that shows its first rows and the rest when asked. */
function Some<T>({rows,unit,children}:{rows:readonly T[];unit:string;children:(rows:readonly T[])=>React.ReactNode}){
  const [all,setAll]=useState(false)
  return <>{children(all?rows:rows.slice(0,shownAtFirst))}
    {!all&&rows.length>shownAtFirst&&<button type="button" className="subtle" onClick={()=>setAll(true)}>显示全部 {rows.length} {unit}</button>}</>
}

/** One trade typed in, or one changed. A name that fits several stocks is chosen among them; a row that says what another says is kept when the owner says it is a second one. */
export function TradeForm({row,save,close}:{/** The row being changed; none for a new one. */row?:TradeRow;save:(trade:TradeInput,again:boolean)=>Promise<void>;close:()=>void}){
  const [draft,setDraft]=useState<TradeDraft>(()=>row?draftOf(row):emptyDraft())
  const [busy,setBusy]=useState(false), [note,setNote]=useState(''), [matches,setMatches]=useState<readonly TradeMatch[]>([]), [twice,setTwice]=useState(false)
  const set=(key:keyof TradeDraft)=>(event:React.ChangeEvent<HTMLInputElement>)=>{setDraft({...draft,[key]:event.currentTarget.value});setTwice(false);if(key==='stock')setMatches([])}
  async function keep(stock?:string,again=false){
    const trade=typedTrade(stock?{...draft,stock}:draft)
    if(typeof trade==='string')return setNote(trade)
    setBusy(true);setNote('')
    try{await save(trade,again)}
    catch(error){
      setNote(said(error))
      setMatches(error instanceof TradeRefusal?error.matches:[])
      setTwice(error instanceof TradeRefusal&&error.code==='TRADE_DUPLICATE')
      if(stock)setDraft({...draft,stock})
    }finally{setBusy(false)}
  }
  return <form className="trade-form" aria-label={row?'修改这一笔':'记一笔交易'} aria-busy={busy} onSubmit={event=>{event.preventDefault();void keep()}}>
    <div className="trade-fields">
      <label><span>成交日期</span><input type="date" value={draft.date} max={todayField()} disabled={busy} onChange={set('date')}/></label>
      <label><span>股票</span><input placeholder="名称或代码" value={row&&draft.stock===row.code?row.name:draft.stock} maxLength={40} disabled={busy} onChange={set('stock')}/></label>
      <fieldset className="trade-side" disabled={busy}><legend>方向</legend>
        {(['buy','sell'] as const).map(side=><label key={side}><input type="radio" name="trade-side" checked={draft.side===side} onChange={()=>{setDraft({...draft,side});setTwice(false)}}/>{sideText(side)}</label>)}</fieldset>
      <label><span>价格（元）</span><input inputMode="decimal" value={draft.price} maxLength={12} disabled={busy} onChange={set('price')}/></label>
      <label><span>股数</span><input inputMode="numeric" value={draft.shares} maxLength={12} disabled={busy} onChange={set('shares')}/></label>
      <label><span>费用（元）</span><input inputMode="decimal" placeholder="选填" value={draft.fees} maxLength={12} disabled={busy} onChange={set('fees')}/></label>
      <label className="trade-why"><span>备注</span><input placeholder="选填：为什么买，为什么卖" value={draft.note} maxLength={300} disabled={busy} onChange={set('note')}/></label>
    </div>
    <div className="screen-acts"><button type="submit" data-primary disabled={busy}>{busy?'正在保存…':'保存'}</button>
      {twice&&!busy&&<button type="button" onClick={()=>void keep(undefined,true)}>是另一笔，仍然保存</button>}
      {!busy&&<button type="button" onClick={close}>取消</button>}</div>
    {note&&<p role="alert" className="watch-note">{note}</p>}
    {matches.length>0&&<div className="screen-acts" role="group" aria-label="符合的股票">{matches.map(match=>
      <button type="button" key={match.symbol} disabled={busy} onClick={()=>void keep(match.symbol)}>{match.name} {match.symbol.slice(0,6)}</button>)}</div>}
  </form>
}

/** The trades the owner really made, as they entered them, with what the rows alone say. The page reports what was done; it concludes nothing. */
export function Trades(){
  const [client]=useState(createTradeClient)
  const [record,setRecord]=useState<Record>(), [note,setNote]=useState('')
  // The form: a new trade, or the row being changed.
  const [editing,setEditing]=useState<'new'|number>(), [removing,setRemoving]=useState<number>(), [busy,setBusy]=useState<number>()
  const [reviewing,setReviewing]=useState(false), [review,setReview]=useState<Review>()
  const stop=useRef<AbortController>()
  useEffect(()=>{
    const controller=new AbortController()
    stop.current=controller
    void client.read(controller.signal).then(setRecord).catch(error=>{if(!controller.signal.aborted)setNote(said(error))})
    return ()=>controller.abort()
  },[client])
  const changed=(now:Record)=>{setRecord(now);setReview(undefined);setNote('')}
  async function save(trade:TradeInput,again:boolean){
    changed(typeof editing==='number'?await client.edit(editing,trade,stop.current?.signal):await client.add(trade,again,stop.current?.signal))
    setEditing(undefined)
  }
  async function remove(id:number){
    setBusy(id);setNote('')
    try{changed(await client.remove(id,stop.current?.signal))}
    catch(error){if(!stop.current?.signal.aborted)setNote(said(error))}
    finally{setBusy(undefined);setRemoving(undefined)}
  }
  // The one thing that sends the trades anywhere, and only at this press.
  async function analyse(){
    setReviewing(true);setNote('');setReview(undefined)
    try{setReview(await client.review(stop.current?.signal))}
    catch(error){if(!stop.current?.signal.aborted)setNote(said(error))}
    finally{setReviewing(false)}
  }
  const rows=record?[...record.rows].reverse():[]
  const years=new Set(rows.map(row=>row.date.slice(0,4))).size>1, on=(date:string)=>dayText(date,years)
  const changing=typeof editing==='number'?record?.rows.find(row=>row.id===editing):undefined
  return <div className="trades">
    <div className="screen-top"><h3 className="screen-head">我的交易 <small>{record?record.rows.length+' 笔 · ':''}保存在这台电脑上</small></h3>
      {record&&<span className="screen-acts">{editing===undefined&&<button type="button" onClick={()=>setEditing('new')}>记一笔</button>}
        <button type="button" data-primary disabled={reviewing||!record.rows.length} onClick={()=>void analyse()}>{reviewing?'正在分析…':'分析'}</button></span>}</div>
    {note&&<p role="status" className="watch-note">{note}</p>}
    {/* Where the review goes. What the service will answer is not settled, so an answer has no drawing yet. */}
    {review&&<section className="trade-review" aria-label="分析" data-open={review.open}><strong>{review.open?'分析已返回':'暂未开通'}</strong></section>}
    {editing!==undefined&&(editing==='new'||changing)&&<TradeForm key={editing} row={changing} save={save} close={()=>setEditing(undefined)}/>}
    {!record?!note&&<Loading label="正在读取交易记录…"/>:!rows.length?editing===undefined&&<p className="muted">还没有交易记录。</p>:<div className="trade-figures">
      <dl className="stats">{tradeStats(record.figures).map(stat=><div className="slab" key={stat.label}>
        <dt>{stat.label}</dt><dd data-tone={stat.tone}>{stat.value}</dd>{stat.note&&<dd className="stat-note">{stat.note}</dd>}</div>)}</dl>
      <h4 className="book-head">持仓 <small>{record.held.length} 只</small></h4>
      {record.held.length>0&&<div className="screen-table" tabIndex={0} role="region" aria-label="持仓"><table>
        <thead><tr><th scope="col">股票</th><th scope="col">股数</th><th scope="col">每股成本</th><th scope="col">成本</th><th scope="col">最早买入</th></tr></thead>
        <tbody>{record.held.map(h=><tr key={h.code} data-symbol={h.code}>
          <th scope="row">{h.name}<small>{h.code.slice(0,6)}</small></th><td>{h.shares}</td><td>{h.each.toFixed(3)}</td><td>{money(h.cost)}</td><td>{on(h.since)}</td></tr>)}</tbody>
      </table></div>}
      <h4 className="book-head">已平仓 <small>{record.closed.length} 笔</small></h4>
      {record.closed.length>0&&<Some rows={[...record.closed].reverse()} unit="笔">{shown=><div className="screen-table" tabIndex={0} role="region" aria-label="已平仓"><table>
        <thead><tr><th scope="col">股票</th><th scope="col">买入</th><th scope="col">卖出</th><th scope="col">股数</th><th scope="col">持有</th><th scope="col">盈亏（元）</th><th scope="col">盈亏</th></tr></thead>
        <tbody>{shown.map(c=>{const gain=gainText(c);return <tr key={c.buy+'-'+c.sell} data-symbol={c.code}>
          <th scope="row">{c.name}<small>{c.code.slice(0,6)}</small></th><td>{on(c.bought)}<small>{price(c.buyPrice)}</small></td><td>{on(c.sold)}<small>{price(c.sellPrice)}</small></td>
          <td>{c.shares}</td><td>{c.days} 天</td><td data-tone={gain.tone}>{gain.money}</td><td data-tone={gain.tone}>{gain.pct}</td></tr>})}</tbody>
      </table></div>}</Some>}
      <h4 className="book-head">全部记录 <small>{rows.length} 笔</small></h4>
      <Some rows={rows} unit="笔">{shown=><div className="screen-table" tabIndex={0} role="region" aria-label="全部记录"><table>
        <thead><tr><th scope="col">股票</th><th scope="col">日期</th><th scope="col">方向</th><th scope="col">价格</th><th scope="col">股数</th><th scope="col">金额</th><th scope="col">费用</th><th scope="col" className="trade-note">备注</th><th scope="col"><span className="sr-only">操作</span></th></tr></thead>
        <tbody>{shown.map(row=><tr key={row.id} data-trade={row.id} data-flagged={row.problems?true:undefined} aria-busy={busy===row.id}>
          <th scope="row">{row.name}<small>{row.code.slice(0,6)}</small>
            {row.problems?.map((problem,i)=><em className="trade-flag" key={i}>{problemText(problem,row)}</em>)}</th>
          <td>{on(row.date)}</td><td data-side={row.side}>{sideText(row.side)}</td><td>{price(row.price)}</td><td>{row.shares}</td><td>{money(row.price*row.shares)}</td>
          <td>{row.fees?money(row.fees):'—'}</td><td className="trade-note">{row.note??''}</td>
          <td className="trade-acts">{removing===row.id?<><button type="button" disabled={busy===row.id} onClick={()=>void remove(row.id)}>确定删除</button><button type="button" onClick={()=>setRemoving(undefined)}>取消</button></>
            :<><button type="button" onClick={()=>{setEditing(row.id);setRemoving(undefined)}}>修改</button><button type="button" onClick={()=>setRemoving(row.id)}>删除</button></>}</td></tr>)}</tbody>
      </table></div>}</Some>
    </div>}
  </div>
}
