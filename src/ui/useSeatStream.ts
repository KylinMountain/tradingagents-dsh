import {useEffect, useState} from 'react'
import type {ConversationPort} from './conversation'
import type {SeatLive} from './seat-stream'

const none:readonly SeatLive[]=[]

/** Working seats, live, while `on`. The stream is presentation only: when it is away the study still shows who works. */
export function useSeatStream(host:ConversationPort|undefined,on:boolean):readonly SeatLive[]{
  const [seats,setSeats]=useState(none)
  useEffect(()=>{
    if(!host?.seats||!on){setSeats(none);return}
    const controller=new AbortController(),{signal}=controller
    let retry:number|undefined,delay=500
    async function open(){
      const started=Date.now()
      let end='closed'
      try{end=await host!.seats!(next=>setSeats(next.length?next:none),signal)}catch{/* The study's own state still shows who is working. */}
      if(signal.aborted)return
      setSeats(none)
      if(end!=='closed')return
      if(Date.now()-started>5000)delay=500
      retry=window.setTimeout(open,delay)
      delay=Math.min(8000,delay*2)
    }
    void open()
    return ()=>{controller.abort();window.clearTimeout(retry);setSeats(none)}
  },[host,on])
  return seats
}
