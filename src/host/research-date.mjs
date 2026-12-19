// Date constraints for a new study chosen by the native agent; never an intent router.
import {dayOf, shiftDay} from './market-days.mjs'
function canonical(y,m,d) {
  if(!/^\d{4}$/.test(y)||!/^\d{1,2}$/.test(m)||!/^\d{1,2}$/.test(d))return
  const iso=y+'-'+m.padStart(2,'0')+'-'+d.padStart(2,'0')
  const value=new Date(iso+'T00:00:00Z')
  return Number.isFinite(value.getTime())&&value.toISOString().slice(0,10)===iso?iso:undefined
}

const absolute=/(?<!\d)(\d{4})\s*([\-./年])\s*(\d+)\s*([\-./月])\s*(\d+)(?:\s*[日号])?/gu
const relative=/今天|今日|昨天|昨日|前天|明天|明日|后天|\b(?:day\s+before\s+yesterday|day\s+after\s+tomorrow|today|yesterday|tomorrow)\b/giu
const weekdays=/(上|本|这|下)(?:周|星期)([一二三四五六日天])/gu
const offsets=new Map([
  ['今天',0],['今日',0],['today',0],['昨天',-1],['昨日',-1],['yesterday',-1],
  ['前天',-2],['day before yesterday',-2],['明天',1],['明日',1],['tomorrow',1],['后天',2],['day after tomorrow',2],
])
// These mention time but not one unambiguous calendar date in this contract.
const unresolved=/(?<!\d)\d{4}\s*(?:年\s*\d+\s*月|[-/]\s*\d+(?!\d))|(?<!\d)\d{1,2}\s*月\s*\d{1,2}\s*[日号]|(?:上(?:一?个|一)?|前一?|最近(?:的|一个)?|下(?:一?个)?|当前)交易日|\b(?:previous|last|next)\s+trading\s+day\b/giu
// A decimal or a broad time window only describes the study date if explicitly bound.
const needsAnchor=/(?<!\d)\d{4}\s*\.\s*\d+|(?:上|这|本|下)(?:周|星期)(?:[一二三四五六日天]|末)?/gu
const cutoffBefore=/(?:截至(?:到|至|于)?|截止(?:到|至|于)?(?:日期|日)?|\b(?:as\s+of|cutoff(?:\s+date)?|through))\s*[:：]?\s*(?:北京时间\s*)?[`"'「『“（(]?\s*$/iu
const studyDateBefore=/(?:按|按照)\s*$/u
const studyDateAfter=/^\s*(?:(?:再|重新|继续)\s*)?(?:研究|分析|复盘)/u
const sourceDateBefore=/(?:看了|读了|看到|参考)\s*$/u
const sourceDateAfter=/^\s*(?:发布|发表|披露|公布)的(?:新闻|报道|公告|财报|报告)/u
const cutoffAfter=/^\s*[`"'」』”）)]?\s*(?:为|作为)\s*(?:截止(?:日期|日)?|研究日期)/u
const alternative=/^\s*(?:或(?:者)?|还是|至|到|及|和|与|、|\/|\b(?:or|and|to|through)\b)\s*$/iu

export function studyDatePolicy(text,createdAt) {
  const today=dayOf(Date.parse(createdAt))
  const normalized=text.normalize('NFKC')
  const mentions=[]
  const collect=(pattern,resolve)=> {
    for(const m of normalized.matchAll(pattern)) {
      const index=m.index,end=index+m[0].length
      if(!mentions.some(item=>item.index<end&&item.end>index))mentions.push({index,end,...resolve(m)})
    }
  }
  collect(absolute,([,year,sep,month,sep2,date])=>
    ({date:sep==='年'&&sep2==='月'||sep===sep2?canonical(year,month,date):undefined,format:'absolute'}))
  collect(relative,([phrase])=>({date:shiftDay(today,offsets.get(phrase.toLowerCase().replace(/\s+/g,' '))),format:'relative'}))
  // Shanghai calendar weeks start on Monday. A dated weekday need not be a trading day.
  const weekdayIndex=(new Date(today+'T00:00:00Z').getUTCDay()+6)%7
  collect(weekdays,([,week,weekday])=>({
    date:shiftDay(today,(week==='上'?-7:week==='下'?7:0)-weekdayIndex+'一二三四五六日'.indexOf(weekday==='天'?'日':weekday)),
    format:'relative',
  }))
  collect(unresolved,()=>({format:'unresolved'}))
  collect(needsAnchor,()=>({format:'unresolved',needsAnchor:true}))
  mentions.sort((a,b)=>a.index-b.index)

  // A direct cutoff wins over background references. Adjacent alternative
  // values belong to that same cutoff, not to a new context.
  function boundDates(isBound){
    const dates=[]
    for(let i=0;i<mentions.length;i++){
      const mention=mentions[i],prior=mentions[i-1]
      if(isBound(normalized.slice(0,mention.index),normalized.slice(mention.end))||
        (prior&&dates.at(-1)===prior&&alternative.test(normalized.slice(prior.end,mention.index))))
        dates.push(mention)
    }
    return dates
  }
  const cutoffs=boundDates((before,after)=>cutoffBefore.test(before)||cutoffAfter.test(after))
  const studyDays=boundDates((before,after)=>studyDateBefore.test(before)&&studyDateAfter.test(after))
  const incidental=mention=>sourceDateBefore.test(normalized.slice(0,mention.index))&&sourceDateAfter.test(normalized.slice(mention.end))
  const candidates=cutoffs.length?cutoffs:studyDays.length?studyDays:mentions.filter(mention=>!mention.needsAnchor&&!incidental(mention))
  const stated=[...new Set(candidates.flatMap(({date})=>date?[date]:[]))].sort()
  const invalid=candidates.some(({date,format})=>!date&&format==='absolute')
  const unknown=candidates.some(({format})=>format==='unresolved')
  const selected=stated.length===1&&!invalid&&!unknown?stated[0]:null
  const code=invalid?'INVALID_RESEARCH_DATE':unknown||stated.length>1?'DATE_NEEDS_CLARIFICATION':
    selected&&selected>today?'DATE_IN_FUTURE':null
  return {today,stated,selected,code}
}

export function resolveStudyDate(policy,raw) {
  if(policy.code)return {ok:false,code:policy.code}
  const asOf=policy.selected??policy.today
  if(raw===undefined)return {ok:true,asOf}
  if(typeof raw!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(raw)||canonical(...raw.split('-'))!==raw)
    return {ok:false,code:'INVALID_RESEARCH_DATE'}
  if(raw!==asOf)return {ok:false,code:policy.selected?'DATE_CONFLICT':'DATE_NOT_REQUESTED'}
  return {ok:true,asOf}
}

export function studyDateReply(policy,code) {
  if(code==='DATE_NEEDS_CLARIFICATION'){
    const listed=policy.stated.slice(0,5).join('、')
    return (policy.stated.length>1?'你提到了 '+listed+'。':'')+'这次研究要截至哪一天？请给一个明确的年月日。'
  }
  if(code==='DATE_IN_FUTURE')return '你指定的 '+policy.selected+'（北京时间）还没到，没有开始研究。'
  if(policy.code==='INVALID_RESEARCH_DATE')return '你输入的日期无效。请给出有效的年月日；这次没有开始研究。'
  if(policy.selected)return '你指定的研究日期是 '+policy.selected+'，提交时日期未能对上。这次没有开始研究。'
  return '你没有指定其他日期，本次应按北京时间 '+policy.today+'。提交时日期未能对上，没有开始研究。'
}
