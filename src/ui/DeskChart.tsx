import {useSpot,spotLabel,shanghaiDay,type Spot} from './useSpot'
import React,{useLayoutEffect,useMemo,useRef,useState} from 'react'
import {movingAverage,priceTicks} from './desk-model'
import type {TerminalChart} from './terminal-model'

const adjustmentLabel:Record<string,string>={unadjusted:'不复权',qfq:'前复权',hfq:'后复权'}
const averages=[{days:5,mark:'a'},{days:20,mark:'b'}] as const
const quoteAverages=[{days:5,mark:'a'},{days:10,mark:'c'},{days:20,mark:'b'}] as const
const axis=58
const money=(value:number)=>value.toFixed(2)

/**
 * The study's daily bars, as many as the width holds, with volume and two
 * averages of the closes as traded. The pointer or the arrow keys pick a day
 * and its figures replace the last one's. Red up, green down.
 * For a quote it draws every session it is given and the 10-day average too;
 * the day's price is the caller's, who says it above the chart.
 * A study still being gathered takes its snapshot last, so nothing is said of it until then.
 */
export function DeskChart({value,asOf,pinned,gathering,quote}:{value:TerminalChart;asOf?:string;pinned?:string;gathering?:boolean;quote?:{live?:Spot}}){
  const [visible,show]=useState(false)
  const own=useSpot('watch',value.symbol,!quote&&visible&&asOf===shanghaiDay()&&/\.(SH|SZ)$/.test(value.symbol))[0], spot=quote?quote.live:own
  const current=spot&&value.adjustment==='unadjusted'&&spot.trade_time.slice(0,10)>(value.bars.at(-1)?.date??'')?spot:undefined
  const series=current?[...value.bars,{date:current.trade_time.slice(0,10),open:current.open,high:current.high,low:current.low,close:current.price,volume:current.volume}]:value.bars
  const box=useRef<HTMLDivElement>(null)
  const [size,setSize]=useState({width:0,height:0})
  const [picked,setPicked]=useState<number>()
  useLayoutEffect(()=>{
    const node=box.current
    if(!node)return
    const measure=()=>setSize({width:node.clientWidth,height:node.clientHeight})
    const observer=new ResizeObserver(measure)
    observer.observe(node);measure()
    const viewport=new IntersectionObserver(([entry])=>show(entry.isIntersecting))
    viewport.observe(node)
    return ()=>{observer.disconnect();viewport.disconnect()}
  },[])
  const lines=useMemo(()=>(quote?quoteAverages:averages).map(line=>({...line,values:movingAverage(value.bars,line.days)})),[value,!!quote])
  const {width,height}=size, plot=Math.max(0,width-axis)
  const count=quote?series.length:Math.min(series.length,Math.max(20,Math.floor(plot/11))), first=series.length-count
  const bars=series.slice(first), last=bars.at(-1)
  if(!last)return null
  const at=picked!==undefined&&picked<count?picked:count-1, bar=bars[at], tone=(b:typeof bar)=>b.close>=b.open?'up':'down'
  const step=plot/count, body=Math.max(1,Math.min(14,step*.66)), x=(i:number)=>(i+.5)*step
  const volumeTop=height-22-Math.round(height*.17), floor=height-22, priceBottom=volumeTop-12
  const shown=lines.flatMap(line=>line.values.slice(first).filter((v):v is number=>v!==undefined))
  const low=Math.min(...bars.map(b=>b.low),...shown), high=Math.max(...bars.map(b=>b.high),...shown)
  const y=(price:number)=>10+(high===low?.5:(high-price)/(high-low))*(priceBottom-10)
  const most=Math.max(1,...bars.map(b=>b.volume))
  const pick=(event:React.PointerEvent<SVGSVGElement>)=>{
    const left=event.clientX-event.currentTarget.getBoundingClientRect().left
    setPicked(Math.max(0,Math.min(count-1,Math.floor(left/step))))
  }
  // Month starts are the dates worth a label; one that would run into the next is left out.
  let labelled=-99
  const months=bars.flatMap((b,i)=>{
    if(!i||b.date.slice(0,7)===bars[i-1].date.slice(0,7)||x(i)-labelled<58||x(i)>plot-24)return []
    labelled=x(i)
    return [{x:x(i),text:b.date.slice(2,7)}]
  })
  return <div className="desk-chart">
    <p className="desk-read"><time dateTime={bar.date}>{bar.date}</time>
      <span>开 {money(bar.open)}</span><span>高 {money(bar.high)}</span><span>低 {money(bar.low)}</span>
      <b data-tone={tone(bar)}>{current&&at===count-1?'现':'收'} {money(bar.close)}</b><span>量 {(bar.volume/1e4).toFixed(0)} 万股</span>
      {lines.map(line=>{
        // A quote names its lines on the day under way too, with where they stood at the last close.
        const mean=line.values[quote?Math.min(first+at,value.bars.length-1):first+at]
        return mean!==undefined&&<span key={line.days}><i data-line={line.mark}/>MA{line.days} {money(mean)}</span>
      })}
    </p>
    <div className="desk-plot" ref={box}>
      {plot>0&&<svg key={value.symbol+value.asOf} width={width} height={height} role="img" tabIndex={0}
        aria-label={value.symbol+' 日 K 线，'+bars[0].date+' 至 '+last.date+(current?'，最新报价 ':'，最后收盘 ')+money(last.close)+'。左右方向键逐日查看。'}
        onPointerMove={pick} onPointerDown={pick} onPointerLeave={()=>setPicked(undefined)} onBlur={()=>setPicked(undefined)}
        onKeyDown={event=>{
          const move=event.key==='ArrowLeft'?-1:event.key==='ArrowRight'?1:0
          if(!move)return
          event.preventDefault();setPicked(Math.max(0,Math.min(count-1,at+move)))
        }}>
        {priceTicks(low,high).map(price=><g key={price}><path className="grid" d={`M0 ${y(price)}H${plot}`}/>
          {Math.abs(y(price)-y(last.close))>16&&<text x={plot+8} y={y(price)+4}>{price}</text>}</g>)}
        {months.map(month=><text key={month.text} x={month.x} y={height-5} textAnchor="middle">{month.text}</text>)}
        {bars.map((b,i)=>{
          const top=y(Math.max(b.open,b.close)), tall=(floor-volumeTop)*b.volume/most
          return <g key={b.date} data-spot={current&&i===count-1||undefined} data-tone={tone(b)}><path d={`M${x(i)} ${y(b.high)}V${y(b.low)}`}/>
            <rect x={x(i)-body/2} y={top} width={body} height={Math.max(1,y(Math.min(b.open,b.close))-top)}/>
            <rect className="volume" x={x(i)-body/2} y={floor-tall} width={body} height={tall}/></g>
        })}
        {lines.map(line=>{
          const points=line.values.slice(first).flatMap((v,i)=>v===undefined?[]:[x(i)+' '+y(v)])
          return points.length>1&&<path key={line.days} className="average" data-line={line.mark} d={'M'+points.join('L')}/>
        })}
        <g className="close" data-tone={tone(last)}><path d={`M0 ${y(last.close)}H${plot}`}/>
          <rect x={plot+2} y={y(last.close)-10} width={axis-2} height={20} rx={3}/>
          <text x={plot+axis/2+1} y={y(last.close)+4} textAnchor="middle">{money(last.close)}</text></g>
        {picked!==undefined&&<path className="cross" d={`M${x(at)} 4V${floor}`}/>}
      </svg>}
    </div>
    {!quote&&<p className="muted">日线截至 {value.bars.at(-1)?.date} · {adjustmentLabel[value.adjustment]??value.adjustment}</p>}
    {spot&&!quote&&<p className="muted">{spotLabel(spot.trade_time)}　{money(spot.price)} 元（{spot.pct_chg>0?'+':''}{spot.pct_chg}%）{current?' · 虚线为当日快照':''}</p>}
    {pinned&&<p className="muted">研究采用的快照 · {pinned}</p>}
    {spot&&!pinned&&!gathering&&!quote&&<p className="muted">当前报价未纳入本次研究</p>}
  </div>
}
