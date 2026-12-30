import React,{useEffect,useRef,useState} from 'react'
import {Bull} from './Bull'
import {askedOf,atWork,localTurn,turnLabel,type Asked,type Turn} from './conversation'
import {waitedSeconds,type ReplyPreview} from './reply-stream'
import {RoleIcon,roleLabels} from './role-icons'
import {phaseNames,steadySeat,type SeatLive} from './seat-stream'

/**
 * What a working seat is thinking or writing, as it comes, or that its model
 * has not answered yet: one line above the question box, a few on the desk. One seat at a time.
 */
export function SeatTicker({seats}:{seats:readonly SeatLive[]}){
  const shown=useRef<{key:string;text:string;since:number}|undefined>(undefined)
  const now=Date.now()
  const seat=steadySeat(seats,shown.current,now)
  if(!seat){shown.current=undefined;return null}
  const key=seat.runId+'/'+seat.role
  shown.current={key,text:seat.text,since:shown.current?.key===key?shown.current.since:now}
  const others=seats.filter(item=>item!==seat&&item.text).length
  return <section className="ticker" aria-label="席位正在做什么" data-phase={seat.phase}>
    <header>
      <RoleIcon role={seat.role}/>
      <strong>{roleLabels[seat.role]??seat.role}</strong>
      <span className="ticker-phase">{phaseNames[seat.phase]}{!seat.text&&<Waited key={key+seat.since} since={seat.since}/>}</span>
      {others>0&&<span className="ticker-others">另有 {others} 席也在写</span>}
    </header>
    {/* Streamed word by word: read aloud it would never stop, so it is for the eye only. */}
    <div className="ticker-text" aria-hidden="true"><p key={key}>{seat.text}<i/></p></div>
  </section>
}

/** Kept by the page and not by the bar, which goes while an answer is written and comes back for the next message. */
export function useAsked(rows:readonly Turn[]):Asked{
  const asked=useRef<Asked>({})
  return asked.current=askedOf(asked.current,rows,new Date().toISOString())
}

/**
 * What the assistant itself is thinking about a message, in the same place
 * and the same way as a seat at work. It is there from the moment the message
 * is sent, and what was thought stays while it reads, until it thinks again
 * or its answer begins.
 */
export function AssistantTicker({rows,preview,asked}:{rows:readonly Turn[];preview:ReplyPreview|null;asked:Asked}){
  const work=atWork(rows,preview), id=work?.turn.requestId
  if(!work)return null
  const {phase,thinking}=work
  // Said in the list of what it did, right under the message.
  const listed=!localTurn(work.turn)&&!!work.turn.steps?.some(step=>step.state==='doing')
  return <section className="ticker" aria-label="助手正在做什么" data-phase="thinking" data-thinking-for={id}>
    <header>
      <b className="mark"><Bull size={14}/></b>
      <strong>助手</strong>
      {!listed&&<span className="ticker-phase" role="status">{phase?turnLabel({...work.turn,status:'thinking'} as Turn,phase).replace(/…$/,''):thinking?'思考中':<>等模型回应<Waited key={id} since={asked.id===id?asked.since:undefined}/></>}</span>}
    </header>
    <div className="ticker-text" aria-hidden="true"><p key={id}>{thinking}<i/></p></div>
  </section>
}

/** What the assistant has read and run about a message, in its order, and what came of each. */
export function AgentSteps({turn,answering=false}:{turn:Turn;/** Its answer is being written, so nothing is still being read: the list comes a moment later than the words. */answering?:boolean}){
  const steps=localTurn(turn)?undefined:turn.steps?.map(step=>answering&&step.state==='doing'?{...step,state:'done'}:step)
  if(!steps?.length)return null
  const list=<ol className="agent-steps" aria-label="助手做了什么">{steps.map((step,i)=><li key={i} data-state={step.state}>
    <span>{step.text}{step.state==='doing'&&'…'}</span>{step.found&&<small>{step.found}</small>}</li>)}</ol>
  // Open to be followed while it works; once it has answered, the answer comes first.
  return turn.status==='thinking'?list:<details className="agent-done"><summary>查了 {steps.length} 步</summary>{list}</details>
}

/** How long the model has said nothing, once that is worth saying. */
function Waited({since}:{since?:string}){
  const [now,tick]=useState(Date.now)
  useEffect(()=>{const timer=window.setInterval(()=>tick(Date.now()),1000);return ()=>window.clearInterval(timer)},[])
  const seconds=since===undefined?undefined:waitedSeconds(since,now)
  return seconds===undefined?null:<span aria-hidden="true">{' '+seconds+' 秒'}</span>
}
