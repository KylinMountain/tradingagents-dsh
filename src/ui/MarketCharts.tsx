import React,{useState} from 'react'
import {liveLabel,livePhase,signed,toneOf,yi,type IndexCloses,type IndexQuote,type LiveMarket,type MarketSession} from './market-api'
import {linePath,rebased,sharedRange,type Column} from './market-charts'

type Tone='up'|'down'
export type Reading=Readonly<{label:string;value:string;tone?:Tone}>
const short=(date:string)=>date.slice(5)

/**
 * The sessions of a window as columns, the oldest on the left. With `below`
 * a column hangs under the line as well, on the same scale as above it. The
 * line of figures over the chart reads the session under the pointer, and the
 * newest one when nothing is pointed at; a session still in progress is drawn
 * lighter and says when its snapshot was taken.
 */
export function ColumnChart({title,list,top,below,mean,tones,read,scale}:{
  title:string;list:readonly Column[];top:number;below?:boolean;mean?:Readonly<{value:number;label:string}>
  tones?:readonly [Tone?,Tone?];read:(column:Column)=>readonly Reading[];scale:(value:number)=>string
}){
  const [pointed,point]=useState<number>()
  if(list.length<2)return null
  const at=pointed!==undefined&&pointed<list.length?pointed:list.length-1, shown=list[at], n=list.length
  const base=below?50:100, room=below?46:92, height=(value:number|undefined)=>Math.min(value??0,top)/top*room
  const middle=list[Math.floor((n-1)/2)]
  return <figure className="slab chart">
    <figcaption><strong>{title}</strong>
      <p className="chart-read"><time dateTime={shown.date}>{short(shown.date)}{shown.live&&' '+liveLabel(shown.live)}</time>
        {read(shown).map(item=><span key={item.label} data-tone={item.tone}>{item.label} <b>{item.value}</b></span>)}</p>
    </figcaption>
    <div className="chart-plot" data-below={below||undefined} onMouseLeave={()=>point(undefined)}>
      <svg viewBox={'0 0 '+n+' 100'} preserveAspectRatio="none" role="img"
        aria-label={title+'，'+short(list[0].date)+' 至 '+short(list[n-1].date)+'，共 '+n+' 个交易日；逐日数字见页面下方的表格'}>
        {list.map((column,i)=><g key={column.date} data-live={!!column.live||undefined} data-at={i===at||undefined}>
          <rect className="chart-band" x={i} y={0} width={1} height={100}/>
          {!!column.up&&<rect data-tone={tones?.[0]} x={i+.21} width={.58} y={base-height(column.up)} height={height(column.up)}/>}
          {below&&!!column.down&&<rect data-tone={tones?.[1]} x={i+.21} width={.58} y={base} height={height(column.down)}/>}
          <rect className="chart-hit" x={i} y={0} width={1} height={100} onMouseEnter={()=>point(i)} onClick={()=>point(i)}/>
        </g>)}
        <path className="chart-base" d={'M0 '+base+'H'+n}/>
        {mean&&mean.value>0&&mean.value<=top&&<path className="chart-mean" d={'M0 '+(base-height(mean.value))+'H'+n}/>}
      </svg>
      <span className="chart-top">{scale(top)}</span>
      {below&&<span className="chart-bottom">{scale(top)}</span>}
      {mean&&mean.value>0&&mean.value<=top&&<span className="chart-mean-label" style={{top:base-height(mean.value)+'%'}}>{mean.label}</span>}
    </div>
    <div className="chart-axis" aria-hidden="true"><time>{short(list[0].date)}</time>{n>6&&<time>{short(middle.date)}</time>}
      <time>{short(list[n-1].date)}{list[n-1].live&&' '+livePhase(list[n-1].live as string)}</time></div>
  </figure>
}

const spans:readonly (readonly [string,'ret5'|'ret20'|'ret60'])[]=[['5 日','ret5'],['20 日','ret20'],['60 日','ret60']]
/**
 * Each index on a tile of its own: its close, the day's change, and its
 * closes of the window as one line from the first of them, every tile on the
 * same scale so one line can be read against the next. During a session the
 * price is the snapshot's and the line gains its point; the changes over 5,
 * 20 and 60 sessions stay those of the last close.
 */
export function IndexTiles({indices,series,date,live}:{indices:readonly IndexQuote[];series:readonly IndexCloses[];date:string;live?:LiveMarket}){
  const [pointed,point]=useState<Readonly<{name:string;at:number}>>()
  const liveDay=live?.stamp.slice(0,10), liveName=live?livePhase(live.stamp.slice(11,16)):''
  const tiles=indices.map(quote=>{
    const now=live?.quotes.get(quote.name), closes=series.find(index=>index.name===quote.name)
    return {quote,now,points:closes?rebased(closes,now&&liveDay?{date:liveDay,price:now.price}:undefined):[]}
  })
  const range=sharedRange(tiles.map(tile=>tile.points))
  const zero=(range[1]/(range[1]-range[0])*40).toFixed(2)
  return <ul className="index-tiles">{tiles.map(({quote,now,points})=>{
    const pct=now?.pct??quote.pct, last=points.at(-1), first=points[0]
    const at=pointed?.name===quote.name&&pointed.at<points.length?points[pointed.at]:undefined
    return <li className="slab" key={quote.name}>
      <p className="tile-name">{quote.name}<small>{now?liveName:quote.date!==date||live?short(quote.date)+' 收盘':''}</small></p>
      <p className="tile-price"><b>{(now?.price??quote.close).toFixed(2)}</b>{pct!==undefined&&<span data-tone={toneOf(pct)}>{signed(pct)}</span>}</p>
      {points.length>1&&last&&first&&<>
        <div className="tile-line" data-tone={toneOf(last.pct)} onMouseLeave={()=>point(undefined)}
          onMouseMove={event=>{
            const box=event.currentTarget.getBoundingClientRect()
            point({name:quote.name,at:Math.max(0,Math.min(points.length-1,Math.round((event.clientX-box.left)/box.width*(points.length-1))))})
          }}>
          <svg viewBox="0 0 100 40" preserveAspectRatio="none" role="img"
            aria-label={quote.name+' 自 '+short(first.date)+' 起 '+points.length+' 个交易日的收盘走势，累计 '+signed(last.pct)}>
            <path className="chart-base" d={'M0 '+zero+'H100'}/><path className="tile-path" d={linePath(points,range,100,40)}/></svg>
          {at&&<i style={{left:(pointed as {at:number}).at/(points.length-1)*100+'%'}}/>}
        </div>
        <p className="tile-read">{at?<><time dateTime={at.date}>{short(at.date)}</time> {at.live?liveName:'收盘'} {at.close.toFixed(2)}，较 {short(first.date)} <b data-tone={toneOf(at.pct)}>{signed(at.pct)}</b></>
          :<>自 {short(first.date)} 起 {points.length} 个交易日 <b data-tone={toneOf(last.pct)}>{signed(last.pct)}</b></>}</p>
      </>}
      <dl className="tile-spans">{spans.flatMap(([label,key])=>quote[key]===undefined?[]:[<div key={key}><dt>{label}</dt><dd data-tone={toneOf(quote[key] as number)}>{signed(quote[key] as number)}</dd></div>])}</dl>
    </li>
  })}</ul>
}

/** The sessions behind the charts as a table, the newest first: the same figures, for reading one exactly. */
export function SessionTable({sessions}:{sessions:readonly MarketSession[]}){
  const has=(key:keyof MarketSession)=>sessions.some(session=>session[key]!==undefined)
  const count=(value:number|undefined)=>value===undefined?'—':String(value)
  return <details className="chart-table"><summary>逐日数字（{sessions.length} 个交易日）</summary>
    <div className="slab trend-table"><table className="indices">
      <thead><tr><th scope="col">交易日</th><th scope="col">上涨</th><th scope="col">下跌</th><th scope="col">平盘</th>
        {has('medianPct')&&<th scope="col">涨跌中位数</th>}{has('limitUp')&&<th scope="col">涨停</th>}{has('limitDown')&&<th scope="col">跌停</th>}
        {has('limitBroken')&&<th scope="col">炸板</th>}{has('amount')&&<th scope="col">成交额</th>}</tr></thead>
      <tbody>{[...sessions].reverse().map(session=><tr key={session.date}><th scope="row">{session.date}{session.live&&<small>（{liveLabel(session.live)}）</small>}</th>
        <td>{session.advances}</td><td>{session.declines}</td><td>{session.flat}</td>
        {has('medianPct')&&<td>{session.medianPct===undefined?'—':signed(session.medianPct)}</td>}{has('limitUp')&&<td>{count(session.limitUp)}</td>}
        {has('limitDown')&&<td>{count(session.limitDown)}</td>}{has('limitBroken')&&<td>{count(session.limitBroken)}</td>}
        {has('amount')&&<td>{session.amount===undefined?'—':yi(session.amount)}</td>}</tr>)}</tbody></table></div>
  </details>
}
