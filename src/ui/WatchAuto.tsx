import React,{useEffect,useState} from 'react'
import {autoAlert,autoCost,autoTrouble,checkedAt} from './watch-auto'
import {markAutoSeen,turnAuto,useWatchAuto} from './useWatchAuto'

/** The switch for the check after the close, on the watchlist and in the settings. named: the row beside it has its name already. stocks: how many it takes, where the page knows better. */
export function AutoSwitch({named=false,stocks}:{named?:boolean;stocks?:number}){
  const auto=useWatchAuto()
  const [busy,setBusy]=useState(false), [error,setError]=useState('')
  const trouble=error||autoTrouble(auto)
  async function turn(enabled:boolean){
    setBusy(true);setError('')
    try{await turnAuto(enabled)}catch(e){setError(e instanceof Error?e.message:'DSH 未确认这次操作。')}
    finally{setBusy(false)}
  }
  return <div className="watch-auto" data-watch-auto={auto?.enabled}>
    <label><input type="checkbox" checked={!!auto?.enabled} disabled={!auto||busy} aria-label="收盘后自动检查" onChange={e=>void turn(e.currentTarget.checked)}/>
      <strong>{named?'开启':'收盘后自动检查'}</strong></label>
    <small>{autoCost(stocks??auto?.stocks??0)}</small>
    {trouble&&<p role="status" className="watch-note">{trouble}</p>}
  </div>
}

/** Above every page until it is opened or put away: the checks by themselves found something new. */
export function AutoAlert({open}:{open:()=>void}){
  const auto=useWatchAuto(), text=autoAlert(auto), at=auto?.news?.at
  if(!text||!at)return null
  return <div className="auto-alert"><p className="movers-alert" role="status" data-auto-alert={at}>
    <span className="eyebrow">自动检查</span>
    <button type="button" className="movers-alert-text" onClick={open}><time dateTime={at}>{checkedAt(at)}</time>
      <span>{text}</span><i aria-hidden="true">查看 ›</i></button>
    <button type="button" className="link-button" onClick={()=>void markAutoSeen(at)}>知道了</button>
  </p></div>
}

/** On the watchlist itself the news is on screen: it counts as seen, and the list is read again as the check goes on. */
export function useAutoOnList(reload:()=>void){
  const auto=useWatchAuto(), news=auto?.news?.at, at=auto?.run?.at
  useEffect(()=>{
    if(!news)return
    // A list left open in a window nobody looks at has not been seen.
    const look=()=>{if(!document.hidden)void markAutoSeen(news)}
    look()
    document.addEventListener('visibilitychange',look)
    return ()=>document.removeEventListener('visibilitychange',look)
  },[news])
  useEffect(()=>{if(at)reload()},[at])
}
