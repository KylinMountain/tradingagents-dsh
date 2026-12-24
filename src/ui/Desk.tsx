import React,{useMemo,useRef} from 'react'
import {isResearchSendKey,researchRunIsLive,researchRunIsSettled} from './client-api'
import {localTurn,turnLabel,type Turn} from './conversation'
import {DeskChart} from './DeskChart'
import {DeskTeam} from './DeskTeam'
import {answerPieces,citedFamilies,dayMoves,deskStudy,families,flowAmounts,gatheredFamilies,itemsOf,presentFamilies,results,risers,studyAnswer,teamThreads,valuation,workingFamilies,type Family} from './desk-model'
import {liveReplyFor,type ReplyPreview} from './reply-stream'
import {evidenceLabel,marketDay} from './report-view'
import type {OpenDetail} from './Research'
import {activityLines,missingKinds,relayOf,teamFlow} from './research-activity'
import {roleLabels} from './role-icons'
import {SeatTicker} from './SeatTicker'
import type {SeatLive} from './seat-stream'
import type {TerminalHost,TerminalRun} from './terminal-model'
import {useResearch} from './useResearch'

const label=(role:string)=>roleLabels[role]??role
const tone=(value:number)=>value>0?'up':value<0?'down':undefined
const none='这次研究没有取到'

type PanelProps={code:string;title:string;family?:Family;lit?:boolean;note?:React.ReactNode;children:React.ReactNode}
function Panel({code,title,family,lit,note,children}:PanelProps){
  return <section className="panel" data-panel={code} data-family={family} data-lit={lit||undefined} aria-label={title}>
    <header><b>{code}</b><h2>{title}</h2>{note&&<span>{note}</span>}</header>
    <div className="panel-body">{children}</div>
  </section>
}

/** Bars either side of zero, the longest filling its side. */
function Balance({rows}:{rows:readonly {name:string;text:string;value:number}[]}){
  const most=Math.max(...rows.map(row=>Math.abs(row.value)),1e-9)
  return <dl className="balance">{rows.map(row=><div key={row.name}><dt>{row.name}</dt>
    <dd><i data-tone={tone(row.value)} style={{width:Math.abs(row.value)/most*50+'%',left:row.value<0?50-Math.abs(row.value)/most*50+'%':'50%'}}/></dd>
    <dd data-tone={tone(row.value)}>{row.text}</dd></div>)}</dl>
}

function Evidence({run,lit,open}:{run:TerminalRun;lit:ReadonlySet<Family>;open:OpenDetail}){
  const show=(id:string)=>(event:React.MouseEvent<HTMLButtonElement>)=>open({kind:'run',runId:run.runId,evidenceId:id},event.currentTarget)
  // The Host's wording may change under a study; an item that cannot be drawn is still one press away.
  const source=(id:string|undefined)=>id&&<button type="button" className="source" data-evidence-id={id} onClick={show(id)}>原文 ›</button>
  const empty=(family:Family)=><p className="muted">{researchRunIsSettled(run.status)||run.evidence?.length?none:gatheredFamilies(run).includes(family)?'已取到，正在汇总':'还没取到'}</p>
  const flow=itemsOf(run,'flow')[0], amounts=flowAmounts(flow)
  const val=itemsOf(run,'val')[0], value=valuation(val)
  const fin=results(run), reports=itemsOf(run,'fin')
  const day=marketDay(run), rose=risers(run)
  const news=itemsOf(run,'news'), missing=missingKinds(run)
  const range=value?.pe!==undefined&&value.low!==undefined&&value.high!==undefined&&value.high>value.low?
    Math.max(0,Math.min(100,(value.pe-value.low)/(value.high-value.low)*100)):undefined
  const growth=Math.max(...fin.flatMap(row=>[Math.abs(row.revenue??0),Math.abs(row.profit??0)]),1e-9)
  return <>
    <Panel code="MF" title="资金流向" family="flow" lit={lit.has('flow')} note={source(flow?.id)}>
      {!flow?empty('flow'):amounts.length?<Balance rows={amounts}/>:<p>{flow.summary}</p>}
    </Panel>
    <Panel code="VAL" title="估值" family="val" lit={lit.has('val')} note={source(val?.id)}>
      {!val||!value?empty('val'):<>
        {range!==undefined&&<div className="range">
          <p><b>{value.pe}</b> 市盈率 TTM</p>
          <div className="range-bar"><i style={{left:range+'%'}}/></div>
          <p className="muted"><span>{value.low}</span><span>近 {value.days} 个交易日</span><span>{value.high}</span></p></div>}
        <dl className="facts">{value.facts.filter(fact=>range===undefined||fact.name!=='市盈率 TTM').slice(0,6).map(fact=><div key={fact.name}><dt>{fact.name}</dt><dd>{fact.value}</dd></div>)}</dl>
        {!value.facts.length&&<p>{val.summary}</p>}</>}
    </Panel>
    <Panel code="FA" title="财报同比" family="fin" lit={lit.has('fin')} note={fin.length>0&&<><i data-bar="revenue"/>营收 <i data-bar="profit"/>归母净利</>}>
      {!reports.length?empty('fin'):!fin.length?<div className="news">{reports.map(item=><button type="button" key={item.id} onClick={show(item.id)}>{evidenceLabel(item)}</button>)}</div>:
        <div className="growth">{fin.map(row=><button type="button" key={row.id} data-evidence-id={row.id} onClick={show(row.id)}>
          <span className="growth-bars">{([['revenue',row.revenue],['profit',row.profit]] as const).map(([name,number])=><span key={name} data-sign={number!==undefined&&number<0?'down':'up'}>
            {number===undefined?<small>无</small>:<><i data-bar={name} style={{height:Math.abs(number)/growth*42+'px'}}/><small>{(number>0?'+':'')+number.toFixed(2)}%</small></>}</span>)}</span>
          <strong>{row.name}</strong></button>)}</div>}
    </Panel>
    <Panel code="MKT" title="大盘与板块" family="brd" lit={lit.has('brd')} note={source(day?.marketId??day?.indexId)}>
      {rose!==undefined&&<div className="breadth"><p><b>{rose}%</b> 的股票当日上涨</p><div><i style={{width:rose+'%'}}/></div></div>}
      {!!day?.indices.length&&<dl className="facts">{day.indices.slice(0,4).map(index=><div key={index.name}><dt>{index.name}</dt><dd data-tone={index.tone}>{index.pct??index.close}</dd></div>)}</dl>}
      <div className="boards">{itemsOf(run,'brd').filter(item=>item.id.startsWith('brd-')).slice(0,5).map(item=><button type="button" key={item.id} data-evidence-id={item.id} onClick={show(item.id)}>{evidenceLabel(item)}</button>)}</div>
      {!itemsOf(run,'brd').length&&empty('brd')}
    </Panel>
    <Panel code="NEWS" title="新闻与公告" family="news" lit={lit.has('news')} note={news.length>0&&news.length+' 条'}>
      {news.length?<div className="news">{news.slice(0,5).map(item=><button type="button" key={item.id} data-evidence-id={item.id} onClick={show(item.id)}>{evidenceLabel(item)}</button>)}</div>:empty('news')}
      {missing.length>0&&<p className="muted">本次缺少：{missing.join('、')}</p>}
    </Panel>
  </>
}

/**
 * The newest study as one board under a question box: its bars, its team and
 * its evidence, all of it already pinned to the study. A question is a message
 * in the same conversation. The answer comes in right under the box, and the
 * panels whose evidence states the answer's figures light up.
 */
export function Desk({host,rows,preview,seats,ready,question,setQuestion,send,open,toChat,notice,examples,inert}:{
  host:TerminalHost;rows:readonly Turn[];preview:ReplyPreview|null;seats:readonly SeatLive[];ready:boolean;question:string;setQuestion:(text:string)=>void
  send:(text:string,requestId?:string)=>boolean;open:OpenDetail;toChat:()=>void;notice:React.ReactNode;examples:readonly string[];inert:boolean
}){
  const root=useRef<HTMLElement>(null), input=useRef<HTMLInputElement>(null), composing=useRef(false)
  const turn=rows.at(-1), study=deskStudy(rows), own=!!study&&turn?.requestId===study.requestId
  const {run,error}=useResearch(host,study?.runId,study?.status)
  const flow=useMemo(()=>run&&teamFlow(run,label),[run])
  const threads=useMemo(()=>run&&flow?teamThreads(run,flow):[],[run,flow])
  const working=researchRunIsLive(run?.status)
  const published=own?studyAnswer(run):undefined
  const answer=published??turn?.reply??(turn&&liveReplyFor(turn,preview?.requestId===turn.requestId?preview:null))
  const pieces=useMemo(()=>answer?answerPieces(answer,run?.evidence??[]):[],[answer,run])
  // Until its report is out, a study's own message says only that it began.
  const reading=own&&working&&!!run&&!!flow
  const named=reading?workingFamilies(run,flow):citedFamilies(pieces)
  const present=run?presentFamilies(run):[]
  // Panels light up to point somewhere: not for a whole report, nor when everything is being read.
  const lit=new Set(own&&!reading||present.length>1&&named.length===present.length?[]:named)
  const writing=Object.fromEntries(seats.filter(seat=>seat.runId===study?.runId).map(seat=>[seat.role,seat.text]))
  const status=turn&&!answer?turnLabel(turn):''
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
      <h1>{run?.symbol??study?.symbol??'看板'}</h1>
      {run&&dayMoves(run).map(move=><span key={move.name}>{move.name} <b data-tone={tone(move.value)}>{move.pct}</b></span>)}
      {run?.asOf&&<span>研究截至 <time dateTime={run.asOf}>{run.asOf}</time></span>}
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
    <div className="desk-grid" data-empty={!study||undefined}>
      <Panel code="ANS" title={reading?'正在研究':'回答'} note={turn&&!reading&&answer?(own?'研究小结':'追问'):undefined}>
        {notice}
        {turn&&<p className="asked">{turn.text}</p>}
        {reading?<>
          <SeatTicker seats={seats.filter(seat=>seat.runId===run.runId)}/>
          {steps.map(step=><p className="step" key={step.id}>{step.text}</p>)}
          {!steps.length&&!seats.length&&<p role="status">{status||'研究进行中'}</p>}
        </>:answer?<p className="answer" data-live={!turn?.reply&&!published||undefined}>{pieces.map((piece,i)=>piece.evidenceIds?
          <button type="button" key={i} data-family={piece.family} title={'这个数字见于：'+piece.evidenceIds.map(id=>evidenceLabel(run!.evidence!.find(item=>item.id===id)!)).join('、')}
            onClick={event=>open({kind:'run',runId:run!.runId,evidenceId:piece.evidenceIds![0]},event.currentTarget)}>{piece.text}</button>:<span key={i}>{piece.text}</span>)}</p>:
          status&&<p role="status">{status}{turn!.status==='refused'&&localTurn(turn!)&&<button type="button" onClick={()=>send(turn!.text,turn!.requestId)}>重试发送</button>}</p>}
        {!turn&&<>{ready?<div className="desk-examples">{examples.map(text=><button type="button" key={text} onClick={()=>send(text)}>{text}</button>)}</div>:<p role="status">正在恢复上次对话…</p>}</>}
        {present.length>0&&<div className="tags"><small>{reading?'正在看':named.length?'数字见于':'资料'}</small>{families.filter(f=>present.includes(f.id)).map(f=>
          <button type="button" key={f.id} data-family={f.id} data-lit={named.includes(f.id)||undefined} aria-label={'看'+f.name+(named.includes(f.id)?reading?'，正在看':'，回答里的数字见于这里':'')} onClick={()=>find(f.code)}>{f.name}</button>)}</div>}
      </Panel>
      {study&&<Panel code="GP" title="日 K 线" family="market" lit={lit.has('market')} note={itemsOf(run??{},'market')[0]&&<button type="button" className="source"
        onClick={event=>open({kind:'run',runId:run!.runId,evidenceId:itemsOf(run!,'market')[0].id},event.currentTarget)}>原文 ›</button>}>
        {run?.chart?.bars.length?<DeskChart value={run.chart}/>:<p className="muted">{run&&!working?none:error??'正在取日线…'}</p>}
      </Panel>}
      {run&&flow&&<Panel code="TEAM" title="研究团队" note={present.length>0&&'每束线是一类资料，席位交稿后只画它引用过的'}>
        <DeskTeam flow={flow} threads={threads} present={present} focus={reading?[]:[...lit]} writing={writing}
          open={(node,trigger)=>open({kind:'run',runId:run.runId,stage:node.stage,role:node.role},trigger)}/>
      </Panel>}
      {run&&<Evidence run={run} lit={lit} open={open}/>}
    </div>
    <p className="desk-foot">仅为研究参考，不构成投资建议，也不会替你下单。行情为收盘数据，不是实时行情。</p>
  </main>
}
