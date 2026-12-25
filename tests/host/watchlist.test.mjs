import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { changesSince, createWatchlist, maxWatched } from '../../src/host/watchlist.mjs'

const bars=[['2026-03-02',10],['2026-03-03',10.2],['2026-03-04',10.1],['2026-03-05',10.4],['2026-03-06',10.5]].map(([date,close])=>({date,close}))
const items=[
  {id:'market-2026-03-06',publishedOn:'2026-03-06',summary:'日线'},
  {id:'fin-2025-12-31',publishedOn:'2026-03-05',summary:'2025 年年报：归母净利润 10.00 亿元'},
  {id:'notice-A1',publishedOn:'2026-03-03',summary:'公告（2026-03-03）：关于回购股份的公告'},
  {id:'notice-A0',publishedOn:'2026-02-20',summary:'公告（2026-02-20）：旧公告'},
  {id:'news-N1',publishedOn:'2026-03-03',summary:'新闻（2026-03-03）：'+'很长的正文'.repeat(60)},
  {id:'news-N0',publishedOn:'2026-03-03',summary:'新闻（2026-03-03）：研究时已经有的新闻'},
  {id:'gap-2026-03-06',summary:'自动取证说明'},
]

test('what is new is what was published after the study, and how far the close has moved',()=>{
  const base={asOf:'2026-03-03',evidenceIds:new Set(['news-N0','notice-A0','market-2026-03-03'])}
  const got=changesSince(base,items,bars)
  assert.equal(got.changed,true)
  // The report came after the study. The announcement and one news item are dated on the
  // study's own day but were not in it. Prices, the gap note and older items are not news.
  assert.deepEqual(got.items.map(i=>[i.id,i.kind,i.date]),
    [['fin-2025-12-31','fin','2026-03-05'],['notice-A1','notice','2026-03-03'],['news-N1','news','2026-03-03']])
  assert.ok(got.items[2].text.length<=160&&got.items[2].text.endsWith('…'))
  // The kind and date are already beside each item, so its own "公告（date）：" lead is dropped; a report keeps its title.
  assert.deepEqual(got.items.slice(0,2).map(i=>i.text),['2025 年年报：归母净利润 10.00 亿元','关于回购股份的公告'])
  assert.ok(got.items[2].text.startsWith('很长的正文'))
  assert.deepEqual(got.price,{from:'2026-03-03',to:'2026-03-06',pct:2.94,sessions:3})
  // Nothing published since: not changed, and the price is still stated.
  const quiet=changesSince({asOf:'2026-03-05',evidenceIds:new Set(['fin-2025-12-31'])},items,bars)
  assert.deepEqual(quiet,{changed:false,items:[],price:{from:'2026-03-05',to:'2026-03-06',pct:0.96,sessions:1}})
  // A study on the latest session has no later close to compare with.
  assert.deepEqual(changesSince({asOf:'2026-03-06',evidenceIds:new Set()},[],bars),{changed:false,items:[]})
  // A study on a day without a bar is measured from the session before it.
  assert.equal(changesSince({asOf:'2026-03-01',evidenceIds:new Set()},[],[{date:'2026-02-27',close:8},...bars]).price.from,'2026-02-27')
  // One made during a session is measured from the price it saw, not from that day's close: 10.0 the day before, 10.1 at the snapshot.
  const during={asOf:'2026-03-03',evidenceIds:new Set(),spot:{at:'2026-03-03T10:02:59+08:00',price:10.1,pct:1}}
  assert.deepEqual(changesSince(during,[],bars.slice(0,2)).price,{from:'2026-03-03',to:'2026-03-03',pct:0.99,sessions:1})
  assert.deepEqual(changesSince(during,[],bars).price,{from:'2026-03-03',to:'2026-03-06',pct:3.96,sessions:4})
  assert.equal(changesSince({...during,spot:undefined},[],bars.slice(0,2)).price,undefined)
  // Until that session closes there is nothing to compare with.
  assert.equal(changesSince(during,[],bars.slice(0,1)).price,undefined)
  // A dividend on 03-05 took 0.2 off the previous close: the fall it caused is not a move of the stock.
  assert.deepEqual(changesSince(base,items,bars,[{date:'2026-03-05',preClose:9.9}]).price,{from:'2026-03-03',to:'2026-03-06',pct:5.02,sessions:3})
  // One on or before the study's own session is already in its close.
  assert.equal(changesSince(base,items,bars,[{date:'2026-03-03',preClose:5}]).price.pct,2.94)
  // Never studied: nothing to compare with.
  assert.deepEqual(changesSince(undefined,items,bars),{changed:false,items:[]})
})

async function fixture(t,resolve) {
  const dir=await mkdtemp(join(tmpdir(),'ta-watch-'))
  t.after(()=>rm(dir,{recursive:true,force:true}))
  const state={now:Date.parse('2026-03-06T08:00:00Z'),history:[],views:{},evidence:{items,collection:[]},cloud:undefined,calls:[]}
  const stocks=[{symbol:'600519.SH',name:'贵州茅台'},{symbol:'000858.SZ',name:'五粮液'},{symbol:'600000.SH',name:'浦发银行'},{symbol:'600036.SH',name:'招商银行'}]
  const list=createWatchlist({directory:dir,clock:()=>state.now,
    resolve:resolve??(async query=>stocks.filter(s=>query.includes(s.name)||query.includes(s.symbol.slice(0,6))||query==='银行'&&s.name.endsWith('银行'))),
    history:async()=>state.history,read:async runId=>state.views[runId],
    chart:async input=>{state.calls.push(['chart',input.symbol,input.asOf]);return {symbol:input.symbol,asOf:'2026-03-06',bars}},
    evidence:async input=>{state.calls.push(['evidence',input.symbol,input.asOf,!!input.chart]);if(state.evidence instanceof Error)throw state.evidence;return state.evidence},
    cloudStatus:()=>state.cloud})
  const study=(runId,asOf,more={})=>{
    state.history.push({runId,symbol:'600519.SH',asOf,status:'completed'})
    state.views[runId]={asOf,outcome:'approved_for_research',mode:'standard',evidence:[{id:'news-N0',summary:'x'}],
      report:{kind:'published',proposal:{stance:'bullish'}},...more}
  }
  return {dir,state,list,study}
}

test('the owner adds stocks by name or code, removes them, and the list survives a restart',async t=>{
  const f=await fixture(t)
  assert.deepEqual((await f.list.view()).watchlist,{items:[],max:maxWatched})
  let got=await f.list.change({action:'watch',query:'茅台 贵州茅台'})
  assert.deepEqual(got.watchlist.items,[{symbol:'600519.SH',name:'贵州茅台',addedAt:'2026-03-06T08:00:00.000Z',last:null,check:null}])
  got=await f.list.change({action:'watch',symbol:'000858.SZ'})
  assert.deepEqual(got.watchlist.items.map(i=>[i.symbol,i.name]),[['600519.SH','贵州茅台'],['000858.SZ','五粮液']])
  // Adding it again changes nothing.
  assert.equal((await f.list.change({action:'watch',symbol:'000858.SZ'})).watchlist.items.length,2)
  // A text that names two stocks is asked back; one that names none is refused.
  assert.deepEqual(await f.list.change({action:'watch',query:'银行'}),
    {ok:false,code:'WATCH_AMBIGUOUS',matches:[{symbol:'600000.SH',name:'浦发银行'},{symbol:'600036.SH',name:'招商银行'}]})
  assert.deepEqual(await f.list.change({action:'watch',query:'不存在的公司'}),{ok:false,code:'WATCH_UNKNOWN_STOCK'})
  // A loose match does not compete with a stock named outright, and is enough when it is the only one.
  const word={symbol:'000061.SZ',name:'农 产 品',loose:true}, loose=await fixture(t,async query=>query==='农产品'?[word]:[word,{symbol:'600598.SH',name:'北大荒'}])
  assert.deepEqual((await loose.list.change({action:'watch',query:'做农产品的北大荒'})).watchlist.items.map(i=>i.symbol),['600598.SH'])
  assert.deepEqual((await loose.list.change({action:'watch',query:'农产品'})).watchlist.items.map(i=>i.symbol),['600598.SH','000061.SZ'])
  for(const bad of [{action:'watch',symbol:'AAPL'},{action:'watch'},{action:'watch',symbol:'600519.SH',extra:1},{action:'unwatch',symbol:'x'},
    {action:'watch_check'},{action:'other',symbol:'600519.SH'},null])
    assert.equal((await f.list.change(bad)).ok,false)
  // A code the name list does not know is still watched, under its code.
  assert.equal((await f.list.change({action:'watch',symbol:'300750.SZ'})).watchlist.items.at(-1).name,'300750.SZ')
  got=await f.list.change({action:'unwatch',symbol:'000858.SZ'})
  assert.deepEqual(got.watchlist.items.map(i=>i.symbol),['600519.SH','300750.SZ'])
  const again=createWatchlist({directory:f.dir,history:async()=>[]})
  assert.deepEqual((await again.view()).watchlist.items.map(i=>i.symbol),['600519.SH','300750.SZ'])
  assert.equal(JSON.parse(await readFile(join(f.dir,'watchlist.json'),'utf8')).version,1)
  // A damaged file reads as an empty list instead of breaking the panel.
  await writeFile(join(f.dir,'watchlist.json'),'{not json')
  assert.deepEqual((await again.view()).watchlist.items,[])
  // Without a data directory there is no list.
  assert.deepEqual(await createWatchlist({}).view(),{ok:false,code:'DATA_NOT_CONFIGURED'})
  assert.deepEqual(await createWatchlist({}).change({action:'watch',symbol:'600519.SH'}),{ok:false,code:'DATA_NOT_CONFIGURED'})
})

test('the list holds thirty stocks',async t=>{
  const f=await fixture(t)
  await writeFile(join(f.dir,'watchlist.json'),JSON.stringify({version:1,
    items:Array.from({length:maxWatched},(_,i)=>({symbol:'600'+String(100+i)+'.SH',name:'n'+i,addedAt:'2026-01-01T00:00:00.000Z'}))}))
  assert.deepEqual(await f.list.change({action:'watch',symbol:'600519.SH'}),{ok:false,code:'WATCH_FULL'})
  assert.equal((await f.list.change({action:'watch',symbol:'600100.SH'})).ok,true,'one already watched is not a new entry')
})

test('each stock shows its last finished study; a check says what is new since then',async t=>{
  const f=await fixture(t)
  await f.list.change({action:'watch',symbol:'600519.SH'})
  // Never studied: the check gathers today's evidence and has nothing to compare it with.
  let got=await f.list.change({action:'watch_check',symbol:'600519.SH'})
  assert.deepEqual(f.state.calls,[['chart','600519.SH','2026-03-06'],['evidence','600519.SH','2026-03-06',true]])
  assert.deepEqual(got.watchlist.items[0].check,{at:'2026-03-06T08:00:00.000Z',asOf:'2026-03-06',baseRunId:null,changed:false,items:[]})
  assert.equal(got.watchlist.items[0].last,null)
  // A failed or running study is not "the last study".
  f.state.history.push({runId:'ta-failed',symbol:'600519.SH',asOf:'2026-03-02',status:'failed'},{runId:'ta-live',symbol:'600519.SH',asOf:'2026-03-06',status:'running'})
  got=await f.list.view()
  assert.equal(got.watchlist.items[0].last,null)
  assert.equal(got.watchlist.items[0].running,true)
  f.state.history.pop()
  // A finished one is, with its stance; the earlier check was about "no study" and is retired.
  f.study('ta-1','2026-03-03')
  got=await f.list.view()
  assert.deepEqual(got.watchlist.items[0].last,{runId:'ta-1',asOf:'2026-03-03',stance:'bullish',outcome:'approved_for_research',mode:'standard'})
  assert.equal(got.watchlist.items[0].check,null)
  assert.equal(got.watchlist.items[0].running,undefined)
  got=await f.list.change({action:'watch_check',symbol:'600519.SH'})
  const check=got.watchlist.items[0].check
  assert.equal(check.baseRunId,'ta-1')
  assert.equal(check.baseAsOf,'2026-03-03')
  assert.equal(check.changed,true)
  assert.deepEqual(check.items.map(i=>i.id),['fin-2025-12-31','notice-A1','news-N1'])
  assert.deepEqual(check.price,{from:'2026-03-03',to:'2026-03-06',pct:2.94,sessions:3})
  // The check is kept until a newer study of the stock finishes.
  assert.deepEqual((await createWatchlist({directory:f.dir,history:async()=>f.state.history,read:async id=>f.state.views[id]}).view()).watchlist.items[0].check,check)
  f.study('ta-2','2026-03-06',{report:{kind:'published',proposal:{stance:'neutral'}},outcome:'unreviewed',mode:'quick'})
  got=await f.list.view()
  assert.deepEqual(got.watchlist.items[0].last,{runId:'ta-2',asOf:'2026-03-06',stance:'neutral',outcome:'unreviewed',mode:'quick'})
  assert.equal(got.watchlist.items[0].check,null)
  // A stock that is not watched cannot be checked.
  assert.deepEqual(await f.list.change({action:'watch_check',symbol:'000858.SZ'}),{ok:false,code:'WATCH_UNKNOWN_STOCK'})
})

test('a check that could not gather says why; a kind that could not be fetched is named',async t=>{
  const f=await fixture(t)
  await f.list.change({action:'watch',symbol:'600519.SH'})
  f.study('ta-1','2026-03-03')
  // Quota spent during this check.
  f.state.evidence=undefined
  f.state.cloud={state:'error',code:'CLOUD_QUOTA_EXHAUSTED',at:new Date(f.state.now+1).toISOString()}
  let check=(await f.list.change({action:'watch_check',symbol:'600519.SH'})).watchlist.items[0].check
  assert.deepEqual(check,{at:'2026-03-06T08:00:00.000Z',asOf:'2026-03-06',baseRunId:'ta-1',baseAsOf:'2026-03-03',code:'CLOUD_QUOTA_EXHAUSTED'})
  // An old error is not this check's; nothing gathered is just "no data".
  f.state.cloud={state:'error',code:'CLOUD_UNAVAILABLE',at:'2026-03-01T00:00:00.000Z'}
  f.state.evidence=new Error('down')
  check=(await f.list.change({action:'watch_check',symbol:'600519.SH'})).watchlist.items[0].check
  assert.equal(check.code,'WATCH_NO_DATA')
  // News could not be fetched: what came back is compared, and the missing kind is named.
  f.state.cloud=undefined
  f.state.evidence={items:items.filter(i=>!i.id.startsWith('news-')),collection:[{kind:'fundamentals',status:'ok'},{kind:'announcements',status:'none'},{kind:'news',status:'unavailable'},{kind:'valuation',status:'unavailable'}]}
  check=(await f.list.change({action:'watch_check',symbol:'600519.SH'})).watchlist.items[0].check
  assert.deepEqual(check.items.map(i=>i.id),['fin-2025-12-31','notice-A1'])
  assert.deepEqual(check.missing,['news'])
})
