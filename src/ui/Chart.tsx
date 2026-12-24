import React from 'react'
import type { TerminalChart } from './terminal-model'
const adjustmentLabel:Record<string,string>={unadjusted:'不复权',qfq:'前复权',hfq:'后复权'}

/** Actual authorized OHLC. Color convention is A-share red up/green down. */
export function Chart({value}:{value:TerminalChart}) {
  const bars=value.bars.slice(-28)
  const lastTrade=bars.at(-1)?.date
  if(!lastTrade)return null
  const low=Math.min(...bars.map(b=>b.low)), high=Math.max(...bars.map(b=>b.high))
  const volume=Math.max(1,...bars.map(b=>b.volume))
  const y=(p:number)=>12+105*(high===low?.5:(high-p)/(high-low))
  return <details className="chart" data-market-cutoff={lastTrade} open>
    <summary>
      <span><small>日线行情</small><strong>{value.symbol} · K 线</strong></span>
      <span className="muted">行情截至 <time dateTime={lastTrade}>{lastTrade}</time> · {value.source} · {adjustmentLabel[value.adjustment]??value.adjustment}</span>
    </summary>
    <svg role="img" aria-label={value.symbol+' 经授权的历史开高低收和成交量，红涨绿跌'} viewBox="0 0 620 164" preserveAspectRatio="none">
      {[12,47,82,117].map(line=><path key={line} d={`M0 ${line}H620`} className="price-grid"/>)}
      {bars.map((b,i)=>{
        const x=(i+.5)*620/bars.length, w=Math.min(10,310/bars.length), h=24*b.volume/volume
        return <g key={b.date} className={b.close>=b.open?'up':'down'}><title>{`${b.date} 开 ${b.open} 高 ${b.high} 低 ${b.low} 收 ${b.close} 量 ${b.volume}`}</title><path d={`M${x} ${y(b.high)}V${y(b.low)}`}/><rect x={x-w/2} y={Math.min(y(b.close),y(b.open))} width={w} height={Math.max(1,Math.abs(y(b.close)-y(b.open)))}/><rect opacity=".5" x={x-w/2} y={155-h} height={h} width={w}/></g>
      })}
    </svg>
    <p className="muted">{bars.length} 根 · 红涨 / 绿跌 · 非实时行情</p>
  </details>
}
