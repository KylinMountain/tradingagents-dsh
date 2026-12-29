import React from 'react'
import {dueSoon,planText,resultText,type Earnings} from './earnings'

const stripShown=8

/** The watched stocks that plan to report in the next two weeks; nothing when none does. */
export function EarningsStrip({items}:{items:readonly {symbol:string;name:string;earnings?:Earnings}[]}){
  const due=dueSoon(items)
  if(!due.length)return null
  // Cut by stock, so that what is left out is a number of stocks.
  const stocks=[...new Set(due.map(d=>d.symbol))], shown=stocks.slice(0,stripShown)
  return <p className="earnings-strip"><b>两周内预约披露</b>
    {due.filter(d=>shown.includes(d.symbol)).map(d=><span key={d.symbol+d.on}>{d.name} {d.on.slice(5)} {d.report}</span>)}
    {stocks.length>stripShown&&<span>还有 {stocks.length-stripShown} 只</span>}</p>
}

/** One stock's next planned report, and its company's latest forecast or preliminary result. */
export function EarningsLine({of}:{of?:Earnings}){
  const plan=planText(of), result=resultText(of)
  return plan||result?<p className="earnings-line">{plan&&<span className="earnings-plan">{plan}</span>}{result&&<span>{result}</span>}</p>:null
}
