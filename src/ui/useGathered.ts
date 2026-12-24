import {useEffect,useState} from 'react'
import type {Turn} from './conversation'
import type {Gathered} from './study-stream'
import type {TerminalHost} from './terminal-model'

/** What a message's study has gathered so far, until the study itself can be read. The last answer stays through a failed read. */
export function useGathered(host:TerminalHost,turn:Turn):Gathered|undefined{
  const [value,setValue]=useState<Gathered>()
  const id=turn.requestId, thinking=turn.status==='thinking'
  const on=!!host.gathered&&!turn.runId&&!turn.reply&&['thinking','queued','starting'].includes(turn.status)
  useEffect(()=>{
    if(!on)return
    let active=true,timer:number|undefined
    async function poll(){
      const next=await host.gathered!(id).catch(()=>null)
      if(!active)return
      if(next)setValue(next)
      // It only grows while the message is being worked on; after that one read has it all.
      if(thinking||!next)timer=window.setTimeout(poll,thinking?600:3000)
    }
    void poll()
    return ()=>{active=false;window.clearTimeout(timer)}
  },[host,id,on,thinking])
  // A message that ended in a refusal has no study to show.
  return on||turn.runId?value:undefined
}
