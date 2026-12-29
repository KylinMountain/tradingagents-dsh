import {useEffect,useState} from 'react'
import {autoNotification,createAutoClient,type WatchAuto} from './watch-auto'

// One copy for the whole panel, as the movers have: the line above every page, the watchlist and the settings show the
// same check. It is read from the time DSH opens, so a check's news is told while another page of DSH is in front.
const client=createAutoClient()
let held:WatchAuto|undefined, asked=0
const listeners=new Set<()=>void>()
const tell=()=>listeners.forEach(listener=>listener())
const keep=(key:string,value:string)=>{try{localStorage.setItem(key,value)}catch{/* kept for this visit only */}}
const kept=(key:string)=>{try{return localStorage.getItem(key)??''}catch{return ''}}
const notifiedKey='tradingagents.watch-auto.notified'
let notified=kept(notifiedKey)

async function read() {
  const mine=++asked
  // A read that could not be made leaves what is on screen.
  const next=await client.read().catch(()=>undefined)
  if(!next||mine!==asked)return
  held=next;tell()
}
/** Turns the check on or off. In a browser the system's notifications need a yes, and this press is the moment to ask. */
export async function turnAuto(enabled:boolean) {
  if(enabled&&'Notification' in window&&Notification.permission==='default')void Promise.resolve(Notification.requestPermission()).catch(()=>{})
  asked++
  held=await client.turn(enabled);tell()
}
/** The Host keeps what has been seen, so it is seen in every window. Until it has said so the line is only out of sight, and comes back if it could not. */
export async function markAutoSeen(at:string) {
  if(held?.news?.at===at){const {news:_,...rest}=held;held=rest;tell()}
  const mine=++asked
  const next=await client.seen(at).catch(()=>undefined)
  // Not asked again at once: the next regular read says where it stands.
  if(next&&mine===asked){held=next;tell()}
}
export function useWatchAuto():WatchAuto|undefined {
  const [,turn]=useState(0)
  useEffect(()=>{
    const listener=()=>turn(n=>n+1)
    listeners.add(listener)
    void read()
    return ()=>{listeners.delete(listener)}
  },[])
  return held
}

function notify(open:()=>void) {
  // Another window may have told of it already.
  const note=autoNotification(held,kept(notifiedKey)||notified)
  if(!note||!('Notification' in window)||Notification.permission!=='granted')return
  notified=note.at;keep(notifiedKey,note.at)
  try{
    const shown=new Notification(note.title,{body:note.body,tag:'tradingagents-watch-auto'})
    shown.onclick=()=>{window.focus();open();shown.close()}
  }catch{/* the line above the pages says it */}
}
/** Reads the check's state for as long as DSH is open and raises one notification for a check that found something. open: leads to the watchlist. */
export function watchAutoNews(open:()=>void,{first=20_000,every=2*60_000}={}) {
  const listener=()=>notify(open)
  listeners.add(listener)
  const soon=setTimeout(()=>void read(),first), timer=setInterval(()=>void read(),every)
  return ()=>{listeners.delete(listener);clearTimeout(soon);clearInterval(timer)}
}

// A notification may be pressed while the panel is not on screen: the wish waits for it.
let wanted=false
const wantedEvent='tradingagents:open-watchlist'
export function wantWatchlist() {wanted=true;window.dispatchEvent(new Event(wantedEvent))}
export function useWatchlistWanted(open:()=>void) {
  useEffect(()=>{
    const go=()=>{if(wanted){wanted=false;open()}}
    go()
    window.addEventListener(wantedEvent,go)
    return ()=>window.removeEventListener(wantedEvent,go)
  },[])
}
