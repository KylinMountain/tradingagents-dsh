import React,{useMemo,useRef} from 'react'
import {isResearchSendKey,researchRunIsLive,researchRunIsSettled} from './client-api'
import {atWork,heldBack,localTurn,progressLabel,type Asked,type Turn} from './conversation'
import {DeskChart} from './DeskChart'
import {DeskTeam} from './DeskTeam'
import {answerPieces,citedFamilies,dayMoves,deskStudy,families,flowItem,gatheredFamilies,itemsOf,presentFamilies,studyAnswer,teamThreads,workingFamilies,type Family} from './desk-model'
import {Breadth,FlowView,growthKey,HolderView,NewsView,ResultsView,Source,tone,ValuationView} from './EvidenceViews'
import {liveReplyFor,type ReplyPreview} from './reply-stream'
import {evidenceLabel} from './report-view'
import type {OpenDetail} from './Research'
import {activityLines,missingKinds,relayOf,studyDay,teamFlow} from './research-activity'
import {roleLabels} from './role-icons'
import {AnswerText} from './Answer'
import {AssistantTicker,SeatTicker} from './SeatTicker'
import type {SeatLive} from './seat-stream'
import {indexRows,seenRun} from './study-stream'
import type {TerminalHost,TerminalRun} from './terminal-model'
import {useResearch} from './useResearch'

const label=(role:string)=>roleLabels[role]??role
const none='这次研究没有取到'
// Without a study nothing in an answer can be traced, so no figure of it is marked.
const unread:TerminalRun={runId:'',status:'',stage:''}

type PanelProps={code:string;title:string;family?:Family;lit?:boolean;note?:React.ReactNode;children:React.ReactNode}
function Panel({code,title,family,lit,note,children}:PanelProps){
  return <section className="panel" data-panel={code} data-family={family} data-lit={lit||undefined} aria-label={title}>
    <header><b>{code}</b><h2>{title}</h2>{note&&<span>{note}</span>}</header>
    <div className="panel-body">{children}</div>
  </section>
}

function Evidence({run,lit,open}:{run:TerminalRun;lit:ReadonlySet<Family>;open:OpenDetail}){
  const view={run,open}
  const body=(family:Family,content:React.ReactNode)=>itemsOf(run,family).length?content:
    <p className="muted">{researchRunIsSettled(run.status)||run.evidence?.length?none:gatheredFamilies(run).includes(family)?'已取到，正在汇总':'还没取到'}</p>
  const market=itemsOf(run,'brd'), indices=indexRows(market.find(item=>item.id.startsWith('mkt-idx-'))), news=itemsOf(run,'news'), missing=missingKinds(run)
  return <>
    <Panel code="MF" title="资金流向" family="flow" lit={lit.has('flow')} note={<Source {...view} id={flowItem(run)?.id}/>}>{body('flow',<FlowView {...view}/>)}</Panel>
    <Panel code="VAL" title="估值" family="val" lit={lit.has('val')} note={<Source {...view} id={itemsOf(run,'val')[0]?.id}/>}>{body('val',<ValuationView {...view}/>)}</Panel>
    <Panel code="FA" title="财报同比" family="fin" lit={lit.has('fin')} note={itemsOf(run,'fin').length>0&&growthKey}>{body('fin',<ResultsView {...view}/>)}</Panel>
    <Panel code="MKT" title="大盘与板块" family="brd" lit={lit.has('brd')} note={<Source {...view} id={market.find(item=>item.id.startsWith('mkt-'))?.id}/>}>{body('brd',<>
      <Breadth run={run}/>
      {indices.length>0&&<dl className="facts">{indices.slice(0,4).map(({name,close,moves:[day]})=><div key={name}><dt>{name}</dt><dd data-tone={day&&tone(day.value)}>{day?.text??close}</dd></div>)}</dl>}
      <div className="boards">{itemsOf(run,'brd').filter(item=>item.id.startsWith('brd-')).slice(0,5).map(item=><button type="button" key={item.id} data-evidence-id={item.id}
        onClick={event=>open({kind:'run',runId:run.runId,evidenceId:item.id},event.currentTarget)}>{evidenceLabel(item)}</button>)}</div></>)}</Panel>
    <Panel code="NEWS" title="新闻与公告" family="news" lit={lit.has('news')} note={news.length>0&&news.length+' 条'}>
      {body('news',<NewsView {...view}/>)}
      {missing.length>0&&<p className="muted">本次缺少：{missing.join('、')}</p>}
    </Panel>
    {itemsOf(run,'hold').length>0&&<Panel code="HLD" title="股东结构" family="hold" lit={lit.has('hold')} note={<Source {...view} id={itemsOf(run,'hold')[0].id}/>}><HolderView {...view}/></Panel>}
  </>
}

/**
 * The newest study as one board under a question box: its bars, its team and
 * its evidence, all of it already pinned to the study. A question is a message
 * in the same conversation. The answer comes in right under the box, and the
 * panels whose evidence states the answer's figures light up.
 */
export function Desk({host,asked,rows,preview,seats,ready,question,setQuestion,send,open,toChat,notice,examples,inert}:{
  host:TerminalHost;asked:Asked;rows:readonly Turn[];preview:ReplyPreview|null;seats:readonly SeatLive[];ready:boolean;question:string;setQuestion:(text:string)=>void
  send:(text:string,requestId?:string)=>boolean;open:OpenDetail;toChat:()=>void;notice:React.ReactNode;examples:readonly string[];inert:boolean
}){
  const root=useRef<HTMLElement>(null), input=useRef<HTMLInputElement>(null), composing=useRef(false)
  const turn=rows.at(-1), study=deskStudy(rows), own=!!study&&turn?.requestId===study.requestId
  const {run,error,reload}=useResearch(host,study?.runId,study?.status)
  const flow=useMemo(()=>run&&teamFlow(run,label),[run])
  // The team works from what the analyst was handed and has read; the panels show all the study has.
  const seen=useMemo(()=>run&&seenRun(run),[run])
  const threads=useMemo(()=>seen&&flow?teamThreads(seen,flow):[],[seen,flow])
  const working=researchRunIsLive(run?.status)
  const published=own?studyAnswer(run):undefined
  const answer=published??turn?.reply??(turn&&liveReplyFor(turn,preview?.requestId===turn.requestId?preview:null))
  const pieces=useMemo(()=>answer?answerPieces(answer,run?.evidence??[]):[],[answer,run])
  // Until its report is out, a study's own message says only that it began.
  const reading=own&&working&&!!run&&!!seen&&!!flow
  const named=reading?workingFamilies(seen,flow):citedFamilies(pieces)
  const present=run?presentFamilies(run):[]
  // Panels light up to point somewhere: not for a whole report, nor when everything is being read.
  const lit=new Set(own&&!reading||present.length>1&&named.length===present.length?[]:named)
  const writing=Object.fromEntries(seats.filter(seat=>seat.runId===study?.runId).map(seat=>[seat.role,seat.text]))
  const status=turn&&!answer?progressLabel(turn,preview,heldBack(rows,turn)):''
  const steps=reading&&relayOf(run,label).gathering?activityLines(run,label).filter(line=>!line.live).slice(-3):[]
  const find=(code:string)=>root.current?.querySelector('[data-panel="'+code+'"]')?.scrollIntoView({block:'center',
    behavior:window.matchMedia('(prefers-reduced-motion:reduce)').matches?'auto':'smooth'})
  function submit(event:React.FormEvent){
    event.preventDefault()
    const text=question.trim()
    if(!text||composing.current||!send(text))return
    setQuestion('')
    root.current?.scrollTo({top:0})
    // On a phone the keyboard would cover the answer.
    if((root.current?.clientWidth??0)<700)input.current?.blur()
  }
  return <main className="desk" ref={root} inert={inert}>
    <header className="desk-head">
      <h1>{run?.symbol??study?.symbol??'个股终端'}</h1>
      {run&&dayMoves(run).map(move=><span key={move.name}>{move.name} <b data-tone={tone(move.value)}>{move.pct}</b></span>)}
      {run?.asOf&&<span>研究截至 <time dateTime={run.spot?.at??run.asOf}>{studyDay(run)}</time></span>}
      <button type="button" onClick={toChat}>完整对话和报告 ›</button>
    </header>
    <form className="desk-ask" onSubmit={submit}>
      <span aria-hidden="true">&gt;</span>
      <input ref={input} aria-label="研究问题" value={question} maxLength={1000} enterKeyHint="send" autoComplete="off"
        placeholder={study?'接着问，比如：主力在买还是在卖？':'说个股票名或代码，比如：分析一下贵州茅台'}
        onChange={event=>setQuestion(event.target.value)} onCompositionStart={()=>{composing.current=true}} onCompositionEnd={()=>{composing.current=false}}
        onKeyDown={event=>{
          if(event.key!=='Enter')return
          event.preventDefault()
          if(!event.repeat&&isResearchSendKey(event.key,event.shiftKey,composing.current||event.nativeEvent.isComposing,event.nativeEvent.keyCode))event.currentTarget.form?.requestSubmit()
        }}/>
      <button type="submit" disabled={!question.trim()}>发送</button>
    </form>
    {error&&<p className="desk-stale" role="status">{error} <button type="button" onClick={reload}>重新读取</button></p>}
    <div className="desk-grid" data-empty={!study||undefined}>
      <Panel code="ANS" title={reading?'正在研究':'回答'} note={turn&&!reading&&answer?(own?'研究小结':'追问'):undefined}>
        {notice}
        {turn&&<p className="asked">{turn.text}</p>}
        {reading?<>
          <SeatTicker seats={seats.filter(seat=>seat.runId===run.runId)}/>
          {steps.map(step=><p className="step" key={step.id}>{step.text}</p>)}
          {!steps.length&&!seats.length&&<p role="status">{status||'研究进行中'}</p>}
        </>:answer?<div className="answer md" data-live={!turn?.reply&&!published||undefined}><AnswerText text={answer} run={run??unread} open={open} live={!turn?.reply&&!published}/></div>:
          turn&&atWork(rows,preview)?.turn===turn?<AssistantTicker asked={asked} rows={rows} preview={preview}/>:status&&<p role="status">{status}{turn!.status==='refused'&&localTurn(turn!)&&<button type="button" onClick={()=>send(turn!.text,turn!.requestId)}>重试发送</button>}</p>}
        {!turn&&<>{ready?<div className="desk-examples">{examples.map(text=><button type="button" key={text} onClick={()=>send(text)}>{text}</button>)}</div>:<p role="status">正在恢复上次对话…</p>}</>}
        {present.length>0&&<div className="tags"><small>{reading?'正在看':named.length?'数字见于':'资料'}</small>{families.filter(f=>present.includes(f.id)).map(f=>
          <button type="button" key={f.id} data-family={f.id} data-lit={named.includes(f.id)||undefined} aria-label={'看'+f.name+(named.includes(f.id)?reading?'，正在看':'，回答里的数字见于这里':'')} onClick={()=>find(f.code)}>{f.name}</button>)}</div>}
      </Panel>
      {study&&<Panel code="GP" title="日 K 线" family="market" lit={lit.has('market')} note={itemsOf(run??{},'market')[0]&&<button type="button" className="source"
        onClick={event=>open({kind:'run',runId:run!.runId,evidenceId:itemsOf(run!,'market')[0].id},event.currentTarget)}>原文 ›</button>}>
        {run?.chart?.bars.length?<DeskChart value={run.chart}/>:<p className="muted">{run&&!working?none:error?'暂时读不到。':'正在取日线…'}</p>}
      </Panel>}
      {run&&flow&&<Panel code="TEAM" title="研究团队" note={present.length>0&&'每束线是一类资料，席位交稿后只画它引用过的'}>
        <DeskTeam flow={flow} threads={threads} present={presentFamilies(seen!)} focus={reading?[]:[...lit]} writing={writing}
          open={(node,trigger)=>open({kind:'run',runId:run.runId,stage:node.stage,role:node.role},trigger)}/>
      </Panel>}
      {run&&<Evidence run={run} lit={lit} open={open}/>}
    </div>
  </main>
}
