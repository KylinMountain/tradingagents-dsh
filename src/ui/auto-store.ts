import {useEffect,useState} from 'react'

export type Note=Readonly<{at:string;title:string;body:string}>
type WithNews={news?:{at:string}}
/**
 * What the Host does by itself, in one copy for the whole panel: the line above every page, the page it is about and the
 * settings show the same. It is read from the time DSH opens, so its news is told while another page of DSH is in front.
 * note: the system's notification for what is newer than the time given, if any. name: for what is kept in this browser.
 */
export function autoStore<T extends WithNews>({name,read,seen,note}:{name:string;read:()=>Promise<T>;/** at: the news on screen when it was opened or put away; what came since stays. */seen:(at:string)=>Promise<T>;note:(held:T|undefined,notified:string)=>Note|null}){
  let held:T|undefined, asked=0
  const listeners=new Set<()=>void>()
  const tell=()=>listeners.forEach(listener=>listener())
  const keep=(key:string,value:string)=>{try{localStorage.setItem(key,value)}catch{/* kept for this visit only */}}
  const kept=(key:string)=>{try{return localStorage.getItem(key)??''}catch{return ''}}
  const notifiedKey='tradingagents.'+name+'.notified'
  let notified=kept(notifiedKey)
  async function refresh(){
    const mine=++asked
    // A read that could not be made leaves what is on screen.
    const next=await read().catch(()=>undefined)
    if(!next||mine!==asked)return
    held=next;tell()
  }
  function notify(open:()=>void){
    // Another window may have told of it already.
    const told=note(held,[kept(notifiedKey),notified].sort()[1])
    if(!told||!('Notification' in window)||Notification.permission!=='granted')return
    notified=told.at;keep(notifiedKey,told.at)
    try{
      const shown=new Notification(told.title,{body:told.body,tag:'tradingagents-'+name})
      shown.onclick=()=>{window.focus();open();shown.close()}
    }catch{/* the line above the pages says it */}
  }
  // A notification may be pressed while the panel is not on screen: the wish waits for it.
  let wanted=false
  const wantedEvent='tradingagents:open-'+name
  return {
    refresh,
    /** Takes in what an action of the owner's was answered with. */
    async set(act:()=>Promise<T>){asked++;held=await act();tell()},
    /** The Host keeps what has been seen, so it is seen in every window. Until it has said so the line is only out of sight, and comes back if it could not. */
    async markSeen(at:string){
      if(held?.news?.at===at){const {news:_,...rest}=held;held=rest as T;tell()}
      const mine=++asked
      const next=await seen(at).catch(()=>undefined)
      // Not asked again at once: the next regular read says where it stands.
      if(next&&mine===asked){held=next;tell()}
    },
    use():T|undefined{
      const [,turn]=useState(0)
      useEffect(()=>{
        const listener=()=>turn(n=>n+1)
        listeners.add(listener)
        void refresh()
        return ()=>{listeners.delete(listener)}
      },[])
      return held
    },
    /** Reads for as long as DSH is open and raises one notification for each piece of news. open: leads to its page. */
    news(open:()=>void,{first=20_000,every=2*60_000}={}){
      const listener=()=>notify(open)
      listeners.add(listener)
      const soon=setTimeout(()=>void refresh(),first), timer=setInterval(()=>void refresh(),every)
      return ()=>{listeners.delete(listener);clearTimeout(soon);clearInterval(timer)}
    },
    want(){wanted=true;window.dispatchEvent(new Event(wantedEvent))},
    useWanted(open:()=>void){
      useEffect(()=>{
        const go=()=>{if(wanted){wanted=false;open()}}
        go()
        window.addEventListener(wantedEvent,go)
        return ()=>window.removeEventListener(wantedEvent,go)
      },[])
    },
  }
}
/** In a browser the system's notifications need a yes, and the press that turns something on is the moment to ask. */
export function askToNotify(){
  if('Notification' in window&&Notification.permission==='default')void Promise.resolve(Notification.requestPermission()).catch(()=>{}).then(()=>window.dispatchEvent(new Event(answered)))
}
const answered='tradingagents:notification-answered'
const permission=()=>'Notification' in window?Notification.permission:'unsupported'
/** Whether the system's notifications may be shown, as it is now. */
export function useNotifyPermission(){
  const [state,setState]=useState(permission)
  useEffect(()=>{
    const look=()=>setState(permission())
    look()
    window.addEventListener(answered,look);window.addEventListener('focus',look)
    return ()=>{window.removeEventListener(answered,look);window.removeEventListener('focus',look)}
  },[])
  return state
}
/** Where the news is on screen it counts as seen; a page left open in a window nobody looks at has not been. */
export function useSeenHere(at:string|undefined,mark:(at:string)=>Promise<void>){
  useEffect(()=>{
    if(!at)return
    const look=()=>{if(!document.hidden)void mark(at)}
    look()
    document.addEventListener('visibilitychange',look)
    return ()=>document.removeEventListener('visibilitychange',look)
  },[at])
}
