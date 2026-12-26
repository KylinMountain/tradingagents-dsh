import React,{useEffect,useState} from 'react'
import type {UpdateState} from './data-api'
import {createUpdateClient,updateSteps} from './update-api'

const readEvery=60*60_000, readAgain=15_000

/** A small mark in the bar while a newer version can be installed. It opens the settings page, which spells out the steps. */
export function UpdateNotice({open}:{open:()=>void}){
  const [client]=useState(createUpdateClient)
  const [update,setUpdate]=useState<UpdateState>()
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
  if(!update?.latest)return null
  return <button type="button" className="update-mark" data-update={update.latest} onClick={open}
    title={'新版本 '+update.latest+'，当前 '+update.current+'。'+updateSteps}>新版本<span> {update.latest}</span></button>
}
