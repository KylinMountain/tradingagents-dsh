// The session's movers: what the service noticed between its sweeps of the
// whole market, and how the panel words it. Each is a statement of what
// happened, with its figures and its time; none says what will happen next.
export type MoverKind='surge'|'plunge'|'volume'|'limit_up'|'limit_down'|'limit_open'
export type Mover={at:string;symbol:string;name:string;kind:MoverKind;price:number;pct:number;change?:number;window?:number;ratio?:number;amount?:number}

export const moverKinds:readonly MoverKind[]=['surge','plunge','volume','limit_up','limit_down','limit_open']
export const moverNames:Record<MoverKind,string>={surge:'快速上涨',plunge:'快速下跌',volume:'成交放大',limit_up:'触及涨停',limit_down:'触及跌停',limit_open:'涨停打开'}
const stamp=/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\+08:00$/
const num=(v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v)

/** The rows of today that are well formed, the newest first, each event once. */
export function parseMovers(rows:unknown,today:string):Mover[] {
  const seen=new Set<string>()
  return (Array.isArray(rows)?rows:[]).flatMap(value=>{
    const r=value as Record<string,unknown>|null
    if(!r||typeof r.trade_time!=='string'||!stamp.test(r.trade_time)||r.trade_time.slice(0,10)!==today||
      typeof r.ts_code!=='string'||!/^\d{6}\.(SH|SZ|BJ)$/.test(r.ts_code)||typeof r.name!=='string'||
      !moverKinds.includes(r.kind as MoverKind)||!num(r.price)||!num(r.pct_chg))return []
    const kind=r.kind as MoverKind
    // A fast move without its size, or a burst without its ratio, has nothing to say.
    if((kind==='surge'||kind==='plunge')&&!(num(r.change_pct)&&num(r.window_min)))return []
    if(kind==='volume'&&!(num(r.volume_ratio)&&num(r.window_min)&&num(r.amount_yi)))return []
    const key=r.trade_time+' '+r.ts_code+' '+kind
    if(seen.has(key))return []
    seen.add(key)
    return [{at:r.trade_time,symbol:r.ts_code,name:r.name||r.ts_code,kind,price:r.price,pct:r.pct_chg,
      ...(num(r.change_pct)?{change:r.change_pct}:{}),...(num(r.window_min)?{window:r.window_min}:{}),
      ...(num(r.volume_ratio)?{ratio:r.volume_ratio}:{}),...(num(r.amount_yi)?{amount:r.amount_yi}:{})}]
  }).sort((a,b)=>a.at<b.at?1:a.at>b.at?-1:0)
}

const minutes=(v:number|undefined)=>Math.max(1,Math.round(v??0))+' 分钟'
/** What happened, in a sentence: the same words the conversation's agent is given. */
export const moverText=(m:Mover)=>m.kind==='surge'||m.kind==='plunge'?minutes(m.window)+'内'+(m.kind==='surge'?'上涨 ':'下跌 ')+Math.abs(m.change??0).toFixed(2)+'%'
  :m.kind==='volume'?minutes(m.window)+'成交 '+(m.amount??0).toFixed(2)+' 亿元，约为当日此前平均速度的 '+(m.ratio??0).toFixed(1)+' 倍'
  :moverNames[m.kind]
/** Which way the price went in the event, for its colour; a burst of turnover and a limit lost have none. */
export const moverTone=(m:Mover):'up'|'down'|undefined=>m.kind==='surge'||m.kind==='limit_up'?'up':m.kind==='plunge'||m.kind==='limit_down'?'down':undefined
export const moverClock=(m:Mover)=>m.at.slice(11,16)
/** Whether a session is under way, or ended within minutes: nothing is noticed over lunch, in the evening or at a weekend, so nothing is asked then. */
export function sessionMinute(now:number):boolean {
  const local=new Date(now+28800000), m=local.getUTCHours()*60+local.getUTCMinutes()
  return ![0,6].includes(local.getUTCDay())&&(m>=570&&m<695||m>=780&&m<905)
}

export type MoverFilter={watched:boolean;kind:MoverKind|'all'}
export function filterMovers(rows:readonly Mover[],filter:MoverFilter,watched:ReadonlySet<string>):Mover[] {
  return rows.filter(m=>(!filter.watched||watched.has(m.symbol))&&(filter.kind==='all'||m.kind===filter.kind))
}
/** How many events there are of each kind, for the filter's labels. */
export function moverCounts(rows:readonly Mover[]):Record<MoverKind|'all',number> {
  const counts={all:rows.length,surge:0,plunge:0,volume:0,limit_up:0,limit_down:0,limit_open:0}
  for(const m of rows)counts[m.kind]++
  return counts
}
/** Each stock's newest event, for the badge beside a watched stock. */
export function latestMovers(rows:readonly Mover[]):Map<string,Mover> {
  const latest=new Map<string,Mover>()
  for(const m of rows)if(!latest.has(m.symbol))latest.set(m.symbol,m)
  return latest
}
/**
 * What the mark above every page says: how many events today, how many of
 * them are of watched stocks, and whether one of those is newer than the
 * last the owner looked at.
 */
export function moverMark(rows:readonly Mover[],watched:ReadonlySet<string>,seen:string):{total:number;mine:number;fresh:number;newest?:Mover} {
  const mine=rows.filter(m=>watched.has(m.symbol)), fresh=mine.filter(m=>m.at>seen)
  return {total:rows.length,mine:mine.length,fresh:fresh.length,...(fresh[0]?{newest:fresh[0]}:{})}
}
