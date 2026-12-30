import {useEffect, useMemo, useState} from 'react'
import {closedRun, nextResearchPoll, TerminalRequestError} from './client-api'
import type {TerminalHost, TerminalRun} from './terminal-model'

/**
 * Pinned read: changing history selection or closing the rail cannot retarget a live card.
 * `status` is what the conversation says of the study: it is read again when that changes.
 */
export function useResearch(host:TerminalHost|undefined,id:string|undefined,status?:string){
  const [frame,setFrame]=useState<{id:string;run?:TerminalRun;error?:string}>()
  const [epoch,setEpoch]=useState(0)
  useEffect(()=>{
    if(!host||!id)return
    const runId=id
    let active=true
    let timer:number|undefined
    let failures=0
    const later=(delay:number|undefined)=>{if(delay!==undefined)timer=window.setTimeout(poll,delay)}
    async function poll(){
      try{
        const run=await host!.read(runId)
        if(!active)return
        failures=0
        if(!run||run.runId!==runId){
          setFrame({id:runId,error:'暂时无法确认这份研究的进度。'})
          later(nextResearchPoll({missing:true}))
          return
        }
        setFrame({id:runId,run})
        later(nextResearchPoll(run))
      }catch(err){
        if(!active)return
        // Never keep a previous owner's data after a permission or identity change.
        if(err instanceof TerminalRequestError&&['UNAUTHORIZED','FORBIDDEN','OWNER_REQUIRED'].includes(err.code)){
          setFrame({id:runId,error:'当前会话没有访问权限。'})
          return
        }
        const delay=nextResearchPoll({failures:++failures})
        setFrame(previous=>({id:runId,run:previous?.id===runId?previous.run:undefined,
          error:delay===undefined?'这份研究暂时读不到。':'这份研究暂时读不到，正在重新连接。'}))
        later(delay)
      }
    }
    void poll()
    return ()=>{active=false;window.clearTimeout(timer)}
  },[host,id,epoch,status])
  const current=frame?.id===id?frame:undefined
  const read=current?.run, run=useMemo(()=>read&&closedRun(read,status),[read,status])
  return {run,error:current?.error,reload:()=>setEpoch(e=>e+1)}
}
