import React,{useEffect,useRef,useState} from 'react'
import {Bull} from './Bull'
import {atWork,localTurn,turnLabel,type Turn} from './conversation'
import {waitedSeconds,type ReplyPreview} from './reply-stream'
import {RoleIcon,roleLabels} from './role-icons'
import {phaseNames,steadySeat,type SeatLive} from './seat-stream'

/**
 * What a working seat is thinking or writing, as it comes, or that its model
 * has not answered yet: one line above the question box, a few on the desk. One seat at a time; the text is the
 * seat's draft and is marked so, because nothing here has been checked
 * against the evidence.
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
      {seat.text&&<span className="ticker-note">草稿，未经核对</span>}
    </header>
    {/* Streamed word by word: read aloud it would never stop, so it is for the eye only. */}
    <div className="ticker-text" aria-hidden="true"><p key={key}>{seat.text}<i/></p></div>
  </section>
}

/**
 * What the assistant itself is thinking about a message, in the same place
 * and the same way as a seat at work. It is there from the moment the message
 * is sent, and what was thought stays while it reads, until it thinks again
 * or its answer begins.
 */
export function AssistantTicker({rows,preview}:{rows:readonly Turn[];preview:ReplyPreview|null}){
  const work=atWork(rows,preview), id=work?.turn.requestId
  const last=useRef<{id?:string;since?:string}>({})
  // A message held behind another waits for the model only from when that one is done.
  if(last.current.id!==id)last.current={id,since:last.current.id&&id?new Date().toISOString():work&&!localTurn(work.turn)?work.turn.createdAt:undefined}
  if(!work)return null
  const {phase,thinking}=work
  return <section className="ticker" aria-label="助手正在做什么" data-phase="thinking" data-thinking-for={id}>
    <header>
      <b className="mark"><Bull size={14}/></b>
      <strong>助手</strong>
      <span className="ticker-phase" role="status">{phase?turnLabel({...work.turn,status:'thinking'} as Turn,phase).replace(/…$/,''):thinking?'思考中':<>等模型回应<Waited key={id} since={last.current.since}/></>}</span>
    </header>
    <div className="ticker-text" aria-hidden="true"><p key={id}>{thinking}<i/></p></div>
  </section>
}

/** How long the model has said nothing, once that is worth saying. */
function Waited({since}:{since?:string}){
  const [now,tick]=useState(Date.now)
  useEffect(()=>{const timer=window.setInterval(()=>tick(Date.now()),1000);return ()=>window.clearInterval(timer)},[])
  const seconds=since===undefined?undefined:waitedSeconds(since,now)
  return seconds===undefined?null:<span aria-hidden="true">{' '+seconds+' 秒'}</span>
}
