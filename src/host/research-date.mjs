// Clock and date authority for newly requested studies; never an intent router.
import {dayOf, shiftDay} from './daily-sync.mjs'
function canonical(y,m,d) {
  if(!/^\d{4}$/.test(y)||!/^\d{1,2}$/.test(m)||!/^\d{1,2}$/.test(d))return
  const iso=y+'-'+m.padStart(2,'0')+'-'+d.padStart(2,'0')
  const value=new Date(iso+'T00:00:00Z')
  return Number.isFinite(value.getTime())&&value.toISOString().slice(0,10)===iso?iso:undefined
}
const absolute=/(?<!\d)(\d{4})[-./年](\d{1,2})[-./月](\d{1,2})(?:日|号)?(?!\d)/gu
export function studyDatePolicy(text,createdAt) {
  const today=dayOf(Date.parse(createdAt))
  const normalized=text.normalize('NFKC')
  const dates=new Set([...normalized.matchAll(absolute)].map(m=>canonical(m[1],m[2],m[3])).filter(Boolean))
  for(const [phrase,offset] of [['今天',0],['昨日',-1],['昨天',-1],['前天',-2],['today',0],['yesterday',-1]]){
    if(normalized.toLowerCase().includes(phrase))dates.add(shiftDay(today,offset))
  }
  return {today, stated:[...dates].sort()}
}
export function resolveStudyDate(policy,raw) {
  if(raw===undefined)return {ok:true,asOf:policy.today}
  if(typeof raw!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(raw)||canonical(...raw.split('-'))!==raw)
    return {ok:false,code:'INVALID_RESEARCH_DATE'}
  if(raw!==policy.today&&!policy.stated.includes(raw))return {ok:false,code:'DATE_NOT_REQUESTED'}
  if(raw>policy.today)return {ok:false,code:'DATE_IN_FUTURE'}
  return {ok:true,asOf:raw}
}
