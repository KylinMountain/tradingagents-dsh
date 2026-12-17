import {useEffect, useRef, useState} from 'react'
import {acknowledge, hydrate, localTurn, type ConversationPort, type Turn} from './conversation'
import {TerminalRequestError} from './client-api'

const denied=(error:unknown)=>error instanceof TerminalRequestError&&
  ['UNAUTHORIZED','OWNER_REQUIRED','FORBIDDEN'].includes(error.code)

function newRequestId(){
  // DSH Web can be on a LAN over plain HTTP, where randomUUID is not exposed.
  return Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('')
}
function refusalMessage(err:unknown){
  if(!(err instanceof TerminalRequestError))return
  if(err.code==='AUTHORIZED_MODEL_UNAVAILABLE')return '请先在 DSH 中确认可用的模型。'
  if(err.code==='RECEIPT_STORE_UNCONFIGURED')return '请先在 DSH 中配置研究记录的保存目录。'
  if(err.code==='INVALID_INPUT')return '请检查消息内容，最多可以发送 1000 个字符。'
  return '消息未送达，请稍后重试。'
}

/** One ordered, server-backed conversation. Polling recovers replies, never replays a POST. */
export function useConversation(host:ConversationPort|undefined){
  const [rows,setRows]=useState<readonly Turn[]>([])
  const [ready,setReady]=useState(false)
  const [error,setError]=useState('')
  const [forbidden,setForbidden]=useState(false)
  const [epoch,setEpoch]=useState(0)
  const writes=useRef(0)
  const inFlight=useRef(new Set<string>())
  const mounted=useRef(true)
  function revoke(){
    setRows([]);setReady(false);setForbidden(true);setError('当前会话没有访问权限。')
  }
  const refresh=()=>setEpoch(e=>e+1)
  useEffect(()=>{mounted.current=true;return ()=>{mounted.current=false}},[])
  useEffect(()=>{
    if(!host)return
    const controller=new AbortController()
    let timer:number|undefined
    async function poll(){
      const generation=writes.current
      let delay=5000
      try{
        const turns=await host!.conversation(controller.signal)
        if(controller.signal.aborted)return
        if(turns.some(t=>['thinking','running','starting','queued'].includes(t.status)))delay=1500
        if(generation===writes.current){
          setRows(previous=>hydrate(previous,turns))
          setReady(true);setForbidden(false)
          setError('')
        }
      }catch(err){
        if(controller.signal.aborted)return
        if(denied(err)){
          revoke()
        }else setError('暂时无法刷新对话，正在重新连接。')
      }
      if(!controller.signal.aborted)timer=window.setTimeout(poll,delay)
    }
    void poll()
    return ()=>{controller.abort();window.clearTimeout(timer)}
  },[host,epoch])

  function send(text:string,retryId?:string){
    if(!host||forbidden||!text.trim())return false
    // Explicit retries preserve their key. An uncertain submission never creates another job.
    const previous=rows.findLast(row=>localTurn(row)&&row.text===text&&(!retryId||row.requestId===retryId))
    if(previous?.status==='unknown'||previous?.status==='sending'){refresh();return false}
    const requestId=previous?.requestId??retryId??newRequestId()
    if(inFlight.current.has(requestId))return false
    inFlight.current.add(requestId)
    writes.current++
    const pending={requestId,text,status:'sending' as const}
    setRows(old=>previous?acknowledge(old,requestId,pending):[...old,pending])
    void host.send({requestId,text}).then(value=>{
      if(mounted.current)setRows(old=>acknowledge(old,requestId,value))
    }).catch(err=>{
      if(!mounted.current)return
      if(denied(err)){revoke();return}
      const status=err instanceof TerminalRequestError&&err.retrySafe?'refused':'unknown'
      setRows(old=>acknowledge(old,requestId,{requestId,text,status,error:refusalMessage(err)}))
    }).finally(()=>{
      writes.current++
      inFlight.current.delete(requestId)
      if(mounted.current)refresh()
    })
    return true
  }
  return {rows,ready,error,send,refresh,forbidden}
}
