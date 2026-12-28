import { dayOf, validBaoSymbol, validDay } from './market-days.mjs'

// The earnings calendar of the watched stocks: when each company plans to
// publish its next report, and the forecast (业绩预告) and preliminary result
// (业绩快报) it announced lately. Dates and figures as the companies gave them;
// a planned day is a plan. The service spends no research unit on it.

const dashed=value=>typeof value==='string'&&/^\d{8}$/.test(value)?value.slice(0,4)+'-'+value.slice(4,6)+'-'+value.slice(6):undefined
const day=value=>{const d=dashed(value);return d&&Number.isFinite(Date.parse(d))&&validDay(d)?d:undefined}
const num=value=>typeof value==='number'&&Number.isFinite(value)?value:undefined
const word=value=>typeof value==='string'?value.replace(/<[^>]*>|\s/g,'').slice(0,12):''
const known=object=>Object.fromEntries(Object.entries(object).filter(([,value])=>value!==undefined))
const reports={'03-31':'一季报','06-30':'半年报','09-30':'三季报','12-31':'年报'}
export const reportName=period=>reports[period.slice(5)]??'报告'

/**
 * The service's rows as one record a stock: {next?,disclosed?,forecast?,express?}.
 * next is the reports still to come, the soonest first, each {period,on,before?},
 * before being the day it was planned for until it was moved. Of the forecasts and
 * of the preliminary results the newest is kept. What was announced after today
 * is dropped, and so is a planned day that has passed. A range is {min?,max?}, an
 * end the company did not give being absent; net profit ranges are in 万元, a preliminary result's figures in yuan, changes in percent.
 */
export function earningsRows(rows,today) {
  const bySymbol=new Map()
  for(const r of Array.isArray(rows)?rows:[]){
    const period=day(r?.end_date), published=day(r?.ann_date)
    if(!validBaoSymbol(r?.ts_code)||!period||!published||published>today)continue
    const one=bySymbol.get(r.ts_code)??{}
    bySymbol.set(r.ts_code,one)
    const newer=held=>!held||published>held.published
    if(r.kind==='plan'){
      const on=day(r.plan_date), before=day(r.plan_date_before)
      if(on&&on>=today)(one.next??=[]).push(known({period,on,before:before!==on?before:undefined}))
    }else if(r.kind==='disclosed'){
      const on=day(r.actual_date)
      if(on&&on<=today)one.disclosed={period,on}
    }else if(r.kind==='forecast'&&newer(one.forecast)){
      const type=word(r.type), range=(from,to)=>{const ends=known({min:num(from),max:num(to)});return Object.keys(ends).length?ends:undefined}
      const change=range(r.p_change_min,r.p_change_max), profit=range(r.net_profit_min,r.net_profit_max)
      if(type||change||profit)one.forecast=known({period,published,type:type||undefined,change,profit,revised:r.revised===true||undefined})
    }else if(r.kind==='express'&&newer(one.express)){
      const revenue=num(r.revenue), profit=num(r.n_income)
      if(revenue!==undefined||profit!==undefined)one.express=known({period,published,revenue,profit,profitYoY:num(r.n_income_yoy)})
    }
  }
  for(const one of bySymbol.values())one.next?.sort((a,b)=>a.on.localeCompare(b.on)||a.period.localeCompare(b.period))
  return bySymbol
}

const trim=value=>String(Math.round(value*100)/100)
export const signedPct=value=>(value>=0?'+':'')+value.toFixed(2)+'%'
/** A range in words: both its ends, or which end the company gave. */
const between=({min,max},show,unit)=>min===undefined?'不高于 '+show(max)+unit:max===undefined?'不低于 '+show(min)+unit
  :(show(min)===show(max)?show(min):show(min)+'~'+show(max))+unit
export const pctRange=range=>between(range,v=>trim(v)+'%','')
export const wanRange=range=>Math.max(...Object.values(range).map(Math.abs))>=1e4?between(range,v=>(v/1e4).toFixed(2),' 亿元'):between(range,trim,' 万元')
export const yuan=value=>Math.abs(value)>=1e8?(value/1e8).toFixed(2)+' 亿元':(value/1e4).toFixed(2)+' 万元'

/** One stock's record as sentences, for the conversation. */
export function earningsLines(one) {
  const named=x=>x.period.slice(0,4)+' 年'+reportName(x.period)
  return [
    ...(one.next??[]).map(x=>named(x)+'：预约 '+x.on+' 披露'+(x.before?'，原定 '+x.before:'')),
    ...(one.disclosed?[named(one.disclosed)+'：已于 '+one.disclosed.on+' 披露']:[]),
    ...(one.forecast?[named(one.forecast)+'业绩预告'+(one.forecast.revised?'（修正）':'')+'：'+[one.forecast.type,
      one.forecast.change&&'净利润同比 '+pctRange(one.forecast.change),one.forecast.profit&&'净利润 '+wanRange(one.forecast.profit)].filter(Boolean).join('，')+'（'+one.forecast.published+' 公告）']:[]),
    ...(one.express?[named(one.express)+'业绩快报：'+[one.express.revenue!==undefined&&'营业收入 '+yuan(one.express.revenue),one.express.profit!==undefined&&'净利润 '+yuan(one.express.profit),
      one.express.profitYoY!==undefined&&'净利润同比 '+signedPct(one.express.profitYoY)].filter(Boolean).join('，')+'（'+one.express.published+' 公告）']:[]),
  ]
}

/** Every planned report of the list, the soonest first, as lines. */
export const dueLines=items=>items.flatMap(i=>(i.earnings?.next??[]).map(x=>({on:x.on,line:x.on+' '+i.name+'（'+i.symbol+'）'+x.period.slice(0,4)+' 年'+reportName(x.period)})))
  .sort((a,b)=>a.on.localeCompare(b.on)).map(x=>x.line)

const hour=3_600_000
/**
 * Puts each stock's calendar beside it on a watchlist view. A stock is asked
 * about once a day; again after an hour while the service has not refreshed its
 * own tables that day. The calendar is an extra: a service without it, a
 * refusal or a failure leaves the list as it was, and nothing is asked for a while.
 * @param cloud  {configured(),calendar(codes,asOf,signal)} -> {rows,refreshed?}
 */
export function earningsCalendar({cloud,clock=Date.now,timeoutMs=2_000,restMs=10*60_000}={}) {
  const held=new Map()   // symbol -> {day,until,one}
  let quietUntil=0, tail=Promise.resolve()
  const fresh=(symbol,today)=>{const h=held.get(symbol);return h?.day===today&&clock()<h.until}
  async function fill(symbols,today) {
    const ask=symbols.filter(symbol=>!fresh(symbol,today))
    if(!ask.length||clock()<quietUntil)return
    try{
      const {rows,refreshed}=await cloud.calendar(ask,today,AbortSignal.timeout(timeoutMs))
      const got=earningsRows(rows,today), until=day(refreshed)===today?Infinity:clock()+hour
      for(const symbol of ask)held.set(symbol,{day:today,until,one:got.get(symbol)??{}})
    }catch(error){quietUntil=clock()+(error?.code==='CLOUD_NOT_OFFERED'?hour:restMs)}
  }
  return {
    async onto(result) {
      const items=result?.watchlist?.items
      if(!Array.isArray(items)||!items.length||!cloud?.calendar||!cloud.configured?.())return result
      const today=dayOf(clock()), symbols=items.map(item=>item.symbol).filter(validBaoSymbol)
      // One asking at a time: a second view of the same list finds the answer of the first.
      const work=tail.then(()=>fill(symbols,today))
      tail=work.catch(()=>{})
      await tail
      for(const symbol of held.keys())if(held.get(symbol).day!==today)held.delete(symbol)
      // earnings is there, if empty, once the calendar was read; without it nothing is known.
      return {...result,watchlist:{...result.watchlist,items:items.map(item=>held.has(item.symbol)?{...item,earnings:held.get(item.symbol).one}:item)}}
    },
  }
}
