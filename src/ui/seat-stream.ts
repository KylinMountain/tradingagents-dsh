import {readEventStream} from './reply-stream.ts'

/** A working seat as the owner watches it: the tail of what it is thinking or writing, or since when its model has said nothing. Never a study's record. */
export type SeatLive=Readonly<{runId:string;role:string;phase:'thinking'|'writing'|'sorting'|'waiting'|'held';text:string;since?:string}>
const endpoint='/api/tradingagents/research/seat-stream'
const phases=new Set(['thinking','writing','sorting']), silent=new Set(['waiting','held'])
export const phaseNames:Readonly<Record<SeatLive['phase'],string>>={thinking:'思考中',writing:'正在写结论',sorting:'正在整理论据',waiting:'等模型回应',held:'等模型恢复'}

/** null for a frame that is not a snapshot of seats; an entry of the wrong shape is left out. */
export function parseSeatUpdate(data:string):SeatLive[]|null {
  try{
    const value:unknown=JSON.parse(data)
    const seats=(value as {seats?:unknown})?.seats
    if(!Array.isArray(seats))return null
    return seats.flatMap(item=>{
      const {runId,role,phase,text,since}=(item??{}) as Record<string,unknown>
      return typeof runId==='string'&&/^[a-zA-Z0-9_-]{4,128}$/.test(runId)&&typeof role==='string'&&/^[a-z_]{1,40}$/.test(role)&&
        typeof phase==='string'&&typeof text==='string'&&(phases.has(phase)?text.trim()&&text.length<=4000
          :silent.has(phase)&&!text&&typeof since==='string'&&Number.isFinite(Date.parse(since)))
        ?[{runId,role,phase:phase as SeatLive['phase'],text,...(silent.has(phase)&&{since:since as string})}]:[]
    }).slice(0,16)
  }catch{return null}
}

export const readSeatStream=(request:typeof fetch,emit:(seats:readonly SeatLive[])=>void,signal:AbortSignal)=>
  readEventStream(request,endpoint,data=>{const seats=parseSeatUpdate(data);if(seats)emit(seats)},signal)

/** The end of a seat's text on one line, for a place with room for a line or two. */
export function seatLine(text:string,max=44):string {
  const line=text.replace(/\s+/g,' ').trim()
  return line.length>max?'…'+line.slice(-max):line
}

/**
 * Which seat the one-seat view shows. It stays on the seat it shows while
 * that seat keeps writing, or for `hold` ms after it switched, so five
 * analysts at once do not flip the view on every word.
 */
export function steadySeat(seats:readonly SeatLive[],shown:{key:string;text:string;since:number}|undefined,now:number,hold=2500):SeatLive|undefined {
  if(!seats.length)return undefined
  const current=shown&&seats.find(seat=>seat.runId+'/'+seat.role===shown.key)
  return current&&(current.text!==shown!.text||now-shown!.since<hold)?current:seats[0]
}
