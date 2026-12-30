import React, {useCallback,useEffect,useLayoutEffect,useRef,useState} from 'react'
import {DataManager} from './DataManager'
import {Sponsor,SponsorButton} from './Sponsor'
import {MarketBar} from './MarketBar'
import {ScreenAlert,useScreensWanted} from './ScreenAuto'
import {AutoAlert} from './WatchAuto'
import {useWatchlistWanted} from './useWatchAuto'
import {UpdateNotice} from './UpdateNotice'
import {terminalCss} from './terminal-css'
import {themeCss} from './theme-css'
import {deskCss} from './desk-css'
import {sheetCss} from './sheet-css'
import {quoteCss} from './quote-css'
import {screenCss} from './screen-css'
import {screenAsk} from './Screen'
import type {OpenQuote} from './Quote'
import type {QuoteSubject} from './quote-api'
import {Desk} from './Desk'
import {Bull} from './Bull'
import {isResearchSendKey} from './client-api'
import {abandonable,atWork,heldBack,localTurn,pendingConfirmation,progressLabel,settledTurn,unreadableHistory,unreadableStudy,unreadableStudyMessage,type Turn} from './conversation'
import {followAfterScroll,scrollPosition} from './conversation-scroll'
import {liveReplyFor,type ReplyPreview} from './reply-stream'
import {useConversation} from './useConversation'
import {useSeatStream} from './useSeatStream'
import {AgentSteps,AssistantTicker,SeatTicker,useAsked} from './SeatTicker'
import type {SeatLive} from './seat-stream'
import {DetailRail, ResearchCard, type Detail, type OpenDetail} from './Research'
import {Answer,useAnswerCards} from './Answer'
import {deskStudy} from './desk-model'
import {useGathered} from './useGathered'
import {useResearch} from './useResearch'
import type {TerminalHost,TerminalRun} from './terminal-model'

export type * from './terminal-model'

// The terminal's views. The conversation is one of them and stays mounted behind the others,
// so a study goes on and the reader's place is kept; the desk is the same conversation as a board
// of the newest study; the rest are pages with the whole width.
// The desk (个股终端) is not offered for now: it repeats much of the conversation. Listing it here brings it back.
type Page='market'|'watchlist'|'boards'|'screens'|'briefs'|'history'
type View='chat'|'desk'|Page|'settings'
const views:readonly {id:'chat'|'desk'|Page;name:string}[]=[
  {id:'chat',name:'研究'},{id:'market',name:'大盘'},{id:'boards',name:'板块'},{id:'screens',name:'选股'},{id:'briefs',name:'今日资讯'},{id:'watchlist',name:'自选股'},{id:'history',name:'历史研究'}]

const examples=['分析一下贵州茅台 600519','宁德时代 300750 的基本面怎么样','平安银行 000001 最近有什么风险']

function TurnView({host,turn,study,newest,rail,open,fresh,arrived,held,inBar,reveal,seats,onRetry,onRefresh,preview,work}:{
  host:TerminalHost;turn:Turn;study?:TerminalRun;newest:boolean;rail:Detail|null;open:OpenDetail;fresh:boolean;arrived:boolean;held:boolean;inBar:boolean;reveal:(node:HTMLElement)=>void
  seats:readonly SeatLive[];onRetry:()=>void;onRefresh:()=>void;preview:ReplyPreview|null;/** What the assistant does about it, above its answer. */work?:React.ReactNode
}){
  const [abandoning,setAbandoning]=useState(false)
  const [resuming,setResuming]=useState(false)
  const [resumeError,setResumeError]=useState('')
  const resumeVersion=!localTurn(turn)&&turn.status==='failed'?turn.resumeVersion:undefined
  const status=turn.status
  const hasRun=!!turn.runId
  const gathered=useGathered(host,turn)
  const cards=useAnswerCards(host,turn.requestId,hasRun||localTurn(turn)?undefined:turn.cards)
  const partial=liveReplyFor(turn,preview)
  const response=turn.reply??partial
  // Each thing is said once: the bar above the question box says what the assistant does about this message, and a study's card what the study does.
  const label=partial||inBar||gathered&&(status==='thinking'||status==='starting')?'':progressLabel(turn,preview,held)
  const unreadable=!localTurn(turn)&&unreadableStudy(turn)
  if(unreadableHistory(turn))return <section className="thread-turn" data-request-id={turn.requestId} data-conversation-run-id={turn.runId}>
    <p className="muted" role="status">{unreadableStudyMessage}</p>
  </section>
  return <section className="thread-turn" data-request-id={turn.requestId} data-conversation-run-id={turn.runId}>
    <div className="question-bubble"><small>你</small><p className="report">{turn.text}</p></div>
    {(response||label||turn.runId||gathered||cards||work)&&<section className="overview" data-run-id={turn.runId}>
      <div className="assistant"><b className="mark"><Bull size={22}/></b><div className="assistant-body">
        <div className="byline"><strong>TradingAgents-AShare</strong></div>
        {work}
        {(response||cards)&&<Answer text={response??''} study={hasRun?undefined:study} cards={cards} open={open} live={!turn.reply&&partial!==undefined}/>}
        {label&&(!hasRun||unreadable||status==='reconciliation_needed'||status==='failed')&&<p className="status-copy"
          role="status" data-submission-state={status} data-thinking={fresh&&status==='thinking'}>
          {label}{status==='refused'&&<button type="button" className="inline-control" onClick={onRetry}>重试发送</button>}
          {resumeVersion&&host.resume&&<><button type="button" className="inline-control" disabled={resuming||!fresh}
            onClick={async()=>{
              setResuming(true);setResumeError('')
              try{await host.resume!(turn.requestId,resumeVersion)}
              catch(error){
                const code=(error as {code?:string})?.code
                setResumeError(code==='RESEARCH_BUSY'?'请等当前研究结束后再继续。':code==='AUTHORIZED_MODEL_UNAVAILABLE'?
                  '请在 DSH 中确认模型可用。':code==='STUDY_MODEL_UNAVAILABLE'?'设置里选的研究模型在 DSH 里没有了，请到设置里重新选。':code==='STUDY_SETTINGS_UNREADABLE'?'设置没读到，请稍后再试。':'暂时无法确认续跑状态，请刷新后查看原任务。')
              }finally{setResuming(false);onRefresh()}
            }}>{resuming?'正在恢复…':'从失败处继续'}</button>{resumeError}</>}
          {host.abandon&&abandonable(turn)&&<button type="button" className="inline-control" disabled={abandoning}
            onClick={()=>{setAbandoning(true);void host.abandon!(turn.requestId).catch(()=>{}).finally(()=>{setAbandoning(false);onRefresh()})}}>放弃这次研究</button>}
        </p>}
        {(turn.runId||gathered)&&!unreadable&&<ResearchCard host={host} gathered={gathered} newest={newest} runId={turn.runId} status={status} rail={rail}
          open={open} fresh={fresh} arrived={arrived} reveal={reveal} seats={seats}/>}
      </div></div>
    </section>}
  </section>
}

export function TradingTerminal({host}: {host?:TerminalHost}) {
  const {rows,ready,error,send,refresh,forbidden,preview}=useConversation(host)
  const asked=useAsked(rows)
  const [question,setQuestion]=useState('')
  const [view,setView]=useState<View>('chat')
  const [rail,setRail]=useState<Detail|null>(null)
  // A stock's quote beside one of the pages. It belongs to the page it was opened from and leaves with it.
  const [quoted,setQuoted]=useState<QuoteSubject&{on:View}>()
  const [signingIn,setSigningIn]=useState(false)
  const [narrow,setNarrow]=useState(false)
  const [sponsoring,setSponsoring]=useState(false)
  // What was asked on the page of the screening rules is answered there: the last of it, by its words.
  const [screening,setScreening]=useState<string>()
  useWatchlistWanted(()=>setView('watchlist'))
  useScreensWanted(()=>setView('screens'))
  const [theme,setTheme]=useState<string|undefined>()
  const [firstVisible,setFirstVisible]=useState<string>()
  const [completed,setCompleted]=useState<Turn>()
  const activeTurns=useRef(new Set<string>())
  const shell=useRef<HTMLDivElement>(null)
  const railOpener=useRef<HTMLButtonElement|null>(null), quoteOpener=useRef<HTMLButtonElement|null>(null)
  const composer=useRef<HTMLTextAreaElement>(null), composing=useRef(false)
  // The mark above the pages leads to the list of the session's events itself, not only to the page that holds it:
  // the page may be open already, or may still be drawing, so the list is looked for until it is there.
  const toMovers=()=>{
    setView('market')
    let tries=0
    const find=()=>{
      const list=shell.current?.querySelector('[data-anchor="movers"]')
      if(list)list.scrollIntoView({block:'start'})
      else if(++tries<40)setTimeout(find,50)
    }
    setTimeout(find,0)
  }
  const transcript=useRef<HTMLDivElement>(null), body=useRef<HTMLDivElement>(null)
  const sticky=useRef(true), lastScroll=useRef<ReturnType<typeof scrollPosition>|null>(null)
  const expanded=useRef<{anchor:HTMLElement;offset:number}|null>(null)

  function setFollowing(node:HTMLElement,value:boolean){
    sticky.current=value
    node.dataset.following=String(value)
  }

  useEffect(()=>{
    const node=shell.current
    if(!node)return
    const measure=()=>setNarrow(node.clientWidth<850)
    const resize=new ResizeObserver(measure);resize.observe(node);measure()
    const readTheme=()=>{
      if(document.documentElement.hasAttribute('data-ds-theme-source')){setTheme(document.body.hasAttribute('data-ds-dark-theme')?'dark':'light');return}
      const parent=node.parentElement
      const value=parent?getComputedStyle(parent).colorScheme:'normal'
      setTheme(value==='light'||value==='dark'?value:undefined)
    }
    const mo=new MutationObserver(readTheme)
    for(let el=node.parentElement;el;el=el.parentElement)mo.observe(el,{attributes:true,attributeFilter:['class','style','data-ds-theme-source','data-ds-dark-theme']})
    readTheme()
    return ()=>{resize.disconnect();mo.disconnect()}
  },[])
  function closeRail(){
    setRail(null)
    window.requestAnimationFrame(()=>{const opener=railOpener.current;(opener?.isConnected?opener:composer.current)?.focus({preventScroll:true})})
  }
  const open:OpenDetail=(detail,trigger)=>{
    if(rail?.kind==='quote'&&detail.kind==='quote'&&rail.symbol===detail.symbol||rail?.kind==='run'&&detail.kind==='run'&&rail.runId===detail.runId&&rail.stage===detail.stage&&rail.role===detail.role&&rail.evidenceId===detail.evidenceId){
      closeRail();return
    }
    railOpener.current=trigger
    setRail(detail)
  }
  // A report that has just come in: stop following the foot of the conversation and put its head at the top.
  // One jump, not a glide, so the follow rule sees a reader who has left the foot.
  const reveal=useCallback((target:HTMLElement)=>{
    const node=transcript.current
    if(!node||!node.clientHeight)return
    setFollowing(node,false)
    node.scrollTop=Math.max(0,node.scrollTop+target.getBoundingClientRect().top-node.getBoundingClientRect().top-12)
    lastScroll.current=scrollPosition(node)
  },[])
  // Without access only the conversation and the settings are there to show.
  const shown:View=forbidden&&view!=='settings'?'chat':view
  const away=shown!=='chat'
  const quote=quoted?.on===shown?quoted:undefined
  useEffect(()=>setQuoted(old=>old?.on===shown?old:undefined),[shown])
  function closeQuote(){
    setQuoted(undefined)
    // Back to the name it was opened from; a list that has moved on leaves the page's own tab.
    window.requestAnimationFrame(()=>{const opener=quoteOpener.current
      ;(opener?.isConnected?opener:shell.current?.querySelector<HTMLElement>('.views [aria-current=page]'))?.focus({preventScroll:true})})
  }
  const openQuote:OpenQuote=(stock,trigger)=>{
    if(quote?.symbol===stock.symbol){closeQuote();return}
    quoteOpener.current=trigger
    setQuoted({symbol:stock.symbol,name:stock.name,on:shown})
  }
  function askFromPage(text:string){
    // A study asked for from a page is a message like any other, and the conversation is where it is answered.
    if(!send(text))return false
    if(transcript.current)setFollowing(transcript.current,true)
    setQuoted(undefined)
    setView('chat')
    return true
  }
  function askToScreen(text:string){
    if(!send(text))return false
    if(transcript.current)setFollowing(transcript.current,true)
    setScreening(text)
    return true
  }
  function backToChat(){
    setView('chat')
    window.requestAnimationFrame(()=>composer.current?.focus({preventScroll:true}))
  }

  // Only follow live updates if the reader has not scrolled up to study an earlier report.
  useLayoutEffect(()=>{
    const node=transcript.current
    if(!node||!body.current||away)return
    function adjust(){
      if(!node?.clientHeight)return
      const previous=expanded.current
      expanded.current=null
      if(previous?.anchor.isConnected)node.scrollTop+=previous.anchor.getBoundingClientRect().top-previous.offset
      else if(sticky.current)node.scrollTop=node.scrollHeight
      node.dataset.following=String(sticky.current)
      // Record the actual clamped offset after each own write, not a requested
      // position that may be larger than the scrollable area.
      lastScroll.current=scrollPosition(node)
    }
    const resize=new ResizeObserver(adjust)
    resize.observe(body.current);resize.observe(node);adjust()
    return ()=>resize.disconnect()
  },[away])
  function submit(event:React.FormEvent<HTMLFormElement>){
    event.preventDefault()
    const text=composer.current?.value.trim()
    if(!text||composing.current||!send(text))return
    if(transcript.current)setFollowing(transcript.current,true)
    setQuestion('')
    composer.current?.focus({preventScroll:true})
  }

  // Anchor the first loaded turn, not a moving last-N slice. New messages should
  // not unmount the active study or the button whose detail panel is open.
  const anchor=rows.findIndex(row=>row.requestId===firstVisible)
  const pending=rows.findIndex(row=>['thinking','starting','running','queued'].includes(row.status))
  const first=Math.min(anchor<0?Math.max(0,rows.length-20):anchor,pending<0?rows.length:pending)
  const displayed=rows.slice(first)
  const firstId=displayed[0]?.requestId
  useLayoutEffect(()=>{if(ready&&firstId!==firstVisible)setFirstVisible(firstId)},[ready,firstId,firstVisible])
  useEffect(()=>{
    if(forbidden){setRail(null);setCompleted(undefined);activeTurns.current.clear();return}
    const finished=rows.find(row=>row.status==='completed'&&activeTurns.current.has(row.requestId))
    if(finished)setCompleted(finished)
    activeTurns.current=new Set(rows.filter(row=>row.status==='running'||row.status==='starting').map(row=>row.requestId))
  },[forbidden,rows])
  useEffect(()=>{
    if(!completed)return
    const timer=window.setTimeout(()=>setCompleted(undefined),6000)
    return ()=>window.clearTimeout(timer)
  },[completed])

  const statusOf=(runId:string)=>rows.find(row=>row.runId===runId)?.status
  const newest=deskStudy(rows), after=newest?rows.indexOf(newest):-1
  // Read here only for the answers that came after it; the study's own turn reads it for itself.
  const {run:study}=useResearch(!forbidden&&newest&&rows.length>after+1?host:undefined,newest?.runId,newest?.status)
  const active=rows.some(row=>row.status==='running')
  const starting=rows.some(row=>row.status==='starting')
  const queued=rows.filter(row=>row.status==='queued').length
  const waiting=rows.some(pendingConfirmation)||(queued>0&&rows.some(unreadableHistory))
  // What the working seats think and write, live; only while a study is under way.
  const seats=useSeatStream(forbidden?undefined:host,active||starting)
  const screened=rows.findLast(row=>screening?row.text===screening:row.text.startsWith(screenAsk)&&!settledTurn(row))
  // One found at work when the panel opened stays when it is answered.
  useEffect(()=>{if(!screening&&screened)setScreening(screened.text)},[screening,screened?.text])
  const queueHint=waiting?'正在确认研究进度，可以继续提问':active||starting?'可以继续提问':queued>0?'等前一项研究结束后开始':null
  return <div className="ta-terminal" ref={shell} data-theme={theme} data-narrow={narrow} onKeyDown={event=>{
    if(shown!=='settings'||event.key!=='Escape'||event.defaultPrevented||event.nativeEvent.isComposing)return
    const target=event.target
    if(!(target instanceof HTMLElement)||!event.currentTarget.contains(target)||
      target.closest('dialog,[role="dialog"],[role="alertdialog"],[popover],select,input,textarea,[contenteditable="true"]'))return
    event.preventDefault();event.stopPropagation();backToChat()
  }}>
    <style>{themeCss+terminalCss+deskCss+sheetCss+quoteCss+screenCss}</style>
    <div className="masthead">
    <header className="command-bar" inert={narrow&&((!away||shown==='desk')&&!!rail||!!quote)}>
      <b className="mark"><Bull size={22}/></b><strong>TradingAgents-AShare</strong>
      <nav className="views" aria-label="功能">
        {views.map(item=><button type="button" key={item.id} data-view={item.id} aria-current={shown===item.id?'page':undefined}
          disabled={item.id!=='chat'&&(!host||forbidden)} onClick={()=>setView(item.id)}>{item.name}</button>)}
      </nav>
      {host&&!forbidden&&<UpdateNotice open={()=>setView('settings')}/>}
      <SponsorButton open={()=>setSponsoring(true)}/>
      <a className="github-star" href="https://github.com/KylinMountain/tradingagents-dsh" target="_blank" rel="noopener noreferrer"
        title="在 GitHub 上给 TradingAgents-DSH 点 Star" aria-label="在 GitHub 上给 TradingAgents-DSH 点 Star">
        <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
          <path d="M6.766 11.328c-2.063-.25-3.516-1.734-3.516-3.656 0-.781.281-1.625.75-2.188-.203-.515-.172-1.609.063-2.062.625-.078 1.468.25 1.968.703.594-.187 1.219-.281 1.985-.281.765 0 1.39.094 1.953.265.484-.437 1.344-.765 1.969-.687.218.422.25 1.515.046 2.047.5.593.766 1.39.766 2.203 0 1.922-1.453 3.375-3.547 3.64.531.344.89 1.094.89 1.954v1.625c0 .468.391.734.86.547C13.781 14.359 16 11.53 16 8.03 16 3.61 12.406 0 7.984 0 3.563 0 0 3.61 0 8.031a7.88 7.88 0 0 0 5.172 7.422c.422.156.828-.125.828-.547v-1.25c-.219.094-.5.156-.75.156-1.031 0-1.64-.562-2.078-1.609-.172-.422-.36-.672-.719-.719-.187-.015-.25-.093-.25-.187 0-.188.313-.328.625-.328.453 0 .844.281 1.25.86.313.452.64.655 1.031.655s.641-.14 1-.5c.266-.265.47-.5.657-.656"/>
        </svg><span>Star</span>
      </a>
      <button type="button" className="settings" data-view="settings" aria-current={shown==='settings'?'page':undefined}
        onClick={()=>setView('settings')}>设置</button>
    </header>
    {host&&!forbidden&&shown!=='settings'&&<MarketBar openMovers={toMovers}>
      {shown!=='watchlist'&&<AutoAlert open={()=>setView('watchlist')}/>}
      {shown!=='screens'&&<ScreenAlert open={()=>setView('screens')}/>}</MarketBar>}
    </div>
    {sponsoring&&<Sponsor close={()=>setSponsoring(false)}/>}
    {shown==='settings'&&<DataManager signIn={signingIn} signInShown={()=>setSigningIn(false)}/>}
    {host&&shown==='desk'&&<div className="workspace desk-space" data-rail={!!rail}>
      <Desk host={host} asked={asked} rows={rows} preview={preview} seats={seats} ready={ready} question={question} setQuestion={setQuestion} send={send}
        open={open} toChat={backToChat} examples={examples} inert={narrow&&!!rail}
        notice={error&&<div role="alert" className="feedback">{error} <button type="button" onClick={refresh}>刷新</button></div>}/>
      {rail&&<DetailRail key={JSON.stringify(rail)} host={host} statusOf={statusOf} detail={rail} close={closeRail} narrow={narrow}/>}
    </div>}
    {host&&shown!=='chat'&&shown!=='desk'&&shown!=='settings'&&<div className="workspace" data-quote={quote?.symbol}>
      <DetailRail key={shown} page host={host} statusOf={statusOf} detail={{kind:shown}} close={quote?closeQuote:backToChat} narrow={false} inert={narrow&&!!quote}
        ask={askFromPage} quote={openQuote} screening={shown==='screens'?{ask:askToScreen,busy:!!screened&&!settledTurn(screened),
          mark:screened&&[screened.requestId,screened.status,localTurn(screened)?0:screened.cards].join('/'),
          answer:screened&&<section className="screen-asked" aria-label="这次筛选">
            <div className="screen-tools"><button type="button" className="subtle" onClick={backToChat}>完整对话 ›</button>
              {settledTurn(screened)&&<button type="button" className="subtle" onClick={()=>setScreening(undefined)}>收起</button>}</div>
            {error&&<div role="alert" className="feedback">{error} <button type="button" onClick={refresh}>刷新</button></div>}
            <TurnView key={screened.requestId} host={host} turn={{...screened,text:screened.text.slice(screenAsk.length)}} newest rail={null}
              open={(detail,trigger)=>{if(detail.kind==='quote')openQuote({symbol:detail.symbol,name:detail.name},trigger);else{setView('chat');open(detail,trigger)}}}
              fresh={!error} held={heldBack(rows,screened)} inBar={!error&&atWork(rows,preview)?.turn===screened} arrived={false} reveal={reveal} seats={seats}
              preview={preview?.requestId===screened.requestId?preview:null} onRetry={()=>send(screened.text,screened.requestId)} onRefresh={refresh}
              work={<><AgentSteps turn={screened}/>{!error&&atWork(rows,preview)?.turn===screened&&<AssistantTicker asked={asked} rows={rows} preview={preview}/>}</>}/>
          </section>}:undefined}/>
      {quote&&<DetailRail key={quote.symbol} host={host} detail={{kind:'quote',symbol:quote.symbol,name:quote.name}} close={closeQuote} narrow={narrow}
        ask={askFromPage} signIn={()=>{setQuoted(undefined);setSigningIn(true);setView('settings')}}/>}
    </div>}
    <div className="workspace desk-space" data-rail={!!rail} hidden={away}>
      <main className="chat" inert={narrow&&!!rail}>
        <div className="timeline" ref={transcript} tabIndex={0} role="region" aria-label="研究对话记录" onScroll={e=>{
          const node=e.currentTarget
          const current=scrollPosition(node)
          const following=followAfterScroll(sticky.current,lastScroll.current,current)
          if(following!==sticky.current)setFollowing(node,following)
          lastScroll.current=current
        }}>
          <div className="conversation" ref={body}>
            {first>0&&<button type="button" className="earlier" onClick={()=>{
              const node=transcript.current
              const anchor=body.current?.querySelector<HTMLElement>('[data-request-id]')
              if(node&&anchor){
                setFollowing(node,false)
                // Preserve the first already-loaded turn during this prepend;
                // suspend browser anchoring until our own correction is applied.
                node.dataset.following='pending'
                expanded.current={anchor,offset:anchor.getBoundingClientRect().top}
              }
              setFirstVisible(rows[Math.max(0,first-20)].requestId)
            }}>显示更早的消息</button>}
            {host&&displayed.map(turn=><TurnView key={turn.requestId} host={host} turn={turn} study={rows.indexOf(turn)>after?study:undefined} newest={rows.indexOf(turn)>=after} rail={rail} open={open}
              fresh={!error} held={heldBack(rows,turn)} inBar={!error&&atWork(rows,preview)?.turn===turn} arrived={completed?.requestId===turn.requestId} reveal={reveal} seats={seats} preview={preview?.requestId===turn.requestId?preview:null} onRetry={()=>send(turn.text,turn.requestId)} onRefresh={refresh}/>)}
            {!displayed.length&&<div className="overview welcome">
              <b className="mark"><Bull size={34}/></b>
              <h1>想研究哪只股票？</h1>
              <p className="muted">{!ready&&host&&!error?'正在恢复上次对话…':'说个股票名或代码就能开始，行情、财报、公告和新闻会自动准备好。'}</p>
              {ready&&host&&!forbidden&&<div className="examples" aria-label="试试这些">
                {examples.map(text=><button type="button" key={text} onClick={()=>{
                  if(send(text)&&transcript.current)setFollowing(transcript.current,true)
                }}>{text}</button>)}
              </div>}
              <ol className="how" aria-label="研究怎么进行">
                <li><b>1</b>说出股票和关心的问题</li>
                <li><b>2</b>分析师梳理资料，多空两方各写一边</li>
                <li><b>3</b>列出有利、不利的论据和出处；默认看短期，中长期在设置里加</li>
              </ol>
            </div>}
          </div>
        </div>
        <div className="composer"><div className="composer-inner">
          {completed&&!error&&<p className="research-complete" role="status">{completed.symbol?completed.symbol+' ':''}的研究完成了，已翻到报告开头。</p>}
          {!error&&(atWork(rows,preview)?<AssistantTicker asked={asked} rows={rows} preview={preview}/>:<SeatTicker seats={seats}/>)}
          {error?<div role="alert" className="feedback">{error} <button type="button" onClick={refresh}>刷新</button></div>:
            queueHint&&<div className="queue-note" role="status">{queueHint}
              {queued>0&&<span>还有 {queued} 项在排队</span>}</div>}
          <form onSubmit={submit}>
            <div className="send-line">
              <label className="question-input"><span className="sr-only">研究问题</span>
                <textarea ref={composer} aria-label="研究问题" placeholder={rows.length?'继续追问，或发起新的研究…':'例如：分析茅台，重点看现金流'}
                  value={question} onChange={e=>setQuestion(e.target.value)} onCompositionStart={()=>{composing.current=true}}
                  onCompositionEnd={()=>{composing.current=false}} onKeyDown={event=>{
                    if(!isResearchSendKey(event.key,event.shiftKey,composing.current||event.nativeEvent.isComposing,event.nativeEvent.keyCode))return
                    event.preventDefault()
                    if(!event.repeat&&host&&question.trim())event.currentTarget.form?.requestSubmit()
                  }} rows={1} required maxLength={1000}/>
              </label>
              <button type="submit" aria-label="发送消息" title="发送消息" disabled={!host||forbidden||!question.trim()}>↑</button>
            </div>
            <p className="muted">{host?'Enter 发送 · Shift+Enter 换行':'请打开 DSH 后重新连接。'}</p>
          </form>
          <p className="footer">仅为研究参考，不构成投资建议，也不会替你下单。</p>
        </div></div>
      </main>
      {host&&rail&&!forbidden&&!away&&<DetailRail key={JSON.stringify(rail)} host={host} statusOf={statusOf} detail={rail} close={closeRail} narrow={narrow}
        ask={text=>{setRail(null);askFromPage(text)}} signIn={()=>{setRail(null);setSigningIn(true);setView('settings')}}/>}
    </div>
  </div>
}
export default TradingTerminal
