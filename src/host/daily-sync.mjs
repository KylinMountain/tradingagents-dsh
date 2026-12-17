const dayMs=86_400_000
const zone='Asia/Shanghai'
const formatter=new Intl.DateTimeFormat('sv-SE',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'})
export const dayOf=ms=>formatter.format(new Date(ms))
export const shiftDay=(day,count)=>new Date(Date.parse(day)+count*dayMs).toISOString().slice(0,10)
export const validTime=value=>typeof value==='string'&&/^(?:[01][0-9]|2[0-3]):[0-5][0-9]$/.test(value)
export const validBaoSymbol=value=>typeof value==='string'&&/^(?:(?:600|601|603|605|688)\d{3}\.SH|(?:000|001|002|003|300|301)\d{3}\.SZ)$/.test(value)
const instant=(day,time)=>Date.parse(day+'T'+time+':00+08:00')
// Standard A-share closing auction ends at 15:00 Beijing.
// This is a time bound, not a trading calendar or a sign of available data.
export const standardClose=day=>instant(day,'15:00')

export function dailyRule(value) {
  if(!value||typeof value.enabled!=='boolean'||value.days!=='daily'||value.timezone!==zone||!validTime(value.time))return null
  const {enabled,time,scope,symbol,lookbackDays}=value
  const source=value.source??'directory'
  if(scope==='market'&&source==='directory'&&symbol===undefined&&lookbackDays===undefined)
    return {enabled,time,scope,source,days:'daily',timezone:zone}
  if(scope!=='symbol'||!validBaoSymbol(symbol)||source!=='directory'||lookbackDays!==undefined)return null
  return {enabled,time,scope,source,symbol,days:'daily',timezone:zone}
}
export function nextDue(rule,now,lastDay) {
  const day=dayOf(now),today=instant(day,rule.time)
  return new Date(today>now&&lastDay!==day?today:instant(shiftDay(day,1),rule.time)).toISOString()
}
export function dueToday(rule,{now,startedAt,savedAt,lastDay}) {
  const day=dayOf(now)
  const due=instant(day,rule.time)
  // No catch-up on startup, profile changes, or wake from sleep.
  if(lastDay===day||due<=startedAt||due<=savedAt||now<due||now-due>=30_000)return null
  return day
}
export function scheduledAction(rule,asOf){
  return {action:'sync_market',asOf,scope:rule.scope==='market'?'all':'single',...(rule.symbol?{symbol:rule.symbol}:{})}
}
