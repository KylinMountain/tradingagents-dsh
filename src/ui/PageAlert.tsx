import React from 'react'
import {moverClock,moverText,moverTone,type Mover} from './mover-events'

/**
 * One thing the owner has not seen, in one line above every page until it is opened or put away. The lines stand together
 * under the market's figures and are cut, never wrapped: there may be three, and the page is below them.
 * more: how many like it there are. Where the line is narrow that count stands for what happened to the newest.
 */
export function PageAlert({label,at,time,name,text,tone,more,open,seen}:{label:string;at:string;time:string;name?:string;text:string;tone?:'up'|'down';more?:string;open?:()=>void;seen:()=>void}){
  return <p className="page-alert" role="status" data-tone={tone} data-more={!!more||undefined}>
    <span className="eyebrow">{label}</span>
    <button type="button" className="page-alert-text" onClick={open}><time dateTime={at}>{time}</time>
      {name&&<strong>{name}</strong>}<span>{text}</span>{more&&<small>{more}</small>}<i aria-hidden="true">查看 ›</i></button>
    <button type="button" className="link-button" onClick={seen}>知道了</button>
  </p>
}

/** A watched stock moved since the owner last looked; fresh: how many such events there are. */
export function MoversAlert({newest,fresh,open,seen}:{newest?:Mover;fresh:number;open?:()=>void;seen:()=>void}){
  return newest?<PageAlert label="自选异动" at={newest.at} time={moverClock(newest)} name={newest.name} text={moverText(newest)} tone={moverTone(newest)}
    more={fresh>1?'等 '+fresh+' 条':undefined} open={open} seen={seen}/>:null
}
