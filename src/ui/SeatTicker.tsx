import React,{useRef} from 'react'
import {RoleIcon,roleLabels} from './role-icons'
import {phaseNames,steadySeat,type SeatLive} from './seat-stream'

/**
 * What a working seat is thinking or writing, as it comes: one line above
 * the question box, a few on the desk. One seat at a time; the text is the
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
  const others=seats.length-1
  return <section className="ticker" aria-label="席位正在做什么" data-phase={seat.phase}>
    <header>
      <RoleIcon role={seat.role}/>
      <strong>{roleLabels[seat.role]??seat.role}</strong>
      <span className="ticker-phase">{phaseNames[seat.phase]}</span>
      {others>0&&<span className="ticker-others">另有 {others} 席也在写</span>}
      <span className="ticker-note">草稿，未经核对</span>
    </header>
    {/* Streamed word by word: read aloud it would never stop, so it is for the eye only. */}
    <div className="ticker-text" aria-hidden="true"><p key={key}>{seat.text}<i/></p></div>
  </section>
}
