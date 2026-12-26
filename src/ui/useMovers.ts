import {useEffect,useState} from 'react'
import {parseMovers,type Mover} from './mover-events'
import {createWatchClient} from './watch-api'
import {shanghaiDay} from './useSpot'

// The strip above every page and the market page ask once between them.
const sharedFor=20_000
let held:{at:number;rows:Promise<Mover[]|undefined>}|undefined
function read():Promise<Mover[]|undefined> {
  if(held&&Date.now()-held.at<sharedFor)return held.rows
  // undefined is "could not ask": the list on screen stays. An empty list is an answer.
  const rows=fetch('/api/tradingagents/data?movers=1',{cache:'no-store',credentials:'same-origin',signal:AbortSignal.timeout(18000)})
    .then(async res=>{const result=res.ok?await res.json():null;return result?.ok===true?parseMovers(result.rows,shanghaiDay()):undefined},()=>undefined)
  held={at:Date.now(),rows}
  return rows
}

/**
 * Today's movers, the newest first. Read when the page opens, and each minute
 * while a session is under way; after the close the day's list stays.
 */
export function useMovers(enabled=true):Mover[] {
  const [rows,set]=useState<Mover[]>([])
  useEffect(()=>{
    if(!enabled)return
    let live=true,busy=false
    const poll=async(always:boolean)=>{
      if(busy||document.hidden)return
      const local=new Date(Date.now()+28800000),m=local.getUTCHours()*60+local.getUTCMinutes()
      if(!always&&(m<570||m>=905||[0,6].includes(local.getUTCDay())))return
      busy=true
      try{
        const next=await read()
        if(live&&next)set(old=>old.length===next.length&&old[0]?.at===next[0]?.at&&old[0]?.symbol===next[0]?.symbol&&old[0]?.kind===next[0]?.kind?old:next)
      }finally{busy=false}
    }
    void poll(true)
    const timer=setInterval(()=>void poll(false),60_000)
    const visible=()=>void poll(true)
    document.addEventListener('visibilitychange',visible)
    return ()=>{live=false;clearInterval(timer);document.removeEventListener('visibilitychange',visible)}
  },[enabled])
  const today=shanghaiDay()
  return enabled?rows.filter(m=>m.at.slice(0,10)===today):[]
}

const watchChanged='tradingagents:watchlist'
/** Tell the parts of the panel that show the watched stocks that the list changed. */
export const watchlistChanged=()=>{try{window.dispatchEvent(new Event(watchChanged))}catch{/* no window: nothing to tell */}}

/** The watched stocks' symbols, kept current as the list is changed anywhere in the panel. */
export function useWatched():ReadonlySet<string> {
  const [client]=useState(createWatchClient)
  const [symbols,set]=useState<ReadonlySet<string>>(new Set())
  useEffect(()=>{
    const stop=new AbortController()
    const read=()=>{void client.read(stop.signal).then(list=>set(new Set(list.items.map(i=>i.symbol)))).catch(()=>{})}
    read()
    const visible=()=>{if(!document.hidden)read()}
    window.addEventListener(watchChanged,read)
    document.addEventListener('visibilitychange',visible)
    return ()=>{stop.abort();window.removeEventListener(watchChanged,read);document.removeEventListener('visibilitychange',visible)}
  },[client])
  return symbols
}

const seenKey='tradingagents.movers.seen', seenChanged='tradingagents:movers-seen'
const readSeen=()=>{try{return localStorage.getItem(seenKey)??''}catch{return ''}}
/** The time of the newest event the owner has looked at; a panel that may keep nothing remembers it while it is open. */
export function useSeenMovers():[string,(at:string)=>void] {
  const [seen,set]=useState(readSeen)
  useEffect(()=>{
    const sync=(event:Event)=>set(old=>{const at=(event as CustomEvent<string>).detail;return typeof at==='string'&&at>old?at:old})
    window.addEventListener(seenChanged,sync)
    return ()=>window.removeEventListener(seenChanged,sync)
  },[])
  return [seen,at=>{
    if(!(at>readSeen()))return
    try{localStorage.setItem(seenKey,at)}catch{/* kept for this visit only */}
    window.dispatchEvent(new CustomEvent(seenChanged,{detail:at}))
  }]
}
