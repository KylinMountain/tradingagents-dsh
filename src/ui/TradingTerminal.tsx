import React, {useEffect,useLayoutEffect,useRef,useState} from 'react'
import {DataManager} from './DataManager'
import {terminalCss} from './terminal-css'
import {isResearchSendKey} from './client-api'
import {abandonable,localTurn,pendingConfirmation,turnLabel,unreadableHistory,unreadableStudy,unreadableStudyMessage,type Turn} from './conversation'
import {followAfterScroll,scrollPosition} from './conversation-scroll'
import {liveReplyFor,type ReplyPreview} from './reply-stream'
import {useConversation} from './useConversation'
import {DetailRail, ResearchCard, type Detail, type OpenDetail} from './Research'
import type {TerminalHost} from './terminal-model'

export type * from './terminal-model'

const examples=['分析一下贵州茅台 600519','宁德时代 300750 的基本面怎么样','平安银行 000001 最近有什么风险']

function TurnView({host,turn,rail,open,fresh,onRetry,onAbandon,preview}:{
  host:TerminalHost;turn:Turn;rail:Detail|null;open:OpenDetail;fresh:boolean;onRetry:()=>void;onAbandon:()=>void;preview:ReplyPreview|null
}){
  const [abandoning,setAbandoning]=useState(false)
  const status=turn.status
  const hasRun=!!turn.runId
  const partial=liveReplyFor(turn,preview)
  const response=turn.reply??partial
  const label=partial?'':turnLabel(turn)
  const unreadable=!localTurn(turn)&&unreadableStudy(turn)
  if(unreadableHistory(turn))return <section className="thread-turn" data-request-id={turn.requestId} data-conversation-run-id={turn.runId}>
    <p className="muted" role="status">{unreadableStudyMessage}</p>
  </section>
  return <section className="thread-turn" data-request-id={turn.requestId} data-conversation-run-id={turn.runId}>
    <div className="question-bubble"><small>你</small><p className="report">{turn.text}</p></div>
    <section className="overview" data-run-id={turn.runId}>
      <div className="assistant"><b className="mark" aria-hidden="true">↗</b><div className="assistant-body">
        <div className="byline"><strong>TradingAgents</strong></div>
        {response&&<p className="report response" data-live-reply={partial!==undefined||undefined}>{response}</p>}
        {label&&(!hasRun||unreadable||status==='reconciliation_needed'||status==='failed')&&<p className="status-copy"
          role="status" data-submission-state={status} data-thinking={fresh&&status==='thinking'}>
          {label}{status==='refused'&&<button type="button" className="inline-control" onClick={onRetry}>重试发送</button>}
          {host.abandon&&abandonable(turn)&&<button type="button" className="inline-control" disabled={abandoning}
            onClick={()=>{setAbandoning(true);void host.abandon!(turn.requestId).catch(()=>{}).finally(()=>{setAbandoning(false);onAbandon()})}}>放弃这次研究</button>}
        </p>}
        {turn.runId&&!unreadable&&<ResearchCard host={host} runId={turn.runId} status={status} rail={rail}
          open={open} fresh={fresh}/>}
      </div></div>
    </section>
  </section>
}

export function TradingTerminal({host}: {host?:TerminalHost}) {
  const {rows,ready,error,send,refresh,forbidden,preview}=useConversation(host)
  const [question,setQuestion]=useState('')
  const [showData,setShowData]=useState(false)
  const [rail,setRail]=useState<Detail|null>(null)
  const [narrow,setNarrow]=useState(false)
  const [theme,setTheme]=useState<string|undefined>()
  const [firstVisible,setFirstVisible]=useState<string>()
  const [completed,setCompleted]=useState<Turn>()
  const activeTurns=useRef(new Set<string>())
  const shell=useRef<HTMLDivElement>(null)
  const dataHeader=useRef<HTMLButtonElement>(null), dataReturn=useRef<HTMLButtonElement>(null)
  const dataOpener=useRef<HTMLButtonElement|null>(null), railOpener=useRef<HTMLButtonElement|null>(null)
  const composer=useRef<HTMLTextAreaElement>(null), composing=useRef(false)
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
    if(rail?.kind==='run'&&detail.kind==='run'&&rail.runId===detail.runId&&rail.stage===detail.stage&&rail.evidenceId===detail.evidenceId){
      closeRail();return
    }
    railOpener.current=trigger
    setRail(detail)
  }
  function openData(trigger:HTMLButtonElement){
    dataOpener.current=trigger;setShowData(true)
  }
  function closeData(){
    setShowData(false)
    window.requestAnimationFrame(()=>{const entry=dataOpener.current;(entry?.isConnected?entry:dataHeader.current)?.focus()})
  }
  useEffect(()=>{if(showData)dataReturn.current?.focus()},[showData])

  // Only follow live updates if the reader has not scrolled up to study an earlier report.
  useLayoutEffect(()=>{
    const node=transcript.current
    if(!node||!body.current||showData)return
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
  },[showData])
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

  const active=rows.some(row=>row.status==='running')
  const starting=rows.some(row=>row.status==='starting')
  const queued=rows.filter(row=>row.status==='queued').length
  const waiting=rows.some(pendingConfirmation)||(queued>0&&rows.some(unreadableHistory))
  const queueHint=waiting?'正在确认研究进度，可以继续提问':active?'研究进行中，可以继续提问':
    starting?'正在准备研究，可以继续提问':queued>0?'等前一项研究结束后开始':null
  return <div className="ta-terminal" ref={shell} data-theme={theme} data-narrow={narrow} onKeyDown={event=>{
    if(!showData||event.key!=='Escape'||event.defaultPrevented||event.nativeEvent.isComposing)return
    const target=event.target
    if(!(target instanceof HTMLElement)||!event.currentTarget.contains(target)||
      target.closest('dialog,[role="dialog"],[role="alertdialog"],[popover],select,input,textarea,[contenteditable="true"]'))return
    event.preventDefault();event.stopPropagation();closeData()
  }}>
    <style>{terminalCss}</style>
    <header className="command-bar" inert={!showData&&narrow&&!!rail}>
      <b className="mark" aria-hidden="true">↗</b><strong>TradingAgents</strong>
      <span className="muted">{showData?'设置':'投研对话'}</span>
      {showData?<button type="button" ref={dataReturn} className="history-toggle" onClick={closeData}>‹ 返回对话</button>:<>
        <button type="button" disabled={!host||forbidden} className="history-toggle" aria-expanded={rail?.kind==='history'}
          onClick={e=>rail?.kind==='history'?closeRail():open({kind:'history'},e.currentTarget)}>历史研究</button>
        <button type="button" disabled={!host||forbidden} className="history-toggle" aria-expanded={rail?.kind==='watchlist'}
          onClick={e=>rail?.kind==='watchlist'?closeRail():open({kind:'watchlist'},e.currentTarget)}>自选股</button>
        <button type="button" disabled={!host||forbidden} className="history-toggle" aria-expanded={rail?.kind==='boards'}
          onClick={e=>rail?.kind==='boards'?closeRail():open({kind:'boards'},e.currentTarget)}>板块</button>
        <button type="button" disabled={!host||forbidden} className="history-toggle" aria-expanded={rail?.kind==='briefs'}
          onClick={e=>rail?.kind==='briefs'?closeRail():open({kind:'briefs'},e.currentTarget)}>今日资讯</button>
        <button type="button" ref={dataHeader} onClick={e=>openData(e.currentTarget)}>设置</button>
      </>}
    </header>
    {showData&&<DataManager/>}
    <div className="workspace" data-rail={!!rail} hidden={showData}>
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
            {host&&displayed.map(turn=><TurnView key={turn.requestId} host={host} turn={turn} rail={rail} open={open}
              fresh={!error} preview={preview?.requestId===turn.requestId?preview:null} onRetry={()=>send(turn.text,turn.requestId)} onAbandon={refresh}/>)}
            {!displayed.length&&<div className="overview welcome">
              <b className="mark" aria-hidden="true">↗</b>
              <h1>想研究哪只股票？</h1>
              <p className="muted">{!ready&&host&&!error?'正在恢复上次对话…':'说个股票名或代码就能开始，行情、财报、公告和新闻会自动准备好。'}</p>
              {ready&&host&&!forbidden&&<div className="examples" aria-label="试试这些">
                {examples.map(text=><button type="button" key={text} onClick={()=>{
                  if(send(text)&&transcript.current)setFollowing(transcript.current,true)
                }}>{text}</button>)}
              </div>}
              <ol className="how" aria-label="研究怎么进行">
                <li><b>1</b>说出股票和关心的问题</li>
                <li><b>2</b>几位分析师分头研究、多空辩论</li>
                <li><b>3</b>给出偏多、中性或偏空的结论和依据</li>
              </ol>
            </div>}
          </div>
        </div>
        <div className="composer"><div className="composer-inner">
          {completed&&!error&&<p className="research-complete" role="status">{completed.symbol?completed.symbol+' ':''}的研究完成了，报告在上面。</p>}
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
      {host&&rail&&!forbidden&&!showData&&<DetailRail key={JSON.stringify(rail)} host={host} detail={rail} close={closeRail} narrow={narrow}
        ask={text=>{
          // A study asked for from the watchlist is a message like any other; on a narrow window the list gives way to it.
          if(!send(text))return
          if(transcript.current)setFollowing(transcript.current,true)
          if(narrow)closeRail()
        }}/>}
    </div>
  </div>
}
export default TradingTerminal
