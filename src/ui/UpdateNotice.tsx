import React,{useEffect,useState} from 'react'
import type {UpdateState} from './data-api'
import {createUpdateClient,dismiss,noticeOf,updateSteps} from './update-api'

const readEvery=60*60_000, readAgain=15_000

/** One line under the bar while a newer version can be installed. Put away, it stays away until a still newer one. */
export function UpdateNotice(){
  const [client]=useState(createUpdateClient)
  const [update,setUpdate]=useState<UpdateState>()
  // Put away in this panel, for one that may not keep anything.
  const [away,setAway]=useState<string>()
  const [open,setOpen]=useState(false)
  useEffect(()=>{
    const controller=new AbortController()
    // The Host learns of a version some time after it starts, and a panel may stay open for days.
    const read=()=>{void client.read(controller.signal).then(setUpdate).catch(()=>{})}
    read()
    // The first read sets the Host asking when it has not yet; its answer is there a moment later.
    const again=setTimeout(read,readAgain)
    const visible=()=>{if(!document.hidden)read()}
    document.addEventListener('visibilitychange',visible)
    const timer=setInterval(visible,readEvery)
    return ()=>{document.removeEventListener('visibilitychange',visible);controller.abort();clearTimeout(again);clearInterval(timer)}
  },[client])
  const latest=noticeOf(update)
  if(!update||!latest||latest===away)return null
  return <aside className="update-notice" aria-label="新版本" data-update={latest}>
    <p><span className="eyebrow">更新</span><span>有新版本 {latest}（当前 {update.current}）</span>
      <button type="button" className="link-button" aria-expanded={open} onClick={()=>setOpen(!open)}>{open?'收起':'如何更新'}</button>
      <button type="button" className="link-button" title="这个版本不再提示" onClick={()=>{dismiss(latest);setAway(latest)}}>知道了</button></p>
    {open&&<p className="muted">{updateSteps}</p>}
  </aside>
}
