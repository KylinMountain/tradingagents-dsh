import React,{useEffect,useMemo,useState} from 'react'
import {basisNote,boardSorts,createBoardClient,kindWord,signedPct,signedYi,sortBoards,studyRequest,tone,
  type Board,type BoardList,type BoardMembers,type BoardSort} from './board-api'
import {createWatchClient} from './watch-api'
import {Loading} from './Loading'

const shownAtFirst=60

/**
 * The boards of the day, and a board's members. These are statistics of what
 * the market did: nothing here says what to buy or what comes next. Studying
 * a member is a message to the conversation, like any other request.
 */
export function Boards({ask}:{ask?:(text:string)=>void}){
  const [client]=useState(createBoardClient)
  const [watch]=useState(createWatchClient)
  const [list,setList]=useState<BoardList|null>()
  const [note,setNote]=useState('')
  const [by,setBy]=useState<BoardSort>('ret20')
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
  const sorted=useMemo(()=>list?sortBoards(list.boards,by,filter):[],[list,by,filter])
  async function addWatch(symbol:string){
    setWatched(w=>({...w,[symbol]:'正在加入…'}))
    try{
      await watch.act({action:'watch',symbol})
      setWatched(w=>({...w,[symbol]:'已加入自选'}))
    }catch(error){setWatched(w=>({...w,[symbol]:error instanceof Error?error.message:'没能加入'}))}
  }
  if(picked){
    const word=members?kindWord(members.kind):'板块'
    return <>
      <p className="board-back"><button type="button" className="subtle" onClick={()=>{setPicked(undefined);setMembers(undefined);setNote('')}}>← 全部板块</button></p>
      <h3 className="board-title">{picked}</h3>
      {note&&<p role="status" className="watch-note">{note}</p>}
      {members===undefined?!note&&<Loading label="正在读取成员…" rows={6}/>:!members?<p className="muted">这个板块今天没有统计。</p>:<>
        <p className="muted brief-note">{basisNote(members)}这个{word}当日成交 {members.members.length} 只，按近 {members.sessions??20} 个交易日涨幅排列。这是已发生行情的统计，不是买卖建议。</p>
        <div className="board-table" role="table" data-members aria-label={picked+' 成员'}>
          <div role="row" className="board-head"><span role="columnheader">股票</span><span role="columnheader">当日</span>
            <span role="columnheader">5 日</span><span role="columnheader">{members.sessions??20} 日</span><span role="columnheader">主力 5 日</span></div>
          {members.members.map(m=><div role="row" className="board-member" key={m.symbol} data-symbol={m.symbol}>
            <span role="cell" className="board-name"><strong>{m.name}</strong><small>{m.symbol.slice(0,6)}{m.rank20?' · 第 '+m.rank20:''}
              {m.pe!==undefined?' · PE '+m.pe.toFixed(1):''}{m.pb!==undefined?' · PB '+m.pb.toFixed(2):''}</small></span>
            <span role="cell" data-tone={tone(m.pct)}>{signedPct(m.pct)}</span>
            <span role="cell" data-tone={tone(m.ret5)}>{signedPct(m.ret5)}</span>
            <span role="cell" data-tone={tone(m.ret20)}>{signedPct(m.ret20)}</span>
            <span role="cell" data-tone={tone(m.mainNet5)}>{signedYi(m.mainNet5)}</span>
            <span role="cell" className="board-actions">
              {ask&&<button type="button" onClick={()=>ask(studyRequest(m))}>研究</button>}
              {watched[m.symbol]?<small role="status">{watched[m.symbol]}</small>
                :<button type="button" className="subtle" onClick={()=>void addWatch(m.symbol)}>加自选</button>}
            </span>
          </div>)}
        </div>
      </>}
    </>
  }
  return <>
    {note&&<p role="status" className="watch-note">{note}</p>}
    {list===undefined?!note&&<Loading label="正在读取板块…" rows={8}/>:!list||!list.boards.length?<p className="muted">今天还没有板块统计。</p>:<>
      <p className="muted brief-note">{basisNote(list)}共 {list.boards.length} 个{kindWord(list.kind)}，数字是成员涨跌的中位数和主力净额合计。这是已发生行情的统计，不是买卖建议。</p>
      <div className="board-bar">
        <div role="group" aria-label="排序">{boardSorts.map(s=>
          <button type="button" key={s.id} aria-pressed={by===s.id} onClick={()=>setBy(s.id)}>{s.label}</button>)}</div>
        <label><span className="sr-only">按名称筛选</span>
          <input value={filter} placeholder="筛选名称" maxLength={20} onChange={e=>setFilter(e.currentTarget.value)}/></label>
      </div>
      <div className="board-table" role="table" aria-label="板块">
        <div role="row" className="board-head"><span role="columnheader">{kindWord(list.kind)}</span><span role="columnheader">当日</span>
          <span role="columnheader">5 日</span><span role="columnheader">{list.sessions??20} 日</span><span role="columnheader">主力 5 日</span></div>
        {(all||filter.trim()?sorted:sorted.slice(0,shownAtFirst)).map(b=><BoardRow key={b.name} board={b} open={()=>setPicked(b.name)}/>)}
      </div>
      {!sorted.length&&<p className="muted">没有名称包含「{filter.trim()}」的{kindWord(list.kind)}。</p>}
      {!all&&!filter.trim()&&sorted.length>shownAtFirst&&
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
