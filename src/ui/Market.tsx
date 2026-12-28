import React,{useEffect,useState} from 'react'
import {DataRefusal} from './data-api'
import {coverDay} from './digest'
import {Loading} from './Loading'
import {breadthBar,breadthStats,createMarketClient,indexTable,liveLabel,liveMarket,moodStats,signed,stateRules,toneOf,trendStats,yi,type MarketSession,type MarketState,type MarketView,type Stat} from './market-api'
import {closedMean,columnTop,columns,signedColumn} from './market-charts'
import {ColumnChart,IndexTiles,SessionTable} from './MarketCharts'
import {SheetSection} from './Sheet'
import {shanghaiDay,spotLabel,useSpot} from './useSpot'
import {Movers} from './Movers'
import {useMovers,useWatched} from './useMovers'
import type {OpenQuote} from './Quote'

function Stats({stats}:{stats:readonly Stat[]}){
  return <dl className="stats">{stats.map(stat=><div className="slab" key={stat.label}>
    <dt>{stat.label}</dt><dd data-tone={stat.tone}>{stat.value}</dd>{stat.note&&<dd className="stat-note">{stat.note}</dd>}</div>)}</dl>
}

/** The state of the last close: its name, the rule that gave it, and how all of them are told apart. */
function State({state,history}:{state:MarketState;history?:readonly string[]}){
  return <SheetSection title="市场状态" caption="STATE" note="按固定规则，给全市场等权指数最近的收盘归一个状态。">
    <div className="slab market-state">
      <p><strong>{state.name}</strong><span>截至 {state.date.slice(5)} 收盘，已持续{state.atLeast?'至少 ':' '}{state.sessions} 个交易日{(state.sessions>1||state.atLeast)&&'（自 '+(state.since.slice(0,4)===state.date.slice(0,4)?state.since.slice(5):state.since)+(state.atLeast?'，更早的数据不足以判断':'')+'）'}</span></p>
      <p>{state.rule}。</p>
    </div>
    {history&&<div className="slab state-history"><h4>历史上处于这个状态之后</h4>
      <ul className="dots">{history.map(line=><li key={line}>{line}。</li>)}</ul>
      <p className="muted">这是对过去的统计，不是对之后的预测。</p></div>}
    <details className="chart-table"><summary>五种状态怎么划分</summary>
      <div className="slab trend-table"><table className="indices">
        <thead><tr><th scope="col">状态</th><th scope="col">20 日均线（较 5 个交易日前）</th><th scope="col">收盘</th></tr></thead>
        <tbody>{stateRules.map(([mean,close,name])=><tr key={name}><th scope="row">{name}</th><td>{mean}</td><td>{close}</td></tr>)}</tbody></table>
        {state.band!==undefined&&<p className="stat-note">均线变动不到 {state.band}% 算走平。等权指数由每个交易日沪深两市全部成交股票涨跌幅的平均值连乘得到，不计涨跌达到 35% 的股票。</p>}</div></details>
  </SheetSection>
}

const refreshEvery=5*60_000
const whole=(value:number)=>Math.round(value).toLocaleString('en-US')
const of=(session:MarketSession|undefined)=>session?{advances:session.advances,declines:session.declines,flat:session.flat}:undefined

/**
 * The market, a section to a question: where the indices have gone, how many
 * stocks rose and fell, and what is usually read as its mood, each over the
 * sessions before the last close as well as at it. During a session the
 * snapshots are laid over the closed figures and say when they were taken.
 * The service's figures as it sends them, and the state its fixed rule gives
 * the closes; the page calls nothing strong or weak and forecasts nothing.
 */
export function Market({ask,quote}:{ask?:(text:string)=>void;quote?:OpenQuote}={}){
  const movers=useMovers(), watched=useWatched()
  const [client]=useState(createMarketClient)
  const [view,setView]=useState<MarketView|null>()
  const [failed,setFailed]=useState(''),[epoch,setEpoch]=useState(0)
  const quotes=useSpot('indices'), broad=useSpot('market')[0]
  useEffect(()=>{
    const stop=new AbortController()
    const read=()=>{void client.market(stop.signal).then(value=>{setView(value);setFailed('')})
      .catch(error=>{if(!stop.signal.aborted)setFailed(error instanceof DataRefusal?error.message:'暂时读不到市场数据，请稍后重试。')})}
    read()
    // The day's close arrives while the page is open: it is asked for again, as the strip above does.
    const timer=setInterval(()=>{if(!document.hidden)read()},refreshEvery)
    return ()=>{stop.abort();clearInterval(timer)}
  },[client,epoch])
  const live=view?liveMarket(view,quotes,broad):undefined, now=live?.session
  const f=view?.figures, bar=breadthBar(of(now)??f), breadth=breadthStats(f), mood=view?moodStats(view):[], trend=view?trendStats(view):[]
  const table=indexTable(view?.indices??[]), day=live?.stamp.slice(0,10)??view?.date??shanghaiDay()
  const sessions=view?.series?[...view.series,...(now&&now.date>(view.series.at(-1)?.date??'')?[now]:[])]:[]
  const counts=columns(sessions,s=>s.advances,s=>s.declines), medians=columns(sessions,s=>signedColumn(s.medianPct)[0],s=>signedColumn(s.medianPct)[1])
  const limits=columns(sessions,s=>s.limitUp,s=>s.limitDown), amounts=columns(sessions,s=>s.amount), amountMean=closedMean(amounts)
  const session=(date:string)=>sessions.find(s=>s.date===date)
  const cover=now?[{name:'上涨',text:now.advances+' 只',tone:'up' as const},{name:'下跌',text:now.declines+' 只',tone:'down' as const},
      ...(now.limitUp===undefined?[]:[{name:'涨停',text:now.limitUp+' 只',tone:'up' as const}]),...(now.limitDown===undefined?[]:[{name:'跌停',text:now.limitDown+' 只',tone:'down' as const}]),
      ...(now.amount===undefined?[]:[{name:'成交额（至 '+now.live+'）',text:yi(now.amount),tone:undefined}])]
    :[...bar.filter(part=>part.tone).map(part=>({name:part.label,text:part.count+' 只',tone:part.tone})),
      ...mood.filter(stat=>['涨停','跌停','两市成交额'].includes(stat.label)).map(stat=>({name:stat.label,text:stat.value,tone:stat.tone}))]
  const closedNote=live&&view?'以下为 '+view.date.slice(5)+' 收盘的数字。':undefined
  // Snapshots of the indices with none of the counts yet: the cover's counts are the last close's, and say so.
  const closedCover=live&&!now&&view?view.date.slice(5)+' 收盘 · ':''
  return <article className="sheet" data-market={view?.date??''} data-live={live?.stamp}>
    <header className="cover" data-sky="noon">
      <div className="cover-line"><i aria-hidden="true"/><span>大盘</span><time dateTime={day}>{coverDay(day)}</time>
        <button type="button" onClick={()=>setEpoch(x=>x+1)}>刷新</button></div>
      <h2>大盘{view&&<time dateTime={live?.stamp??view.date}>{live?spotLabel(live.stamp):view.date.slice(5)+' 收盘'}</time>}</h2>
      {(now||f?.count!==undefined)&&<p className="cover-sub"><span>{closedCover}沪深 {now?now.advances+now.declines+now.flat:f?.count} 只成交</span><span>指数走势 · 涨跌家数 · 情绪</span></p>}
      {cover.length>0&&<dl className="cover-facts">{cover.map(fact=><div key={fact.name}><dt>{fact.name}</dt><dd data-tone={fact.tone}>{fact.text}</dd></div>)}</dl>}
      <p className="cover-note">{live?'盘中数字来自最近一次全市场快照，其余是上一个收盘日的统计':'上一个收盘日的全市场统计'}</p>
    </header>
    <div className="sheet-body">
      {/* The session's events do not wait for the closed figures: they are shown whether or not those were read. */}
      <Movers rows={movers} watched={watched} ask={ask} quote={quote}/>
      {failed&&view&&<p role="status" className="muted">{failed}下面是 {view.date.slice(5)} 收盘时读到的数据。</p>}
      {failed&&!view?<p role="status">{failed}</p>:view===undefined?<Loading label="正在读取市场数据…" rows={8}/>:
        !view?<p className="muted">还没有市场数据。交易日通常从北京时间 16:00 起同步当天的收盘数据。</p>:<div className="digest" key={view.date}>
        {view.state&&<State state={view.state} history={view.stateHistory}/>}
        {(view.indices.length>0||trend.length>0)&&<SheetSection title="指数走势" caption="TREND"
          note={view.indexSeries?'每个指数一条线：近期各交易日的收盘相对区间第一个收盘的涨跌，各图同一纵轴，可以横向比较。5、20、60 日的涨跌截至最近收盘。'
            :'各指数和全市场的收盘相对自身近期的位置：区间涨跌、与均线的距离、离近 60 个交易日最高收盘的距离。'}>
          {view.indexSeries&&<IndexTiles indices={view.indices} series={view.indexSeries} date={view.date} live={live}/>}
          <Stats stats={trend}/>
          {table.rows.length>0&&<details className="chart-table" open={!view.indexSeries}><summary>各指数相对自身近期的位置（{view.date.slice(5)} 收盘）</summary>
            <div className="slab trend-table"><table className="indices">
              <thead><tr><th scope="col">指数</th><th scope="col">收盘</th>{table.spans.map(span=><th scope="col" key={span}>{span}</th>)}</tr></thead>
              <tbody>{table.rows.map(row=><tr key={row.name}><th scope="row">{row.name}{row.date!==view.date&&<small>（{row.date.slice(5)}）</small>}</th><td>{row.close}</td>
                {row.moves.map((move,i)=><td key={i} data-heat={move?move.value>0?'up':move.value<0?'down':undefined:undefined}
                  style={move&&{'--heat':move.heat+'%'} as React.CSSProperties}>{move?.text??'—'}</td>)}</tr>)}</tbody></table></div></details>}
        </SheetSection>}
        {(bar.length>0||breadth.length>0||counts.length>1)&&<SheetSection title="涨跌家数" caption="BREADTH" note="收盘较前收盘上涨、平盘、下跌的股票数，只计有成交的沪深股票。">
          {bar.length>0&&<div className="slab breadth-bar">
            <div role="img" aria-label={bar.map(part=>part.label+' '+part.count+' 只').join('，')}>{bar.map(part=>
              <i key={part.label} data-tone={part.tone} style={{flexGrow:part.share}}/>)}</div>
            <ul>{bar.map(part=><li key={part.label} data-tone={part.tone}><b>{part.count}</b> {part.label} <small>{part.share.toFixed(1)}%</small></li>)}</ul>
            {now?<p className="stat-note">{liveLabel(now.live as string)} 的快照，以收盘后同步的数字为准。</p>
              :closedCover&&<p className="stat-note">{view?.date.slice(5)} 收盘的家数，今天的家数快照还没有取到。</p>}
          </div>}
          <ColumnChart title="逐日上涨与下跌家数" list={counts} top={columnTop(counts)} below tones={['up','down']} scale={whole}
            read={column=>[{label:'上涨',value:String(column.up??0),tone:'up'},{label:'下跌',value:String(column.down??0),tone:'down'},
              {label:'平盘',value:String(session(column.date)?.flat??0)}]}/>
          <ColumnChart title="逐日涨跌中位数" list={medians} top={columnTop(medians)} below tones={['up','down']} scale={value=>value+'%'}
            read={column=>{const value=session(column.date)?.medianPct;return [{label:'涨跌中位数',value:value===undefined?'—':signed(value),tone:value===undefined?undefined:toneOf(value)}]}}/>
          {closedNote&&breadth.length>0&&<p className="muted">{closedNote}</p>}
          <Stats stats={breadth}/>
        </SheetSection>}
        {(mood.length>0||limits.length>1||amounts.length>1)&&<SheetSection title="市场情绪" caption="SENTIMENT" note="常用来看情绪的几组数字：涨跌停、连板、前一日涨停股的表现和成交额。涨跌停按每只股票当日的涨跌停价计。">
          <ColumnChart title="逐日涨停与跌停" list={limits} top={columnTop(limits)} below tones={['up','down']} scale={whole}
            read={column=>{const broken=session(column.date)?.limitBroken;return [{label:'涨停',value:column.up===undefined?'—':String(column.up),tone:'up'},{label:'跌停',value:column.down===undefined?'—':String(column.down),tone:'down'},
              ...(broken===undefined?[]:[{label:'炸板',value:String(broken)}])]}}/>
          <ColumnChart title="逐日两市成交额" list={amounts} top={columnTop(amounts)} scale={yi}
            mean={amountMean===undefined?undefined:{value:amountMean,label:'已收盘 '+amounts.filter(column=>!column.live).length+' 日均值 '+yi(amountMean)}}
            read={column=>[{label:column.live?'截至快照的累计，不能与全天相比':'成交额',value:yi(column.up??0)}]}/>
          {closedNote&&mood.length>0&&<p className="muted">{closedNote}</p>}
          <Stats stats={mood}/>
        </SheetSection>}
        {sessions.length>1&&<SessionTable sessions={sessions}/>}
      </div>}
      <p className="sheet-foot">数据来自 TradingAgents-AShare Cloud。收盘数据在交易日北京时间 16:00 起同步；交易时段内，指数约每 10 秒、涨跌家数约每分钟取一次快照，标有「盘中」或「收盘快照」的数字是快照，以收盘后同步的数字为准。</p>
    </div>
  </article>
}
