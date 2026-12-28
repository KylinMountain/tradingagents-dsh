import React,{useEffect,useState} from 'react'
import {createSeriesClient,dayReading,plot,trendFigures,trendGeometry,trendNote,type BoardSeries} from './board-series'
import {Loading} from './Loading'
import {liveLabel,livePhase,toneOf} from './market-api'

const refreshEvery=60_000
const short=(date:string)=>date.slice(5)

/**
 * A board's own trend, over its member list: the mean change of its members, day
 * by day, as one line, with the members' turnover under it. A service that
 * has no such series leaves the page as it is without one.
 */
export function BoardTrend({board}:{board:string}){
  const [read]=useState(()=>createSeriesClient())
  const [view,setView]=useState<BoardSeries|null>()
  const [failed,setFailed]=useState('')
  useEffect(()=>{
    const stop=new AbortController()
    const load=()=>{void read(board,stop.signal).then(value=>{setView(value);setFailed('')})
      .catch(error=>{if(!stop.signal.aborted)setFailed(error instanceof Error?error.message:'暂时读不到这个板块的走势。')})}
    load()
    // The Host keeps what it read, so most of these ask the service nothing: a session under way moves, and a close arrives.
    const timer=setInterval(()=>{if(!document.hidden)load()},refreshEvery)
    return ()=>{stop.abort();clearInterval(timer)}
  },[read,board])
  if(view===null)return null
  if(!view)return failed?<p role="status" className="muted">{failed}</p>:<Loading label="正在读取走势…" rows={4}/>
  return <section className="board-trend" data-board={view.board} aria-label={board+' 走势'}>
    <dl className="stats">{trendFigures(view).map(stat=><div className="slab" key={stat.label}>
      <dt>{stat.label}</dt><dd data-tone={stat.tone}>{stat.value}</dd>{stat.note&&<dd className="stat-note">{stat.note}</dd>}</div>)}</dl>
    <TrendChart view={view}/>
    <p className="muted brief-note">{trendNote(view)}</p>
  </section>
}

/** The line and the turnover on one axis of sessions. The pointer, a tap or the arrow keys pick a session; the newest is read when none is picked. */
function TrendChart({view}:{view:BoardSeries}){
  const [pointed,point]=useState<number>()
  const days=view.days, n=days.length, at=pointed!==undefined&&pointed<n?pointed:n-1, shown=days[at]
  const {path,marks,base,bars,y}=trendGeometry(days)
  const reading=dayReading(shown), when=short(shown.date)+(shown.live?' '+liveLabel(shown.live):'')
  const step:Record<string,number>={ArrowLeft:at-1,ArrowRight:at+1,PageUp:at-20,PageDown:at+20,Home:0,End:n-1}
  return <figure className="slab chart">
    <figcaption><strong>走势与成交额</strong>
      <p className="chart-read"><time dateTime={shown.date}>{when}</time>
        {reading.map(item=><span key={item.label} data-tone={item.tone}>{item.label} <b>{item.value}</b></span>)}</p>
    </figcaption>
    <div className="chart-plot" role="slider" tabIndex={0} aria-label={view.board+' 走势，左右键逐日查看'} aria-valuemin={1} aria-valuemax={n} aria-valuenow={at+1}
      aria-valuetext={when+'，'+reading.map(item=>item.label+' '+item.value).join('，')}
      onMouseLeave={()=>point(undefined)} onBlur={()=>point(undefined)}
      onKeyDown={event=>{
        const to=step[event.key]
        if(to===undefined)return
        event.preventDefault()
        point(Math.max(0,Math.min(n-1,to)))
      }}>
      <svg viewBox={'0 0 '+n+' 100'} preserveAspectRatio="none" aria-hidden="true">
        {days.map((d,i)=><g key={d.date} data-live={!!d.live||undefined} data-at={i===at||undefined}>
          <rect className="chart-band" x={i} y={0} width={1} height={100}/>
          {bars[i]>0&&<rect x={i+.18} width={.64} y={100-bars[i]} height={bars[i]}/>}
        </g>)}
        <path className="chart-base" d={'M0 '+base+'H'+n}/>
        <g className="trend-line" data-tone={toneOf(days[n-1].index-100)} transform={'translate(.5 '+plot.top+')'}><path d={path}/></g>
        {days.map((d,i)=><rect key={d.date} className="chart-hit" x={i} y={0} width={1} height={100} onMouseEnter={()=>point(i)} onClick={()=>point(i)}/>)}
      </svg>
      <i className="trend-dot" style={{left:(at+.5)/n*100+'%',top:y(shown.index)+'%'}}/>
      {marks.map(mark=><span className="trend-mark" key={mark.text} style={{top:mark.at+'%'}} aria-hidden="true">{mark.text}</span>)}
    </div>
    <div className="chart-axis" aria-hidden="true"><time>{short(days[0].date)}</time><time>{short(days[Math.floor((n-1)/2)].date)}</time>
      <time>{short(days[n-1].date)}{days[n-1].live&&' '+livePhase(days[n-1].live as string)}</time></div>
  </figure>
}
