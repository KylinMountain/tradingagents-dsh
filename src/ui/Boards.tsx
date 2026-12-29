import {Heatmap} from './Heatmap'
import {spotLabel,useSpot} from './useSpot'
import React,{useEffect,useRef,useState} from 'react'
import {boardSizes,boardSorts,createBoardClient,findMembers,kindWord,liveBoards,liveMembers,signedPct,signedYi,sortBoards,studyRequest,tone,
  type Member,type Board,type BoardList,type BoardMembers,type BoardSort} from './board-api'
import {createWatchClient} from './watch-api'
import {watchlistChanged} from './useMovers'
import {Loading} from './Loading'
import {StockName,type OpenQuote} from './Quote'
import {BoardTrend} from './BoardTrend'
import {quotable} from './quote-api'

const shownAtFirst=60

/**
 * The boards of the day, and a board's members. These are statistics of what
 * the market did: nothing here says what to buy or what comes next. Studying
 * a member is a message to the conversation, like any other request.
 */
export function Boards({ask,quote}:{ask?:(text:string)=>void;quote?:OpenQuote}){
  const [client]=useState(createBoardClient)
  const [watch]=useState(createWatchClient)
  const [list,setList]=useState<BoardList|null>()
  const [note,setNote]=useState('')
  const [by,setBy]=useState<BoardSort>('day')
  const [filter,setFilter]=useState('')
  const [all,setAll]=useState(false)
  const [picked,setPicked]=useState<string>()
  const [members,setMembers]=useState<BoardMembers|null>()
  const [watched,setWatched]=useState<Record<string,string>>({})
  useEffect(()=>{
    const controller=new AbortController()
    void client.boards(controller.signal).then(setList)
      .catch(error=>{if(!controller.signal.aborted)setNote(error instanceof Error?error.message:'暂时读不到板块数据。')})
    return ()=>controller.abort()
  },[client])
  useEffect(()=>{
    if(!picked)return
    const controller=new AbortController()
    setMembers(undefined);setNote('')
    void client.members(picked,controller.signal).then(setMembers)
      .catch(error=>{if(!controller.signal.aborted)setNote(error instanceof Error?error.message:'暂时读不到板块数据。')})
    return ()=>controller.abort()
  },[client,picked])
  const [map,setMap]=useState(true)
  const [childPage,setChildPage]=useState(0)
  const [search,setSearch]=useState(''),[selected,select]=useState('')
  const sectors=useSpot('boards','',!picked)
  const quotes=useSpot('members',picked,!!picked)
  const boardPrices=new Map(sectors.filter(s=>s.board_kind===list?.kind).map(s=>[s.board,s]))
  const boards=liveBoards(list?.boards??[],[...boardPrices.values()])
  const sorted=sortBoards(boards,by,filter)
  // A board without a live row has no turnover today; it does not decide how the others are measured.
  const size=boardSizes(boardPrices.size?boards.filter(b=>boardPrices.has(b.name)):boards)
  const live=!!quotes.length
  const prices=new Map(quotes.map(q=>[q.ts_code,q]))
  const stocks=liveMembers(members?.members??[],quotes)
  const metric=(m:Member)=>by==='day'?m.pct:by==='flow'?m.mainNet5:by==='ret5'?m.ret5:m.ret20
  const filtered=findMembers(stocks,search)
    .sort((a,b)=>(metric(b)??-Infinity)-(metric(a)??-Infinity))
  const chosen=filtered.find(m=>m.symbol===selected)
  const actionsBar=useRef<HTMLDivElement>(null)
  useEffect(()=>{if(selected)actionsBar.current?.scrollIntoView({block:'nearest'})},[selected])
  const stamp=(picked?quotes:[...boardPrices.values()]).map(q=>q.trade_time).sort().at(-1)
  const enter=(name:string)=>{setSearch('');select('');setChildPage(0);setPicked(name)}
  const order:BoardSort[]=['day','ret5','ret20','flow']
  const toolbar=<div className="board-bar">
    <div role="group" aria-label="指标">{[...boardSorts].sort((a,b)=>order.indexOf(a.id)-order.indexOf(b.id)).map(s=>
      <button key={s.id} type="button" aria-pressed={by===s.id} onClick={()=>{setBy(s.id);setChildPage(0)}}>{s.id==='flow'?'主力 5 日':s.label}</button>)}</div>
    <label><span className="sr-only">筛选名称或代码</span><input value={picked?search:filter} placeholder={picked?'搜索个股或代码':'搜索板块'} maxLength={40}
      onChange={e=>{if(picked){setSearch(e.target.value);setChildPage(0);select('')}else setFilter(e.target.value)}}/></label>
    <div role="group" aria-label="视图">{['热力图','列表'].map((v,i)=><button key={v} type="button" aria-pressed={map===(i===0)} onClick={()=>setMap(!i)}>{v}</button>)}</div>
  </div>
  const caption=(day:string)=><p className="muted brief-note">{stamp&&by==='day'?spotLabel(stamp):day+' 收盘'}
    {' · '}{picked?filtered.length+' 只个股':sorted.length+' 个'+kindWord(list?.kind??'industry')}
    {stamp&&!map&&(by==='day'?' · 其余指标截至 '+day+' 收盘':' · 当日行情 '+spotLabel(stamp))}
    {list?.asOf&&!picked?' · 成分截至 '+list.asOf:''}</p>
  async function addWatch(symbol:string){
    setWatched(w=>({...w,[symbol]:'正在加入…'}))
    try{
      await watch.act({action:'watch',symbol})
      watchlistChanged()
      setWatched(w=>({...w,[symbol]:'已加入自选'}))
    }catch(error){setWatched(w=>({...w,[symbol]:error instanceof Error?error.message:'没能加入'}))}
  }
  const actions=(m:Member)=><span className="board-actions">
    {ask&&<button type="button" onClick={()=>ask(studyRequest(m))}>研究</button>}
    {watched[m.symbol]?<small role="status">{watched[m.symbol]}</small>:<button type="button" onClick={()=>void addWatch(m.symbol)}>加自选</button>}
  </span>
  if(picked){
    return <>
      <p className="board-back"><button type="button" className="subtle" onClick={()=>{setPicked(undefined);setMembers(undefined);setNote('')}}>← 全部板块</button></p>
      <h3 className="board-title">{picked}</h3>
      <BoardTrend key={picked} board={picked}/>
      {note&&<p role="status" className="watch-note">{note}</p>}
      {members===undefined?!note&&<Loading label="正在读取成员…" rows={6}/>:!members?<p className="muted">这个板块今天没有统计。</p>:<>
        {caption(members.date)}{toolbar}
        {!filtered.length?<p className="muted">没有符合条件的个股。</p>:map?<>
          <div ref={actionsBar} className="stock-pick" aria-live="polite">{chosen?<><strong><StockName symbol={chosen.symbol} name={chosen.name} open={quote}/></strong><small>{chosen.symbol}</small>
            {prices.has(chosen.symbol)&&<b>{prices.get(chosen.symbol)!.price.toFixed(2)} 元</b>}
            <span>当日 {signedPct(chosen.pct)}</span>{live&&<small>{by==='day'?members.date+' 收盘统计':stamp&&spotLabel(stamp)}</small>}<span>5 日 {signedPct(chosen.ret5)}</span><span>20 日 {signedPct(chosen.ret20)}</span>
            {actions(chosen)}</>:<small>点选下方个股</small>}</div>
          <Heatmap stock metric={by} area={live?'当日成交额':'近 5 日主力净额绝对值'} page={childPage} setPage={n=>{setChildPage(n);select('')}}
            selected={selected} open={(id,tile)=>{
              select(id)
              const stock=filtered.find(m=>m.symbol===id)
              if(quote&&stock&&quotable(id))quote({symbol:id,name:stock.name},tile)
            }} items={filtered.map(m=>{
              const q=prices.get(m.symbol)
              return {id:m.symbol,name:m.name,value:metric(m),weight:Math.max(.001,live?q?.amount_yi??0:Math.abs(m.mainNet5??0)),
                note:m.symbol.slice(0,6)+(q?' · '+q.price.toFixed(2)+' 元':'')}
            }).sort((a,b)=>b.weight-a.weight)}/>
        </>:
        <div className="board-table" role="table" data-members aria-label={picked+' 成员'}>
          <div role="row" className="board-head"><span role="columnheader">股票</span><span role="columnheader">当日</span>
            <span role="columnheader">5 日</span><span role="columnheader">{members.sessions??20} 日</span><span role="columnheader">主力 5 日</span></div>
          {filtered.map(m=><div role="row" className="board-member" key={m.symbol} data-symbol={m.symbol}>
            <span role="cell" className="board-name"><strong><StockName symbol={m.symbol} name={m.name} open={quote}/></strong><small>{m.symbol.slice(0,6)}{m.rank20?' · 第 '+m.rank20:''}
              {m.pe!==undefined?' · PE '+m.pe.toFixed(1):''}{m.pb!==undefined?' · PB '+m.pb.toFixed(2):''}</small></span>
            <span role="cell" data-tone={tone(m.pct)}>{signedPct(m.pct)}</span>
            <span role="cell" data-tone={tone(m.ret5)}>{signedPct(m.ret5)}</span>
            <span role="cell" data-tone={tone(m.ret20)}>{signedPct(m.ret20)}</span>
            <span role="cell" data-tone={tone(m.mainNet5)}>{signedYi(m.mainNet5)}</span>
            <span role="cell">{actions(m)}</span>
          </div>)}
        </div>}
      </>}
    </>
  }
  return <>
    {note&&<p role="status" className="watch-note">{note}</p>}
    {list===undefined?!note&&<Loading label="正在读取板块…" rows={8}/>:!list||!list.boards.length?<p className="muted">今天还没有板块统计。</p>:<>
      {caption(list.date)}{toolbar}
      {map?!!sorted.length&&<Heatmap stock={false} metric={by} area={size.area} open={enter}
        items={sorted.map(b=>({id:b.name,name:b.name,weight:size.weight(b),
          value:by==='day'?b.medianPct:by==='flow'?b.mainNet5:by==='ret5'?b.median5:b.median20,
          note:(b.amount===undefined?'':'成交 '+(b.amount<10?b.amount.toFixed(1):b.amount.toFixed(0))+' 亿 · ')+b.count+' 只'+(b.upPct!==undefined&&by==='day'?' · 上涨 '+b.upPct.toFixed(0)+'%':'')})).sort((a,b)=>b.weight-a.weight)}/>:
      <div className="board-table" role="table" aria-label="板块">
        <div role="row" className="board-head"><span role="columnheader">{kindWord(list.kind)}</span><span role="columnheader">当日</span>
          <span role="columnheader">5 日</span><span role="columnheader">{list.sessions??20} 日</span><span role="columnheader">主力 5 日</span></div>
        {(all||filter.trim()?sorted:sorted.slice(0,shownAtFirst)).map(b=><BoardRow key={b.name} board={b} open={()=>enter(b.name)}/>)}
      </div>}
      {!sorted.length&&<p className="muted">没有名称包含「{filter.trim()}」的{kindWord(list.kind)}。</p>}
      {!map&&!all&&!filter.trim()&&sorted.length>shownAtFirst&&
        <p><button type="button" className="subtle" onClick={()=>setAll(true)}>显示全部 {sorted.length} 个</button></p>}
    </>}
  </>
}

function BoardRow({board:b,open}:{board:Board;open:()=>void}){
  return <button type="button" role="row" className="board-row" data-board={b.name} onClick={open}>
    <span role="cell" className="board-name"><strong>{b.name}</strong><small>{b.count} 只{b.upPct!==undefined?' · 上涨 '+b.upPct.toFixed(0)+'%':''}
      {b.upBig?' · '+b.upBig+' 只涨超 9.8%':''}{b.mainTopName&&b.mainTop!==undefined?' · 净额最大 '+b.mainTopName+' '+signedYi(b.mainTop):''}</small></span>
    <span role="cell" data-tone={tone(b.medianPct)}>{signedPct(b.medianPct)}</span>
    <span role="cell" data-tone={tone(b.median5)}>{signedPct(b.median5)}</span>
    <span role="cell" data-tone={tone(b.median20)}>{signedPct(b.median20)}</span>
    <span role="cell" data-tone={tone(b.mainNet5)}>{signedYi(b.mainNet5)}</span>
  </button>
}
