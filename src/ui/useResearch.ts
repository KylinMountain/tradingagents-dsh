import {useEffect, useState} from 'react'
import {researchRunIsSettled, TerminalRequestError} from './client-api'
import type {TerminalHost, TerminalRun} from './terminal-model'

/** Pinned read: changing history selection or closing the rail cannot retarget a live card. */
export function useResearch(host:TerminalHost|undefined,id:string|undefined,revision?:string){
  const [frame,setFrame]=useState<{id:string;run?:TerminalRun;error?:string}>()
  const [epoch,setEpoch]=useState(0)
  useEffect(()=>{
    if(!host||!id)return
    const runId=id
    let active=true
    let timer:number|undefined
    async function poll(){
      try{
        const run=await host!.read(runId)
        if(!active)return
        if(!run||run.runId!==runId){
          setFrame({id:runId,error:'暂时无法确认这份研究的进度。'})
          timer=window.setTimeout(poll,5000)
          return
        }
        setFrame({id:runId,run})
        if(!researchRunIsSettled(run.status))timer=window.setTimeout(poll,2000)
      }catch(err){
        if(!active)return
        // Never keep a previous owner's data after a permission or identity change.
        if(err instanceof TerminalRequestError&&['UNAUTHORIZED','FORBIDDEN','OWNER_REQUIRED'].includes(err.code)){
          setFrame({id:runId,error:'当前会话没有访问权限。'})
          return
        }
        setFrame(previous=>({id:runId,run:previous?.id===runId?previous.run:undefined,
          error:'这份研究暂时读不到，正在重新连接。'}))
        timer=window.setTimeout(poll,5000)
      }
    }
    void poll()
    return ()=>{active=false;window.clearTimeout(timer)}
  },[host,id,epoch,revision])
  const current=frame?.id===id?frame:undefined
  return {run:current?.run,error:current?.error,reload:()=>setEpoch(e=>e+1)}
}
