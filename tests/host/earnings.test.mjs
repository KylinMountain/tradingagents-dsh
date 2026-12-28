import assert from 'node:assert/strict'
import test from 'node:test'
import { cloudClient } from '../../src/host/cloud.mjs'
import { dueLines, earningsCalendar, earningsLines, earningsRows } from '../../src/host/earnings.mjs'

const fields=['ts_code','kind','end_date','ann_date','plan_date','plan_date_before','actual_date','revised','type','p_change_min','p_change_max','net_profit_min','net_profit_max','revenue','n_income','n_income_yoy']
const items=[
  ['600519.SH','plan','20261231','20261217','20270108','20270330',null,true,null,null,null,null,null,null,null,null],
  ['300750.SZ','plan','20270331','20261211','20270428',null,null,false,null,null,null,null,null,null,null,null],
  ['300750.SZ','plan','20261231','20261211','20270104',null,null,false,null,null,null,null,null,null,null,null],
  ['300750.SZ','forecast','20261231','20261105',null,null,null,false,'预增',20,40,6000000,7000000,null,null,null],
  ['300750.SZ','forecast','20261231','20261216',null,null,null,true,'预增',30,50,6500000,7500000,null,null,null],
  ['000001.SZ','disclosed','20260930','20260928','20261024',null,'20261024',false,null,null,null,null,null,null,null,null],
  ['000001.SZ','express','20261231','20261215',null,null,null,null,null,null,null,null,null,1.5e11,4.6e10,4.55],
]
const today='2026-12-29'
const objects=rows=>rows.map(row=>Object.fromEntries(fields.map((f,i)=>[f,row[i]])))
const clock=(state={now:Date.parse('2026-12-29T02:00:00Z')})=>Object.assign(()=>state.now,{state})
const list=(...symbols)=>({ok:true,watchlist:{max:30,items:symbols.map(symbol=>({symbol,name:symbol,last:null}))}})

test('the rows become one record a stock: plans by date, the newest announcement of each kind',()=>{
  const got=earningsRows(objects(items),today)
  assert.deepEqual(Object.fromEntries(got),{
    '600519.SH':{next:[{period:'2026-12-31',on:'2027-01-08',before:'2027-03-30'}]},
    '300750.SZ':{next:[{period:'2026-12-31',on:'2027-01-04'},{period:'2027-03-31',on:'2027-04-28'}],
      forecast:{period:'2026-12-31',published:'2026-12-16',type:'预增',change:{min:30,max:50},profit:{min:6500000,max:7500000},revised:true}},
    '000001.SZ':{disclosed:{period:'2026-09-30',on:'2026-10-24'},express:{period:'2026-12-31',published:'2026-12-15',revenue:1.5e11,profit:4.6e10,profitYoY:4.55}},
  })
})

test('what is not known today is dropped, and so is a planned day that has passed',()=>{
  const row=(over)=>({...objects(items)[0],...over})
  const one=(...rows)=>earningsRows(rows,today).get('600519.SH')
  assert.equal(one(row({ann_date:'20261230'})),undefined)
  assert.deepEqual(one(row({plan_date:'20261228'})),{})
  assert.deepEqual(one(row({plan_date:'20261229',plan_date_before:'20261229'})),{next:[{period:'2026-12-31',on:'2026-12-29'}]})
  assert.deepEqual(one({...row({}),kind:'disclosed',actual_date:'20261230'}),{})
  for(const bad of [{ts_code:'x'},{end_date:null},{ann_date:'2026-12-17'},{ann_date:'20261399'}])assert.equal(one(row(bad)),undefined)
  assert.deepEqual(one(row({plan_date:'20270199'}),{...row({}),kind:'forecast',type:null},{...row({}),kind:'other'}),{})
  assert.equal(earningsRows(undefined,today).size,0)
})

test('the conversation is told of plans as plans, and of figures as the company gave them',()=>{
  const got=earningsRows(objects(items),today)
  assert.deepEqual(earningsLines(got.get('600519.SH')),['2026 年年报：预约 2027-01-08 披露，原定 2027-03-30'])
  assert.deepEqual(earningsLines(got.get('300750.SZ')),['2026 年年报：预约 2027-01-04 披露','2027 年一季报：预约 2027-04-28 披露',
    '2026 年年报业绩预告（修正）：预增，净利润同比 30%~50%，净利润 650.00~750.00 亿元（2026-12-16 公告）'])
  assert.deepEqual(earningsLines(got.get('000001.SZ')),['2026 年三季报：已于 2026-10-24 披露',
    '2026 年年报业绩快报：营业收入 1500.00 亿元，净利润 460.00 亿元，净利润同比 +4.55%（2026-12-15 公告）'])
  assert.deepEqual(dueLines([{symbol:'600519.SH',name:'贵州茅台',earnings:got.get('600519.SH')},{symbol:'300750.SZ',name:'宁德时代',earnings:got.get('300750.SZ')},{symbol:'000858.SZ',name:'五粮液'}]),
    ['2027-01-04 宁德时代（300750.SZ）2026 年年报','2027-01-08 贵州茅台（600519.SH）2026 年年报','2027-04-28 宁德时代（300750.SZ）2027 年一季报'])
})

test('a forecast with one end says which end it is, never an exact figure',()=>{
  const said=over=>{
    const row={...objects(items)[4],p_change_min:null,p_change_max:null,net_profit_min:null,net_profit_max:null,revised:false,...over}
    return earningsLines(earningsRows([row],today).get('300750.SZ'))[0].replace(/^2026 年年报业绩预告：|（2026-12-16 公告）$/g,'')
  }
  assert.equal(said({p_change_min:50}),'预增，净利润同比 不低于 50%')
  assert.equal(said({type:'预减',p_change_max:-30.5}),'预减，净利润同比 不高于 -30.5%')
  assert.equal(said({type:'首亏',net_profit_min:-9000}),'首亏，净利润 不低于 -9000 万元')
  assert.equal(said({type:'扭亏',net_profit_max:12000}),'扭亏，净利润 不高于 1.20 亿元')
  assert.equal(said({p_change_min:0,p_change_max:20}),'预增，净利润同比 0%~20%')
  assert.equal(said({p_change_min:50,p_change_max:50}),'预增，净利润同比 50%') // the company gave the one figure for both
})

test('a calendar that hangs does not hold the list: it arrives in a moment, without one',async()=>{
  const alive=setInterval(()=>{},1000)
  try{
    let calls=0
    const client=cloudClient({url:'http://127.0.0.1:1',fetch:(_,{signal})=>{calls++;return new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(signal.reason)))}})
    const calendar=earningsCalendar({cloud:client}), started=performance.now()
    assert.deepEqual(await calendar.onto(list('600519.SH')),list('600519.SH'))
    assert.ok(performance.now()-started<3_500,'waited '+Math.round(performance.now()-started)+' ms')
    // The next view does not wait at all.
    const again=performance.now()
    await calendar.onto(list('600519.SH'))
    assert.ok(performance.now()-again<200)
    assert.equal(calls,1)
  }finally{clearInterval(alive)}
})

test('a stock is asked about once a day, and again after an hour while the service has not refreshed',async()=>{
  const at=clock(), asked=[]
  let refreshed='20261229'
  const cloud={configured:()=>true,async calendar(symbols,asOf){asked.push([symbols.join(),asOf]);return {rows:objects(items),refreshed}}}
  const calendar=earningsCalendar({cloud,clock:at})
  const got=await calendar.onto(list('600519.SH','601318.SH'))
  assert.equal(got.watchlist.items[0].earnings.next[0].on,'2027-01-08')
  assert.deepEqual(got.watchlist.items[1].earnings,{}) // read, and nothing is known
  await Promise.all([calendar.onto(list('600519.SH')),calendar.onto(list('600519.SH','300750.SZ')),calendar.onto(list('300750.SZ'))])
  assert.deepEqual(asked,[['600519.SH,601318.SH',today],['300750.SZ',today]])
  // The next day everything is asked again; the service is still at the day before, so not for the whole day.
  at.state.now+=86_400_000
  await calendar.onto(list('600519.SH'))
  await calendar.onto(list('600519.SH'))
  assert.equal(asked.length,3)
  refreshed='20261230'
  at.state.now+=3_600_001
  await calendar.onto(list('600519.SH'))
  at.state.now+=3_600_001
  await calendar.onto(list('600519.SH'))
  assert.deepEqual(asked.slice(2),[['600519.SH','2026-12-30'],['600519.SH','2026-12-30']])
  // An empty list asks nothing.
  assert.deepEqual(await calendar.onto(list()),list())
  assert.equal(asked.length,4)
})

test('without the calendar the list stands as it was: an older service, a refusal, a failure, no service',async()=>{
  const refused=[[404,'404 page not found'],[404,{code:'NOT_ENABLED'}],[429,{code:'RATE_LIMITED',scope:'network'}],[401,{code:'AUTH_FAILED'}],[503,{code:'UNAVAILABLE'}],[200,{code:0,data:{}}]]
  for(const [status,body] of refused){
    const at=clock(); let calls=0
    const client=cloudClient({url:'http://127.0.0.1:1',clock:at,fetch:async url=>{calls++;assert.match(String(url),/\/v1\/earnings_calendar\?ts_codes=600519\.SH&end_date=20261229$/);return new Response(JSON.stringify(body),{status})}})
    const calendar=earningsCalendar({cloud:client,clock:at}), before=client.status()
    assert.deepEqual(await calendar.onto(list('600519.SH')),list('600519.SH'),JSON.stringify(body))
    await calendar.onto(list('600519.SH'))
    assert.equal(calls,1) // left alone for a while
    assert.deepEqual(client.status(),before) // an extra says nothing of the data service
    at.state.now+=3_600_001
    await calendar.onto(list('600519.SH'))
    assert.equal(calls,2)
  }
  assert.deepEqual(await earningsCalendar({}).onto(list('600519.SH')),list('600519.SH'))
  assert.deepEqual(await earningsCalendar({cloud:{configured:()=>false,calendar(){throw Error('asked')}}}).onto(list('600519.SH')),list('600519.SH'))
  assert.deepEqual(await earningsCalendar({cloud:{configured:()=>true,calendar(){}}}).onto({ok:false,code:'WATCH_FULL'}),{ok:false,code:'WATCH_FULL'})
})

test('the client reads the table and the day it was refreshed',async()=>{
  const client=cloudClient({url:'http://127.0.0.1:1',fetch:async()=>new Response(JSON.stringify({code:0,data:{fields,items,as_of:'20261229'}}),{status:200})})
  const got=await client.calendar(['600519.SH'],today)
  assert.equal(got.refreshed,'20261229')
  assert.equal(got.rows.length,items.length)
  assert.deepEqual(client.status(),{state:'unused'})
})
