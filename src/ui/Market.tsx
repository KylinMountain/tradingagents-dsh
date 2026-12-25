import React,{useEffect,useState} from 'react'
import {DataRefusal} from './data-api'
import {coverDay} from './digest'
import {Loading} from './Loading'
import {breadthBar,breadthStats,createMarketClient,indexTable,moodStats,trendStats,type MarketView,type Stat} from './market-api'
import {SheetSection} from './Sheet'
import {shanghaiDay} from './useSpot'

function Stats({stats}:{stats:readonly Stat[]}){
  return <dl className="stats">{stats.map(stat=><div className="slab" key={stat.label}>
    <dt>{stat.label}</dt><dd data-tone={stat.tone}>{stat.value}</dd>{stat.note&&<dd className="stat-note">{stat.note}</dd>}</div>)}</dl>
}

/**
 * The market at its last closed session, a section to a question: how many
 * rose and fell, what is usually read as its mood, and where the indices and
 * all stocks stand against their own recent sessions. The service's figures
 * as it sends them; the page calls nothing strong or weak and forecasts nothing.
 */
export function Market(){
  const [client]=useState(createMarketClient)
  const [view,setView]=useState<MarketView|null>()
  const [failed,setFailed]=useState(''),[epoch,setEpoch]=useState(0)
  useEffect(()=>{
    const stop=new AbortController()
    void client.market(stop.signal).then(value=>{setView(value);setFailed('')})
      .catch(error=>{if(!stop.signal.aborted){setView(undefined);setFailed(error instanceof DataRefusal?error.message:'暂时读不到市场数据，请稍后重试。')}})
    return ()=>stop.abort()
  },[client,epoch])
  const f=view?.figures, bar=breadthBar(f), breadth=breadthStats(f), mood=view?moodStats(view):[], trend=view?trendStats(view):[]
  const table=indexTable(view?.indices??[]), day=view?.date??shanghaiDay()
  const cover=[...bar.filter(part=>part.tone).map(part=>({name:part.label,text:part.count+' 只',tone:part.tone})),
    ...mood.filter(stat=>['涨停','跌停','两市成交额'].includes(stat.label)).map(stat=>({name:stat.label,text:stat.value,tone:stat.tone}))]
  return <article className="sheet" data-market={view?.date??''}>
    <header className="cover" data-sky="noon">
      <div className="cover-line"><i aria-hidden="true"/><span>大盘</span><time dateTime={day}>{coverDay(day)}</time>
        <button type="button" onClick={()=>setEpoch(x=>x+1)}>刷新</button></div>
      <h2>大盘{view&&<time dateTime={view.date}>{view.date.slice(5)} 收盘</time>}</h2>
      {f?.count!==undefined&&<p className="cover-sub"><span>沪深 {f.count} 只成交</span><span>涨跌家数 · 情绪 · 趋势</span></p>}
      {cover.length>0&&<dl className="cover-facts">{cover.map(fact=><div key={fact.name}><dt>{fact.name}</dt><dd data-tone={fact.tone}>{fact.text}</dd></div>)}</dl>}
      <p className="cover-note">只列数字，不判断强弱，不构成投资建议</p>
    </header>
    <div className="sheet-body">
      {failed?<p role="status">{failed}</p>:view===undefined?<Loading label="正在读取市场数据…" rows={8}/>:
        !view?<p className="muted">还没有市场数据。交易日通常从北京时间 16:00 起同步当天的收盘数据。</p>:<div className="digest" key={view.date}>
        {(bar.length>0||breadth.length>0)&&<SheetSection title="涨跌家数" caption="BREADTH" note="当日收盘较前收盘上涨、平盘、下跌的股票数，只计有成交的沪深股票。">
          {bar.length>0&&<div className="slab breadth-bar">
            <div role="img" aria-label={bar.map(part=>part.label+' '+part.count+' 只').join('，')}>{bar.map(part=>
              <i key={part.label} data-tone={part.tone} style={{flexGrow:part.share}}/>)}</div>
            <ul>{bar.map(part=><li key={part.label} data-tone={part.tone}><b>{part.count}</b> {part.label} <small>{part.share.toFixed(1)}%</small></li>)}</ul>
          </div>}
          <Stats stats={breadth}/>
        </SheetSection>}
        {mood.length>0&&<SheetSection title="市场情绪" caption="SENTIMENT" note="常用来看情绪的几组数字：涨跌停、连板、前一日涨停股的表现和成交额。涨跌停按每只股票当日的涨跌停价计。">
          <Stats stats={mood}/>
        </SheetSection>}
        {(table.rows.length>0||trend.length>0)&&<SheetSection title="趋势" caption="TREND" note="各指数和全市场的收盘相对自身近期的位置：区间涨跌、与均线的距离、离近 60 个交易日最高收盘的距离。">
          {table.rows.length>0&&<div className="slab trend-table"><table className="indices">
            <thead><tr><th scope="col">指数</th><th scope="col">收盘</th>{table.spans.map(span=><th scope="col" key={span}>{span}</th>)}</tr></thead>
            <tbody>{table.rows.map(row=><tr key={row.name}><th scope="row">{row.name}{row.date!==view.date&&<small>（{row.date.slice(5)}）</small>}</th><td>{row.close}</td>
              {row.moves.map((move,i)=><td key={i} data-heat={move?move.value>0?'up':move.value<0?'down':undefined:undefined}
                style={move&&{'--heat':move.heat+'%'} as React.CSSProperties}>{move?.text??'—'}</td>)}</tr>)}</tbody></table></div>}
          <Stats stats={trend}/>
        </SheetSection>}
      </div>}
      <p className="sheet-foot">最近一个已收盘交易日的数据，来自 TradingAgents-AShare Cloud，交易日通常从北京时间 16:00 起同步；盘中的指数和涨跌家数见页面顶部。</p>
    </div>
  </article>
}
