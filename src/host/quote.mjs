import { cloudSource, dailyBar, tableRows } from './cloud.mjs'
import { dayOf } from './market-days.mjs'

// One stock's quote: its recent sessions and its price today, for the panel
// that opens on a stock's name. Looking spends none of the day's research;
// the service counts it by itself (its protocol, "One stock's quote").

const stamp=/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\+08:00$/
const num=value=>typeof value==='number'&&Number.isFinite(value)?value:undefined
export const quotableSymbol=value=>typeof value==='string'&&/^\d{6}\.(?:SH|SZ)$/.test(value)
const spans=[5,20,60]
const maxBars=120

/** Today's price when the service sent a whole one, later than the newest closed session; else nothing. */
function priceNow(row,now,closed) {
  if(!row||typeof row!=='object'||typeof row.trade_time!=='string'||!stamp.test(row.trade_time))return undefined
  const day=row.trade_time.slice(0,10)
  const [price,pct,open,high,low,volume,amount]=[row.price,row.pct_chg,row.open,row.high,row.low,row.volume,row.amount_yi].map(num)
  if(day!==dayOf(now)||day<=closed||[price,pct,open,high,low,volume,amount].includes(undefined)||
    low<=0||low>Math.min(open,price)||high<Math.max(open,price)||volume<=0||amount<0)return undefined
  return {at:row.trade_time,price,pct,open,high,low,volume:Math.round(volume),amount}
}

/**
 * What the panel shows, from the service's reply: the closed bars, the oldest
 * first; the change over 5, 20 and 60 sessions, compounded from each session's
 * own change so that an ex-rights day does not look like a fall; the highest
 * and lowest price of the window; and the days in it on which the previous
 * close was restated. null when there is no usable bar.
 */
export function quoteView(data,symbol,now) {
  const seen=new Set()
  const rows=tableRows({code:0,data}).flatMap(row=>{
    const bar=row.ts_code===symbol?dailyBar(row):null
    if(!bar||bar.low<=0||bar.low>Math.min(bar.open,bar.close)||bar.high<Math.max(bar.open,bar.close)||bar.date>dayOf(now)||seen.has(bar.date))return []
    seen.add(bar.date)
    return [{bar,pct:num(row.pct_chg),previous:num(row.pre_close)}]
  }).sort((a,b)=>a.bar.date.localeCompare(b.bar.date)).slice(-maxBars)
  const last=rows.at(-1)
  if(!last)return null
  const over=n=>{
    const part=rows.slice(-n)
    return part.length===n&&part.every(row=>row.pct!==undefined)?(part.reduce((all,row)=>all*(1+row.pct/100),1)-1)*100:undefined
  }
  const highest=rows.reduce((best,row)=>row.bar.high>best.bar.high?row:best), lowest=rows.reduce((best,row)=>row.bar.low<best.bar.low?row:best)
  const latest=priceNow(data.latest,now,last.bar.date)
  const name=typeof data.name==='string'?data.name.replace(/[<>\p{C}]/gu,'').trim().slice(0,20):''
  return {symbol,...(name?{name}:{}),date:last.bar.date,...(last.pct===undefined?{}:{pct:last.pct}),
    source:cloudSource,adjustment:'unadjusted',bars:rows.map(row=>row.bar),
    moves:spans.flatMap(sessions=>{const pct=over(sessions);return pct===undefined?[]:[{sessions,pct:Math.round(pct*100)/100}]}),
    high:{price:highest.bar.high,date:highest.bar.date},low:{price:lowest.bar.low,date:lowest.bar.date},
    // Prices are quoted to the cent, so half a cent separates a restated close from the same one.
    exRights:rows.flatMap((row,i)=>i&&row.previous>0&&Math.abs(row.previous-rows[i-1].bar.close)>0.005?[row.bar.date]:[]),
    ...(latest?{latest}:{})}
}

const minute=60_000
/** While stocks trade a price is a minute old at most; otherwise nothing changes for a while. */
function freshFor(now) {
  const local=new Date(now+8*3_600_000), m=local.getUTCHours()*60+local.getUTCMinutes()
  return ![0,6].includes(local.getUTCDay())&&m>=565&&m<=905?minute:10*minute
}

/**
 * The quotes looked at today, so that opening a panel again asks nothing. What
 * was read stays good for the day when the service cannot be reached. A service
 * from before quotes is not asked again for a while.
 */
export function quoteReader({cloud,clock=Date.now}={}) {
  const held=new Map(), reading=new Map()
  let left, missingUntil=0
  async function ask(symbol,signal) {
    if(clock()<missingUntil)throw Object.assign(Error('CLOUD_NOT_OFFERED'),{code:'CLOUD_NOT_OFFERED'})
    const now=clock(), kept=held.get(symbol)
    try{
      const reply=await cloud.quote(symbol,signal)
      if(reply.allowance)left=reply.allowance
      const view=reply.data?quoteView(reply.data,symbol,now):null
      held.delete(symbol)
      held.set(symbol,{at:now,view})
      if(held.size>80)held.delete(held.keys().next().value)
      return view
    }catch(error){
      if(error?.code==='CLOUD_NOT_OFFERED')missingUntil=now+10*minute
      if(kept?.view&&dayOf(kept.at)===dayOf(now)&&['CLOUD_UNAVAILABLE','CLOUD_RATE_LIMITED'].includes(error?.code))return kept.view
      throw error
    }
  }
  return async function read(symbol,signal) {
    if(!quotableSymbol(symbol)||!cloud?.configured?.()||typeof cloud.quote!=='function')throw Object.assign(Error('CLOUD_NOT_OFFERED'),{code:'CLOUD_NOT_OFFERED'})
    const kept=held.get(symbol), now=clock()
    let view=kept?.view
    if(!kept||now-kept.at>=freshFor(now)||dayOf(kept.at)!==dayOf(now)){
      const under=reading.get(symbol)??ask(symbol,signal).finally(()=>reading.delete(symbol))
      reading.set(symbol,under)
      view=await under
    }
    return view?{...view,...(left&&Date.parse(left.resetAt)>clock()?{allowance:left}:{})}:null
  }
}
