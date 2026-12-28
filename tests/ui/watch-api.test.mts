import assert from 'node:assert/strict'
import test from 'node:test'
import {createWatchClient,parseWatchlist,updateRequest,watchCaveat,watchPrice,watchState,WatchAmbiguous,WatchRefusal,
  type WatchItem} from '../../src/ui/watch-api.ts'
import {studyDay} from '../../src/ui/research-activity.ts'
import {studyDatePolicy} from '../../src/host/research-date.mjs'
import {horizonsAsked} from '../../src/host/research-host.mjs'

const check={at:'2026-03-06T08:00:00.000Z',asOf:'2026-03-06',baseRunId:'ta-1',baseAsOf:'2026-03-03',changed:true,
  items:[{id:'fin-2025-12-31',kind:'fin',date:'2026-03-05',text:'2025 年年报'},{id:'news-N1',kind:'news',date:'2026-03-04',text:'新闻'}],
  price:{from:'2026-03-03',to:'2026-03-06',pct:2.94,sessions:3}}
const raw={ok:true,watchlist:{max:30,items:[
  {symbol:'600519.SH',name:'贵州茅台',addedAt:'2026-03-01T00:00:00.000Z',last:{runId:'ta-1',asOf:'2026-03-03',stance:'bullish',outcome:'approved_for_research',mode:'standard'},check},
  {symbol:'000858.SZ',name:'五粮液',last:null,check:null,running:true},
  {symbol:'not a symbol',name:'x'},
  {symbol:'300750.SZ',last:{runId:'ta-2',asOf:'2026-03-01',stance:'strong buy'},check:{at:'x',asOf:'bad'}},
]}}
const json=(value:unknown,status=200)=>new Response(JSON.stringify(value),{status})

test('the watchlist is read strictly: unknown rows, stances and checks are dropped',()=>{
  const list=parseWatchlist(raw)!
  assert.equal(list.max,30)
  assert.deepEqual(list.items.map(i=>i.symbol),['600519.SH','000858.SZ','300750.SZ'])
  assert.deepEqual(list.items[0].last,{runId:'ta-1',asOf:'2026-03-03',stance:'bullish',mode:'standard'})
  assert.deepEqual(list.items[0].check,{...check,missing:[]})
  assert.equal(list.items[1].running,true)
  // A name the Host did not send falls back to the code; an unknown stance is not shown.
  assert.deepEqual(list.items[2],{symbol:'300750.SZ',name:'300750.SZ',last:{runId:'ta-2',asOf:'2026-03-01'},check:null,running:false})
  // "changed" is what the listed items say, not a flag taken on trust.
  assert.equal(parseWatchlist({watchlist:{items:[{symbol:'600519.SH',check:{...check,items:[],changed:true}}]}})!.items[0].check!.changed,false)
  for(const bad of [null,{},{watchlist:{}},{watchlist:{items:'x'}}])assert.equal(parseWatchlist(bad),null)
})

test('each stock gets one line: new, quiet, never studied, not checked, failed or running',()=>{
  const item=(more:Partial<WatchItem>):WatchItem=>({symbol:'600519.SH',name:'贵州茅台',last:{runId:'ta-1',asOf:'2026-03-03'},check:null,running:false,...more})
  const parsed=parseWatchlist(raw)!.items[0].check!
  assert.deepEqual(watchState(item({check:parsed})),{tone:'new',text:'有 2 条新资料'})
  assert.deepEqual(watchState(item({check:{...parsed,items:[],changed:false}})),{tone:'quiet',text:'没有新资料'})
  assert.deepEqual(watchState(item({})),{tone:'unchecked',text:'还没检查'})
  assert.deepEqual(watchState(item({last:null})),{tone:'never',text:'还没研究过'})
  assert.deepEqual(watchState(item({running:true,check:parsed})),{tone:'running',text:'正在研究'})
  const failed=(code:string)=>watchState(item({check:{at:'x',asOf:'2026-03-06',baseRunId:'ta-1',changed:false,items:[],missing:[],code}}))
  assert.deepEqual(failed('CLOUD_QUOTA_EXHAUSTED'),{tone:'failed',text:'研究额度用完了，没能检查'})
  assert.deepEqual(failed('WATCH_NO_DATA'),{tone:'failed',text:'这次没取到资料'})
  assert.deepEqual(failed('CLOUD_UNAVAILABLE'),{tone:'failed',text:'数据服务暂时不可用，没能检查'})
  // A check that found something despite a partial failure still reports what it found.
  assert.equal(watchState(item({check:{...parsed,code:'CLOUD_UNAVAILABLE'}})).tone,'new')
  assert.equal(watchPrice(parsed),'此后 3 个交易日，收盘 +2.94%')
  assert.equal(watchPrice({...parsed,price:{from:'2026-03-03',to:'2026-03-06',pct:-1.5,sessions:1}}),'此后 1 个交易日，收盘 -1.50%')
  assert.equal(watchPrice(null),null)
  // What a quiet check could not see is said beside it.
  assert.equal(watchCaveat({...parsed,missing:['news','announcements']}),'新闻、公告这次没取到，可能有遗漏。')
  assert.equal(watchCaveat(parsed),null)
})

test('updating a study is a plain message to the conversation',()=>{
  const [studied,never,bare]=parseWatchlist(raw)!.items
  assert.equal(updateRequest(studied),'更新研究 贵州茅台 600519，截至今天；上次研究的日期是 2026-03-03，重点看这之后的变化')
  // The Host reads the study's date out of the message: today, not the last study's.
  assert.equal(studyDatePolicy(updateRequest(studied),'2026-03-06T06:00:00Z').selected,'2026-03-06')
  // A study made during a session keeps the time of its snapshot, and the message still names no horizon.
  const spot={at:'2026-03-03T10:02:59+08:00',price:11,pct:1.5}
  const [during]=parseWatchlist({watchlist:{items:[{symbol:'600519.SH',name:'贵州茅台',last:{runId:'r',asOf:'2026-03-03',spot}}]}})!.items
  assert.deepEqual(during.last?.spot,spot)
  assert.equal(studyDay(during.last!),'2026-03-03 盘中 10:02')
  assert.equal(horizonsAsked(updateRequest(during)),undefined)
  assert.equal(updateRequest(never),'分析一下 五粮液 000858')
  assert.equal(updateRequest({...bare,last:null}),'分析一下 300750.SZ')
})

test('the client reads the list, sends one action at a time and reports refusals in plain words',async()=>{
  const seen:{url:string;method?:string;body?:string}[]=[]
  let reply:()=>Response=()=>json(raw)
  const client=createWatchClient(async(url,options)=>{seen.push({url:String(url),method:options?.method,body:options?.body as string|undefined});return reply()})
  assert.equal((await client.read()).items.length,3)
  assert.deepEqual(seen[0],{url:'/api/tradingagents/data?watchlist=1',method:undefined,body:undefined})
  await client.act({action:'watch_check',symbol:'600519.SH'})
  assert.deepEqual(seen[1],{url:'/api/tradingagents/data',method:'POST',body:'{"action":"watch_check","symbol":"600519.SH"}'})
  reply=()=>json({ok:false,code:'WATCH_AMBIGUOUS',matches:[{symbol:'600000.SH',name:'浦发银行'},{symbol:'bad'},{symbol:'600036.SH'}]},422)
  await assert.rejects(client.act({action:'watch',query:'银行'}),(error:unknown)=>error instanceof WatchAmbiguous&&
    JSON.stringify(error.matches)===JSON.stringify([{symbol:'600000.SH',name:'浦发银行'},{symbol:'600036.SH',name:'600036.SH'}]))
  reply=()=>json({ok:false,code:'WATCH_FULL'},422)
  await assert.rejects(client.act({action:'watch',symbol:'600519.SH'}),(error:unknown)=>error instanceof WatchRefusal&&error.code==='WATCH_FULL'&&error.message==='自选股已满，请先移除一些。')
  reply=()=>json({ok:false,code:'WATCH_UNKNOWN_STOCK'},422)
  await assert.rejects(client.act({action:'watch',query:'x'}),{message:'没找到这只股票，请用股票名或 6 位代码。'})
  reply=()=>json({ok:false,code:'DATA_NOT_CONFIGURED'},422)
  await assert.rejects(client.read(),{message:'DSH 还没有设置数据保存位置，请联系部署的人。'})
  reply=()=>json({},403)
  await assert.rejects(client.read(),(error:unknown)=>error instanceof WatchRefusal&&error.code==='FORBIDDEN')
  reply=()=>json({ok:true})
  await assert.rejects(client.read(),{message:'DSH 未确认这次操作。'})
})

test('a check the service refused says so, though the bars kept here gave a price move',()=>{
  const last={runId:'r1',asOf:'2026-12-24'}, price={from:'2026-12-24',to:'2026-12-25',pct:1.2,sessions:1}
  const item=(code?:string)=>({symbol:'600519.SH',name:'贵州茅台',last,running:false,check:{at:'2026-12-28T02:00:00Z',asOf:'2026-12-28',baseRunId:'r1',changed:false,items:[],price,missing:[],...(code?{code}:{})}})
  assert.deepEqual(watchState(item('CLOUD_QUOTA_EXHAUSTED')),{tone:'failed',text:'研究额度用完了，没能检查'})
  for(const code of ['CLOUD_BLOCKED','CLOUD_AUTH_FAILED','CLOUD_DEVICE_LIMIT'])assert.equal(watchState(item(code)).tone,'failed')
  assert.equal(watchState(item()).tone,'quiet')
})
