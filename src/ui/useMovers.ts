import {useEffect,useState} from 'react'
import {parseMovers,sessionMinute,type Mover} from './mover-events'
import {createWatchClient} from './watch-api'
import {shanghaiDay} from './useSpot'

// One list for the whole panel: the strip above every page, the market page and the watched stocks show the same
// events at the same moment, and ask for them once a minute between them however many of them are on screen.
type Held={rows:Mover[];more:boolean}
let held:Held={rows:[],more:false}, readAt=0, busy=false, timer:ReturnType<typeof setInterval>|undefined
const listeners=new Set<()=>void>()
const same=(a:Held,b:Held)=>a.more===b.more&&a.rows.length===b.rows.length&&a.rows[0]?.at===b.rows[0]?.at&&a.rows[0]?.symbol===b.rows[0]?.symbol&&a.rows[0]?.kind===b.rows[0]?.kind
async function poll(always:boolean) {
  if(busy||document.hidden||!always&&!sessionMinute(Date.now()))return
  busy=true
  try{
    // A read that could not be made leaves the list on screen. An empty list is an answer.
    const res=await fetch('/api/tradingagents/data?movers=1',{cache:'no-store',credentials:'same-origin',signal:AbortSignal.timeout(18000)})
    const result=res.ok?await res.json():null
    if(result?.ok!==true)return
    readAt=Date.now()
    const next={rows:parseMovers(result.rows,shanghaiDay()),more:result.more===true}
    if(!same(held,next)){held=next;listeners.forEach(tell=>tell())}
  }catch{/* could not ask: the list stays */}
  finally{busy=false}
}
const visible=()=>void poll(true)
function listen(tell:()=>void) {
  listeners.add(tell)
  if(listeners.size===1){
    timer=setInterval(()=>void poll(false),60_000)
    document.addEventListener('visibilitychange',visible)
  }
  // A page opened a moment after another read has that read; later it asks at once.
  if(Date.now()-readAt>20_000)void poll(true)
  return ()=>{
    listeners.delete(tell)
    if(!listeners.size){clearInterval(timer);document.removeEventListener('visibilitychange',visible)}
  }
}

/**
 * Today's movers, the newest first. Read when a page that shows them opens,
 * and each minute while a session is under way; after the close the day's
 * list stays.
 */
export function useMovers(enabled=true):Mover[] {
  const [,turn]=useState(0)
  useEffect(()=>enabled?listen(()=>turn(n=>n+1)):undefined,[enabled])
  const today=shanghaiDay()
  return enabled?held.rows.filter(m=>m.at.slice(0,10)===today):[]
}
/** Whether the market had more events than the list holds, so its count is a floor. Read beside useMovers. */
export const moversCut=()=>held.more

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
