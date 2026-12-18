const dayMs=86_400_000
const zone='Asia/Shanghai'
const formatter=new Intl.DateTimeFormat('sv-SE',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'})
export const dayOf=ms=>formatter.format(new Date(ms))
export const shiftDay=(day,count)=>new Date(Date.parse(day)+count*dayMs).toISOString().slice(0,10)
export const daysBetween=(start,end)=>Math.round((Date.parse(end)-Date.parse(start))/dayMs)
export const validDay=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&
  new Date(value+'T00:00:00Z').toISOString().slice(0,10)===value
export const validBaoSymbol=value=>typeof value==='string'&&/^(?:(?:600|601|603|605|688)\d{3}\.SH|(?:000|001|002|003|300|301)\d{3}\.SZ)$/.test(value)
// Standard A-share closing auction ends at 15:00 Beijing.
// This is a time bound, not a trading calendar or a sign of available data.
export const standardClose=day=>Date.parse(day+'T15:00:00+08:00')
