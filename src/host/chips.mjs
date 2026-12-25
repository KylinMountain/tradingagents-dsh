import { validDay } from './market-days.mjs'

// Where a stock's tradable shares were last bought (筹码分布), estimated from
// its daily sessions. Nobody outside the registrar knows what each holder
// paid, so this is the usual arithmetic and no more: a session's turnover is
// the share of the float that changed hands, those shares are taken to have
// been bought across that session's price range, most of them near its
// typical price, and the shares held before it are taken to have been sold in
// proportion. What never changed hands in the sessions given is left out and
// its size is stated, so a stock that trades little is not made to look known.
//
// Prices are in the terms of the last session: across an ex-rights day the
// earlier costs are scaled the way the exchange restated the previous close.

const maxBins=400, minSessions=60, bandCount=20
const cent=value=>Math.round(value*100)/100

/**
 * @param sessions  [{date,high,low,close,preClose?,turnover?}]: prices as traded, turnover in percent of the float
 * @returns the distribution at the last session, or null when fewer than 60 sessions state their turnover, or a session
 *   lacks its prices or (after the first) its restated previous close
 */
export function chipDistribution(sessions) {
  const seen=new Set()
  const days=(Array.isArray(sessions)?sessions:[]).filter(d=>validDay(d?.date)&&!seen.has(d.date)&&seen.add(d.date))
    .sort((a,b)=>a.date.localeCompare(b.date))
  const n=days.length
  if(n<minSessions)return null
  // A session with no usable prices, or one that does not say what the exchange restated the previous close to, cannot be
  // told from an ex-rights day: scaling the earlier costs by a guess would move every one of them, so nothing is estimated.
  if(days.some((d,i)=>!(d.low>0&&d.high>=d.low&&d.close>0)||i>0&&!(d.preClose>0)))return null
  // What a price of each session is in the last session's terms.
  const factor=new Array(n).fill(1)
  for(let i=n-1;i>0;i--){
    const restated=days[i].preClose, before=days[i-1].close
    factor[i-1]=factor[i]*(restated>0&&Math.abs(restated-before)>0.005?restated/before:1)
  }
  const lo=Math.min(...days.map((d,i)=>d.low*factor[i])), hi=Math.max(...days.map((d,i)=>d.high*factor[i]))
  const bins=Math.max(1,Math.min(maxBins,Math.round((hi-lo)/0.01)))
  const step=(hi-lo)/bins||0.01
  const weights=new Float64Array(bins)
  const binOf=price=>Math.min(bins-1,Math.max(0,Math.floor((price-lo)/step)))
  const centre=k=>lo+(k+0.5)*step

  /** The share of the counted chips that cost less than a price, a bin's own taken as spread evenly across it. */
  const below=(price,total)=>{
    const at=(price-lo)/step
    let sum=0
    for(let k=0;k<bins&&k<at;k++)sum+=weights[k]*Math.min(1,at-k)
    return sum/total
  }
  const read=close=>{
    let total=0,cost=0,top=0
    for(let k=0;k<bins;k++){total+=weights[k];cost+=weights[k]*centre(k);if(weights[k]>weights[top])top=k}
    if(!(total>0))return null
    const quantile=q=>{
      let sum=0
      for(let k=0;k<bins;k++){
        const w=weights[k]/total
        if(w>0&&sum+w>=q)return lo+(k+(q-sum)/w)*step
        sum+=w
      }
      return hi
    }
    return {total,avgCost:cost/total,profitPct:below(close,total)*100,peak:centre(top),quantile}
  }

  let known=0
  const earlier=new Map()
  for(let i=0;i<n;i++){
    const d=days[i], f=factor[i]
    if(Number.isFinite(d.turnover)&&d.turnover>=0){
      known++
      const t=Math.min(1,d.turnover/100)
      for(let k=0;k<bins;k++)weights[k]*=1-t
      const low=d.low*f, high=d.high*f, a=binOf(low), b=binOf(high)
      const typical=Math.min(high,Math.max(low,(d.high+d.low+2*d.close)/4*f))
      // A triangle over the session's range with its top at the typical price.
      const shape=[]
      let sum=0
      for(let k=a;k<=b;k++){
        const x=centre(k)
        const v=Math.max(0,x<=typical?(x-low)/Math.max(typical-low,step/2):(high-x)/Math.max(high-typical,step/2))
        shape.push(v);sum+=v
      }
      if(sum>0)for(let k=a;k<=b;k++)weights[k]+=t*shape[k-a]/sum
      else weights[binOf(typical)]+=t
    }
    for(const back of [5,20])if(i===n-1-back){
      const then=read(d.close*f)
      if(then)earlier.set(back,{sessions:back,avgCost:cent(then.avgCost),profitPct:cent(then.profitPct)})
    }
  }
  const last=days[n-1], now=known>=minSessions?read(last.close):null
  if(!now)return null
  const {quantile,total}=now
  // The picture: bands of one round width from about the 1st to the 99th percentile of cost, and what lies beyond each end.
  const raw=(quantile(0.99)-quantile(0.01))/bandCount, power=10**Math.floor(Math.log10(Math.max(raw,1e-9)))
  const width=Math.max(0.01,[1,2,5,10].find(times=>times*power>=raw)*power)
  const first=Math.floor(quantile(0.01)/width+1e-9), count=Math.ceil(quantile(0.99)/width-1e-9)-first
  const edges=count>=2?Array.from({length:count+1},(_,i)=>cent((first+i)*width)):[]
  const bands=edges.length?[{high:edges[0],pct:cent(below(edges[0],total)*100)},
    ...edges.slice(1).map((edge,i)=>({low:edges[i],high:edge,pct:cent((below(edge,total)-below(edges[i],total))*100)})),
    {low:edges.at(-1),pct:cent((1-below(edges.at(-1),total))*100)}]:[]
  const band=(a,b)=>{
    const low=cent(quantile(a)), high=cent(quantile(b))
    return {low,high,concentration:cent((high-low)/(high+low)*100)}
  }
  return {date:last.date,from:days[0].date,sessions:n,known,coverage:cent(total*100),close:last.close,
    avgCost:cent(now.avgCost),profitPct:cent(now.profitPct),peak:cent(now.peak),band90:band(0.05,0.95),band70:band(0.15,0.85),
    earlier:[5,20].flatMap(back=>earlier.get(back)??[]),bands}
}
