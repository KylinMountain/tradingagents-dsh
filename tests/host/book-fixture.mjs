import { fileURLToPath } from 'node:url'
import { createBook } from '../../src/host/book.mjs'

export const at=text=>Date.parse(text.replace(' ','T')+':00+08:00')
const isoDay=ms=>new Date(ms+8*3_600_000).toISOString().slice(0,10)
const weekend=day=>[0,6].includes(new Date(day+'T00:00:00Z').getUTCDay())
export const names={'600001.SH':'甲','600002.SH':'乙','600003.SH':'丙'}, [A,B,C]=Object.keys(names)
export const rule={scope:{},where:[{field:'total_mv',max:200}]}
export const strategy='strategy-1'

/**
 * A book over the real store, with a clock, strategies and a service made from a table. 2026-03-02 is a Monday.
 * prices {code:{day:[open,close,adj?]}}: a day left out, the stock did not trade. lists {day:[codes]}: what the strategy
 * found, nothing where it is left out. A session is listed from 16:05, its bars are held from 15:30 and whole from
 * 16:30, or from whole[day]. gone {day:[codes]}: the stocks that no longer meet the strategy.
 */
export function fixture(dir,{now,prices={},lists={},holidays=[],whole={},gone={},ew={}}={}){
  const f={dir,now:typeof now==='number'?now:at(now),asked:[],screened:[],fail:undefined,entitled:true,rule,auto:true,removed:false}
  const sessions=ready=>{
    const days=[]
    for(let day='2026-02-23';day<=isoDay(f.now);day=isoDay(Date.parse(day)+86_400_000))if(!weekend(day)&&!holidays.includes(day)&&f.now>=at(ready(day)))days.push(day)
    return days
  }
  const listed=()=>sessions(day=>day+' 16:05').at(-1)
  const screens={async view(){
    const day=listed(), rows=(lists[day]??[]).map(code=>[code,names[code],'机械','主板',60])
    return {ok:true,screens:{max:30,items:f.removed?[]:[{id:strategy,name:'小市值',rule:f.rule,...(f.auto?{auto:{time:'close',since:'2026-02-01T00:00:00.000Z'}}:{}),result:{date:day,total:rows.length,rows}}]}}
  }}
  async function bars(codes,from,to){
    f.asked.push({codes,from,to})
    if(f.fail)throw Object.assign(Error(f.fail),{code:f.fail})
    const held=sessions(day=>day+' 15:30').filter(day=>day>=from&&day<=to), ready=day=>f.now>=at(whole[day]??day+' 16:30')
    if(held.length>40)throw Object.assign(Error('BAD_REQUEST'),{code:'CLOUD_UNAVAILABLE'})
    const unbroken=held.findIndex(day=>!ready(day)), completeTo=held[(unbroken<0?held.length:unbroken)-1]
    return {sessions:held.map(date=>({date,ewPct:ew[date]??0.1})),...(completeTo?{completeTo}:{}),
      bars:Object.fromEntries(codes.filter(code=>prices[code]).map(code=>[code,held.filter(day=>prices[code][day]).map(date=>{
        const [open,close,adj=1]=prices[code][date], before=Object.keys(prices[code]).sort().filter(day=>day<date).at(-1)
        return {date,open,close,preClose:before?prices[code][before][1]:open,upLimit:null,downLimit:null,adj:ready(date)?adj:null}
      })]))}
  }
  async function screen(sent){
    f.screened.push(sent.scope.codes)
    if(f.fail)throw Object.assign(Error(f.fail),{code:f.fail})
    const day=listed(), rows=sent.scope.codes.filter(code=>!(gone[day]??[]).includes(code))
    return {date:day,total:rows.length,rows:rows.map(code=>[code,names[code],'机械','主板'])}
  }
  const make=()=>createBook({directory:dir,screens,bars,screen,watched:async()=>[],entitled:async()=>f.entitled,clock:()=>f.now})
  f.book=make()
  f.restart=()=>{f.book.close();f.book=make()}
  f.at=async text=>{f.now=at(text);await f.book.tick()}
  /** The account, opened now with these settings and looked at once. */
  f.open=async settings=>{
    const got=await f.book.change({action:'book_open',strategy,...(settings?{settings}:{})})
    await f.book.tick()
    return f.id=got.opened
  }
  f.account=async()=>(await f.book.read(f.id)).account
  f.orders=async()=>(await f.account()).orders.map(order=>[order.decided.slice(5),order.side,names[order.code],order.reason,order.state+(order.why?' '+order.why:'')].join(' '))
  f.trades=async()=>(await f.account()).trades.map(trade=>[trade.session.slice(5),trade.side,names[trade.code],trade.shares,trade.price].join(' '))
  return f
}

/** Prices for every weekday of a stretch: the open a little over the close before. */
export const steady=(from,days,start,step=0.1)=>{
  const out={}
  for(let day=from,close=start,n=0;n<days;day=isoDay(Date.parse(day)+86_400_000)){
    if(weekend(day))continue
    out[day]=[Math.round((close+step/2)*100)/100,close=Math.round((close+step)*100)/100]
    n++
  }
  return out
}
/** What two plugins are made to settle at once: a week of a full book, with sales and purchases on most of its days. */
export const busyWeek={prices:{[A]:steady('2026-03-02',10,10),[B]:steady('2026-03-02',10,20,-0.2),[C]:steady('2026-03-02',10,5,0.05)},
  lists:{'2026-03-02':[A,B],'2026-03-03':[C],'2026-03-04':[A,B,C],'2026-03-05':[B,C],'2026-03-06':[A,C],'2026-03-09':[A,B]}}

// Run by itself it is one plugin: it looks once at the time given, and ends.
if(process.argv[1]===fileURLToPath(import.meta.url)){
  const [dir,now]=process.argv.slice(2), f=fixture(dir,{...busyWeek,now:Number(now)})
  await f.book.tick()
  f.book.close()
}
