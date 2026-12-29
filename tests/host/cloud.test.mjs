import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { barCache } from '../../src/host/bar-cache.mjs'
import { autoEvidence, boardItems } from '../../src/host/auto-evidence.mjs'
import { boardMemberRows, boardRows, boardSeriesRows, cloudBarProvider, cloudClient, saleOf, cloudEvidence, cloudSource, cloudUrl, dailyBar, defaultCloudUrl,
  marketStateHistoryRows, marketStateRow, tableRows, briefRows, sponsorRows } from '../../src/host/cloud.mjs'

const table=(fields,items)=>({code:0,msg:'',data:{fields,items}})
async function fakeCloud(t,handler,headers={}) {
  const seen=[]
  const server=createServer(async(req,res)=>{
    const url=new URL(req.url,'http://x')
    let text=''
    for await(const chunk of req)text+=chunk
    const json=text?JSON.parse(text):undefined
    seen.push({path:url.pathname,params:Object.fromEntries(url.searchParams),auth:req.headers.authorization,device:req.headers['x-ta-device'],json})
    const [status,body]=handler(url,req,json)
    res.writeHead(status,{'content-type':'application/json',...headers});res.end(JSON.stringify(body))
  })
  await new Promise(r=>server.listen(0,'127.0.0.1',r))
  t.after(()=>new Promise(r=>server.close(r)))
  const dir=await mkdtemp(join(tmpdir(),'ta-cloud-'))
  t.after(()=>rm(dir,{recursive:true,force:true}))
  return {seen,dir,url:'http://127.0.0.1:'+server.address().port}
}

test('the cloud address is the live service unless set, and must be HTTPS (or a local test service)',()=>{
  assert.equal(defaultCloudUrl,'https://ta.xiruistar.cn')
  assert.equal(cloudUrl({}),defaultCloudUrl)
  assert.equal(cloudUrl(undefined),defaultCloudUrl)
  assert.equal(cloudUrl({cloudUrl:'https://data.example.com/'}),'https://data.example.com')
  assert.equal(cloudUrl({cloudUrl:'http://data.example.com'}),undefined)
  assert.equal(cloudUrl({cloudUrl:'https://u:p@data.example.com'}),undefined)
  assert.equal(cloudUrl({cloudUrl:'https://data.example.com/?k=1'}),undefined)
  assert.equal(cloudUrl({cloudUrl:'http://127.0.0.1:8787'}),'http://127.0.0.1:8787')
  assert.deepEqual(tableRows(table(['a','b'],[[1,2]])),[{a:1,b:2}])
  assert.throws(()=>tableRows({code:40001,msg:'no'}))
  assert.deepEqual(dailyBar({trade_date:'20260309',open:10,high:11,low:9,close:10.5,vol:1234.5}),
    {date:'2026-03-09',open:10,high:11,low:9,close:10.5,volume:123450})
  assert.equal(dailyBar({trade_date:'2026-03-09',open:1,high:1,low:1,close:1,vol:1}),null)
})

test('daily bars, a stable device id, and the key only when given',async t=>{
  const fields=['ts_code','trade_date','open','high','low','close','vol','amount']
  const f=await fakeCloud(t,()=>[200,table(fields,[['600000.SH','20260306',10,11,9,10.2,100,1],['600000.SH','20260305',9,10,8.5,9.5,200,1]])])
  const client=cloudClient({url:f.url,directory:f.dir})
  const provider=cloudBarProvider(client)
  assert.equal(provider.source,cloudSource)
  const bars=await provider.fetch({symbol:'600000.SH',start:'2026-03-01',end:'2026-03-09'})
  assert.deepEqual(bars.map(b=>[b.date,b.volume]),[['2026-03-05',20000],['2026-03-06',10000]])
  assert.deepEqual(f.seen[0].params,{ts_code:'600000.SH',start_date:'20260301',end_date:'20260309'})
  assert.equal(f.seen[0].auth,undefined)
  assert.match(f.seen[0].device,/^[0-9a-f-]{36}$/)
  const saved=JSON.parse(await readFile(join(f.dir,'cloud-device.json'),'utf8'))
  assert.equal(saved.deviceId,f.seen[0].device)
  const again=cloudClient({url:f.url,directory:f.dir,key:'sk-test-0123456789abcdef'})
  await cloudBarProvider(again).fetch({symbol:'600000.SH',start:'2026-03-01',end:'2026-03-09'})
  assert.equal(f.seen[1].device,saved.deviceId,'device id survives a restart')
  assert.equal(f.seen[1].auth,'Bearer sk-test-0123456789abcdef')
  assert.equal(client.status().state,'ok')
})

test('a refused key or spent quota is reported and the cloud rests; nothing switches source',async t=>{
  let mode='quota'
  const f=await fakeCloud(t,()=>mode==='quota'?[429,{code:'QUOTA_EXHAUSTED',reset_at:'2026-03-10T00:00:00+08:00'}]
    :mode==='auth'?[401,{code:'AUTH_FAILED'}]:mode==='plan'?[403,{code:'PLAN_REQUIRED'}]:mode==='none'?[404,{code:'NO_DATA'}]:[503,{code:'UNAVAILABLE'}],
    {'X-TA-Quota-Limit':'5','X-TA-Quota-Remaining':'0'})
  let now=Date.parse('2026-03-09T09:00:00Z')
  const client=cloudClient({url:f.url,directory:f.dir,clock:()=>now})
  const provider=cloudBarProvider(client)
  await assert.rejects(provider.fetch({symbol:'600000.SH',start:'2026-03-01',end:'2026-03-06'}),{code:'CLOUD_QUOTA_EXHAUSTED'})
  assert.deepEqual({...client.status(),at:undefined},{state:'error',code:'CLOUD_QUOTA_EXHAUSTED',resetAt:'2026-03-10T00:00:00+08:00',limit:5,remaining:0,at:undefined})
  await assert.rejects(provider.fetch({symbol:'600000.SH',start:'2026-03-01',end:'2026-03-06'}),{code:'CLOUD_QUOTA_EXHAUSTED'})
  assert.equal(f.seen.length,1,'resting: no second request')
  // Only what counts a stock waits; the boards and the market are asked for, and their answer leaves the refusal standing.
  mode='none'
  assert.deepEqual(await client.get('/v1/boards',{}),[])
  assert.deepEqual([f.seen.length,client.status().code],[2,'CLOUD_QUOTA_EXHAUSTED'])
  mode='quota'
  now+=11*60_000;mode='auth'
  await assert.rejects(provider.fetch({symbol:'600000.SH',start:'2026-03-01',end:'2026-03-06'}),{code:'CLOUD_AUTH_FAILED'})
  now+=11*60_000;mode='down'
  await assert.rejects(provider.fetch({symbol:'600000.SH',start:'2026-03-01',end:'2026-03-06'}),{code:'CLOUD_UNAVAILABLE'})
  await assert.rejects(provider.fetch({symbol:'600000.SH',start:'2026-03-01',end:'2026-03-06'}),{code:'CLOUD_UNAVAILABLE'})
  assert.equal(f.seen.length,5,'an outage is asked again next time')
  mode='plan'
  await assert.rejects(provider.fetch({symbol:'600000.SH',start:'2026-03-01',end:'2026-03-06'}),{code:'CLOUD_PLAN_REQUIRED'})
  mode='none'
  assert.equal(await provider.fetch({symbol:'600000.SH',start:'2026-03-01',end:'2026-03-06'}),null)
  assert.equal(client.status().state,'ok')
  assert.equal(f.seen.length,7)
  mode='down'
  // A cache over the cloud keeps what it has and stores nothing from a failure.
  const bars=barCache({directory:join(f.dir,'bars'),provider,clock:()=>now})
  const read=await bars.read({symbol:'600000.SH',start:'2026-03-01',end:'2026-03-06'})
  assert.deepEqual([read.source,read.bars.length,read.complete],[cloudSource,0,false])
  await assert.rejects(readdir(join(f.dir,'bars')))
  // Without an address the cloud reports that it is not set up yet.
  const unset=cloudClient({url:undefined,directory:f.dir})
  assert.equal(unset.configured(),false)
  assert.deepEqual(unset.status(),{state:'error',code:'CLOUD_NOT_CONFIGURED'})
  await assert.rejects(unset.get('/v1/daily',{}),{code:'CLOUD_NOT_CONFIGURED'})
  // Evidence from a failing cloud is a gap, not another source.
  mode='down'
  const evidence=autoEvidence({directory:f.dir,source:cloudEvidence(client),clock:()=>now})
  const chart={source:cloudSource,adjustment:'unadjusted',bars:[{date:'2026-03-05',open:1,high:1,low:1,close:1,volume:1},{date:'2026-03-06',open:1,high:1,low:1,close:1,volume:1}]}
  const got=await evidence.collect({symbol:'600000.SH',asOf:'2026-03-09',chart})
  assert.deepEqual(got.collection.map(c=>[c.kind,c.status,c.source]),
    [['market','ok',cloudSource],['valuation','unavailable',cloudSource],['moneyflow','unavailable',cloudSource],['trading','unavailable',cloudSource],['chips','unavailable',cloudSource],
      ['context','unavailable',cloudSource],['fundamentals','unavailable',cloudSource],['holders','unavailable',cloudSource],['announcements','unavailable',cloudSource],['news','unavailable',cloudSource]])
})

test('valuation and money flow read daily_basic and moneyflow; an endpoint not offered yet is a gap, not an outage',async t=>{
  let offered=true
  const f=await fakeCloud(t,url=>{
    if(!offered&&['/v1/daily_basic','/v1/moneyflow'].includes(url.pathname))return [404,{code:'NOT_FOUND'}]
    switch(url.pathname){
      case '/v1/daily_basic':return [200,table(['ts_code','trade_date','close','turnover_rate','volume_ratio','pe','pe_ttm','pb','ps_ttm','dv_ttm','total_mv','circ_mv'],
        [...Array.from({length:6},(_,i)=>['600000.SH','2026030'+(i+1),10,0.5,1.1,20,24+i,1.2,3.1,4.5,3e7,2.9e7]),
          ['600000.SH','20260310',11,1,1,1,99,1,1,1,1,1]])]
      case '/v1/moneyflow':return [200,table(['ts_code','trade_date','buy_sm_amount','sell_sm_amount','buy_md_amount','sell_md_amount','buy_lg_amount','sell_lg_amount','buy_elg_amount','sell_elg_amount','net_mf_amount'],
        Array.from({length:6},(_,i)=>['600000.SH','2026030'+(i+1),100,300,200,200,5000,4000,8000,6000,2800]))]
    }
    return [404,{code:'NO_DATA'}]
  })
  const client=cloudClient({url:f.url,directory:f.dir})
  const source=cloudEvidence(client)
  const val=await source.valuation({symbol:'600000.SH',asOf:'2026-03-09'})
  assert.equal(val.rows.length,6,'nothing after the research date')
  assert.deepEqual([val.rows[0].date,val.rows[0].peTtm,val.rows[0].totalMv],['2026-03-06',29,3e7])
  assert.equal(f.seen.findLast(s=>s.path==='/v1/daily_basic').params.end_date,'20260309')
  const flow=await source.moneyflow({symbol:'600000.SH',asOf:'2026-03-09'})
  assert.deepEqual(flow.rows[0],{date:'2026-03-06',small:-200,medium:0,large:1000,extraLarge:2000,net:2800})
  const chart={source:cloudSource,adjustment:'unadjusted',bars:[{date:'2026-03-05',open:1,high:1,low:1,close:1,volume:1},{date:'2026-03-06',open:1,high:1,low:1,close:1,volume:1}]}
  const got=await autoEvidence({directory:f.dir,source}).collect({symbol:'600000.SH',asOf:'2026-03-09',chart})
  const valItem=got.items.find(i=>i.id==='val-2026-03-06'), flowItem=got.items.find(i=>i.id==='flow-2026-03-06')
  assert.match(valItem.summary,/^估值（2026-03-06，TradingAgents-AShare Cloud）：市盈率 TTM 29\.00，市净率 1\.20，市销率 TTM 3\.10，股息率 TTM 4\.50%，总市值 3000\.00 亿元/)
  assert.match(valItem.summary,/近 6 个交易日市盈率 TTM 在 24\.00 到 29\.00 之间/)
  assert.match(flowItem.summary,/^资金流向（近 6 个交易日，2026-03-01 至 2026-03-06，TradingAgents-AShare Cloud）：主力（大单 \+ 特大单）净流入 \+1\.80 亿元，其中特大单 \+1\.20 亿元、大单 \+6000 万元；6 个交易日中 6 天主力净流入；中小单净流入 -1200 万元；最近 5 个交易日主力净流入 \+1\.50 亿元，其中 5 天净流入。$/)
  assert.deepEqual(got.collection.filter(c=>['valuation','moneyflow'].includes(c.kind)).map(c=>[c.kind,c.status,c.count]),[['valuation','ok',6],['moneyflow','ok',6]])
  // Before the service offers them: a named gap, and the service still reads as fine.
  offered=false
  await assert.rejects(source.valuation({symbol:'600001.SH',asOf:'2026-03-09'}),{code:'CLOUD_NOT_OFFERED'})
  const later=await autoEvidence({directory:join(f.dir,'b'),source}).collect({symbol:'600001.SH',asOf:'2026-03-09',chart})
  assert.match(later.items.at(-1).summary,/估值（云端暂未提供）、资金流向（云端暂未提供）/)
  assert.notEqual(client.status().code,'CLOUD_UNAVAILABLE')
})

test('chips are worked out from the stock\'s own sessions and their turnover, never past the research date',async t=>{
  const day=i=>new Date(Date.parse('2025-06-01')+i*86_400_000).toISOString().slice(0,10).replaceAll('-','')
  let basics=true
  const f=await fakeCloud(t,url=>{
    switch(url.pathname){
      // Eighty sessions at 20, then two for one and twenty at 10; one more after the research date, and another stock's row.
      case '/v1/daily':return [200,table(['ts_code','trade_date','open','high','low','close','vol','pre_close'],
        [...Array.from({length:100},(_,i)=>['600000.SH',day(i),i<80?20:10,i<80?20:10,i<80?20:10,i<80?20:10,1000,i<80?20:10]),
          ['600000.SH',day(100),30,30,30,30,1000,10],['600001.SH',day(50),99,99,99,99,1000,99]])]
      case '/v1/daily_basic':return basics?[200,table(['ts_code','trade_date','turnover_rate','turnover_rate_f'],
        [...Array.from({length:101},(_,i)=>['600000.SH',day(i),2,9]),['600001.SH',day(50),50,50]])]:[404,{code:'NOT_FOUND'}]
    }
    return [404,{code:'NO_DATA'}]
  })
  const source=cloudEvidence(cloudClient({url:f.url,directory:f.dir}))
  const asOf='2025-09-08', got=await source.chips({symbol:'600000.SH',asOf})
  assert.equal(got.source,cloudSource)
  const [row]=got.rows
  assert.deepEqual([got.rows.length,row.date,row.sessions,row.known,row.close],[1,asOf,100,100,10])
  // The float bought at 20 before the split stands at 10 now, and the turnover is the float's, not the free float's.
  assert.ok(Math.abs(row.avgCost-10)<0.02,String(row.avgCost))
  assert.ok(Math.abs(row.coverage-(1-0.98**100)*100)<0.01,String(row.coverage))
  // About three years of sessions, both tables over the same days.
  const asked=f.seen.filter(s=>['/v1/daily','/v1/daily_basic'].includes(s.path))
  assert.deepEqual(asked.map(s=>[s.path,s.params.ts_code,s.params.start_date,s.params.end_date]),
    [['/v1/daily','600000.SH','20220904','20250908'],['/v1/daily_basic','600000.SH','20220904','20250908']])
  const item=(await autoEvidence({directory:f.dir,source}).collect({symbol:'600000.SH',asOf,
    chart:{source:cloudSource,adjustment:'unadjusted',bars:[{date:'2025-09-07',open:10,high:10,low:10,close:10,volume:1},{date:asOf,open:10,high:10,low:10,close:10,volume:1}]}}))
    .items.find(i=>i.id==='chip-'+asOf)
  assert.match(item.summary,/^筹码分布（2025-09-08，按 2025-06-01 起 100 个交易日的日线与换手率估算，TradingAgents-AShare Cloud）：收盘 10\.00，平均成本 10\.0\d，/)
  // Too short a history gives no row; a service without the turnover table is a gap of this kind alone.
  assert.deepEqual((await source.chips({symbol:'600000.SH',asOf:'2025-07-01'})).rows,[])
  basics=false
  await assert.rejects(source.chips({symbol:'600000.SH',asOf}),{code:'CLOUD_NOT_OFFERED'})
})

test('ex-rights days are the sessions whose restated previous close is not the close before; a service without it cannot tell',async t=>{
  let fields=['ts_code','trade_date','open','high','low','close','vol','amount','pre_close','pct_chg']
  const rows=[['600519.SH','20261215',1,1,1,1525,1,1,1539.8,-0.96],['600519.SH','20261216',1,1,1,1514.02,1,1,1525,-0.72],
    ['600519.SH','20261217',1,1,1,1512,1,1,1514.02,-0.13],['600519.SH','20261218',1,1,1,1516.44,1,1,1486.4,2.02],
    ['600519.SH','20261221',1,1,1,1500.93,1,1,1516.44,-1.02],['000001.SZ','20261221',1,1,1,10,1,1,5,100]]
  const f=await fakeCloud(t,url=>url.pathname==='/v1/daily'?[200,table(fields,rows.map(r=>r.slice(0,fields.length)))]:[404,{code:'NO_DATA'}])
  const source=cloudEvidence(cloudClient({url:f.url,directory:f.dir}))
  assert.deepEqual(await source.exRights({symbol:'600519.SH',start:'2026-12-16',end:'2026-12-21'}),[{date:'2026-12-18',preClose:1486.4}])
  // It asks from a little earlier, so the first session in range has one before it.
  assert.deepEqual(f.seen.at(-1).params,{ts_code:'600519.SH',start_date:'20261201',end_date:'20261221'})
  // The range's own first session is measured too; a session before the range is not reported.
  assert.deepEqual(await source.exRights({symbol:'600519.SH',start:'2026-12-18',end:'2026-12-21'}),[{date:'2026-12-18',preClose:1486.4}])
  assert.deepEqual(await source.exRights({symbol:'600519.SH',start:'2026-12-21',end:'2026-12-21'}),[])
  // Before the service sends pre_close: unknown, which is not "none".
  fields=fields.slice(0,8)
  assert.equal(await source.exRights({symbol:'600519.SH',start:'2026-12-16',end:'2026-12-21'}),null)
})

test('announcements and news turned off on the service are a named gap; the study still runs and the service is not marked down',async t=>{
  const f=await fakeCloud(t,url=>{
    if(['/v1/anns','/v1/news'].includes(url.pathname))return [404,{code:'NOT_ENABLED',msg:'off'}]
    if(url.pathname==='/v1/fina_indicator')return [200,table(['ts_code','ann_date','end_date','total_revenue'],[['600000.SH','20251030','20250930',5e9]])]
    return [404,{code:'NO_DATA'}]
  })
  const client=cloudClient({url:f.url,directory:f.dir})
  const source=cloudEvidence(client)
  await assert.rejects(source.notices({symbol:'600000.SH',asOf:'2026-03-09'}),{code:'CLOUD_NOT_OFFERED'})
  await assert.rejects(source.news({symbol:'600000.SH',asOf:'2026-03-09'}),{code:'CLOUD_NOT_OFFERED'})
  const chart={source:cloudSource,adjustment:'unadjusted',bars:[{date:'2026-03-05',open:1,high:1,low:1,close:1,volume:1},{date:'2026-03-06',open:1,high:1,low:1,close:1,volume:1}]}
  const got=await autoEvidence({directory:f.dir,source}).collect({symbol:'600000.SH',asOf:'2026-03-09',chart})
  assert.ok(got.items.some(i=>i.id==='fin-2025-09-30'))
  assert.match(got.items.at(-1).summary,/公司公告（云端暂未提供）、新闻（云端暂未提供）/)
  assert.deepEqual(got.coverage,{market:'available',valuation:'missing',moneyflow:'missing',chips:'missing',context:'missing',fundamentals:'available',holders:'missing',announcements:'missing',news:'missing'})
  assert.equal(client.status().state,'ok')
})

test('market context is the market and the stock\'s boards, one row each, never past the research date',async t=>{
  const fields=['ts_code','trade_date','sessions','mkt_count','mkt_up_pct','mkt_median_pct_chg','mkt_up_big','mkt_down_big','mkt_up_pct_5d',
    'mkt_ew_ret_5d','mkt_ew_ret_20d','mkt_ew_vs_ma20','mkt_median_ret_5d','mkt_median_ret_20d','board_kind','board_code','board','board_as_of',
    'brd_count','brd_total','brd_up_pct','brd_median_pct_chg','brd_up_big','brd_median_ret_5d','brd_median_ret_20d','brd_rank_5d','brd_rank_20d',
    'brd_main_net_5d','brd_main_net_rank_5d','brd_main_net_total','brd_main_net_up','brd_main_net_count','brd_main_net_top','brd_main_net_top_code',
    'brd_pe_ttm_median','brd_pe_count','brd_pb_median','brd_pb_count',
    'stk_ret_5d','stk_ret_20d','stk_rank_20d','stk_rank_count','peers_median_ret_5d','peers_median_ret_20d','stk_pe_ttm','stk_pe_rank','stk_pb','stk_pb_rank']
  const base={ts_code:'600000.SH',trade_date:'20260306',sessions:20,mkt_count:5123,mkt_up_pct:62.31,mkt_median_pct_chg:0.45,mkt_up_big:54,mkt_down_big:3,
    mkt_up_pct_5d:51.2,mkt_ew_ret_5d:1.23,mkt_ew_ret_20d:-2.1,mkt_ew_vs_ma20:0.85,mkt_median_ret_5d:0.9,mkt_median_ret_20d:-3.4,
    stk_ret_5d:2.5,stk_ret_20d:6.1,stk_pe_ttm:6.9,stk_pb:0.71}
  const bank={...base,board_kind:'industry',board:'银行',brd_count:42,brd_total:110,brd_up_pct:71.43,brd_median_pct_chg:0.3,brd_up_big:0,
    brd_median_ret_5d:1.8,brd_median_ret_20d:2.6,brd_rank_5d:12,brd_rank_20d:40,brd_main_net_5d:32000,brd_main_net_rank_5d:9,brd_main_net_total:108,
    brd_main_net_up:25,brd_main_net_count:42,brd_main_net_top:41000,brd_main_net_top_code:'601398.SH',
    brd_pe_ttm_median:5.6,brd_pe_count:40,brd_pb_median:0.62,brd_pb_count:42,
    stk_rank_20d:7,stk_rank_count:42,peers_median_ret_5d:1.6,peers_median_ret_20d:2.2,stk_pe_rank:30,stk_pb_rank:33}
  const line=row=>fields.map(name=>row[name]??null)
  let rows=[line(bank)], offered=true
  const f=await fakeCloud(t,url=>url.pathname!=='/v1/market_context'?[404,{code:'NO_DATA'}]:offered?[200,table(fields,rows)]:[404,{code:'NOT_FOUND'}])
  const client=cloudClient({url:f.url,directory:f.dir})
  const source=cloudEvidence(client)
  const got=await source.context({symbol:'600000.SH',asOf:'2026-03-09'})
  assert.deepEqual(f.seen.find(call=>call.path==='/v1/market_context').params,{ts_code:'600000.SH',end_date:'20260309'})
  assert.equal(got.source,cloudSource)
  // This service has neither the turnover and price-limit columns nor the indices: the row is what it always was.
  assert.deepEqual(got.rows,[{date:'2026-03-06',sessions:20,
    market:{count:5123,upPct:62.31,medianPct:0.45,upBig:54,downBig:3,upPct5:51.2,ret5:1.23,ret20:-2.1,vsMa20:0.85,median5:0.9,median20:-3.4},
    kind:'industry',asOf:undefined,named:undefined,stock:{ret5:2.5,ret20:6.1,pe:6.9,pb:0.71},
    boards:[{code:undefined,name:'银行',count:42,total:110,upPct:71.43,medianPct:0.3,upBig:0,median5:1.8,median20:2.6,rank5:12,rank20:40,
      mainNet5:32000,mainRank:9,mainTotal:108,mainUp:25,mainCount:42,mainTop:41000,mainTopSelf:false,peMedian:5.6,peCount:40,pbMedian:0.62,pbCount:42,
      rank20In:7,rankCount:42,peers5:1.6,peers20:2.2,peRank:30,pbRank:33}]}])
  const chart={source:cloudSource,adjustment:'unadjusted',bars:[{date:'2026-03-05',open:1,high:1,low:1,close:1,volume:1},{date:'2026-03-06',open:1,high:1,low:1,close:1,volume:1}]}
  const collect=name=>autoEvidence({directory:join(f.dir,name),source}).collect({symbol:'600000.SH',asOf:'2026-03-09',chart})
  const study=await collect('industry')
  const item=id=>study.items.find(i=>i.id===id)?.summary
  assert.equal(item('mkt-2026-03-06'),'市场环境（2026-03-06，沪深 5123 只成交，TradingAgents-AShare Cloud）：上涨 62.31%，涨跌中位数 +0.45%；'
    +'涨幅不低于 9.8% 的 54 只、跌幅不低于 9.8% 的 3 只；近 5 个交易日平均上涨占比 51.20%；'
    +'全市场等权指数近 5 个交易日 +1.23%、近 20 个交易日 -2.10%，收盘高于 20 日均值 0.85%；个股涨跌中位数近 5 个交易日 +0.90%、近 20 个交易日 -3.40%。')
  // Without concept members the board is the industry: one item with the industry's facts and the stock's place in it.
  assert.equal(item('brd-2026-03-06'),'行业（银行，按当前行业分类，42 只成交，2026-03-06，TradingAgents-AShare Cloud）：当日上涨 71.43%，涨跌中位数 +0.30%；'
    +'成员涨跌中位数近 5 个交易日 +1.80%（全市场中位数 +0.90%）；近 20 个交易日 +2.60%（全市场中位数 -3.40%）；'
    +'在 110 个行业中近 5 个交易日排第 12、近 20 个交易日排第 40；'
    +'近 5 个交易日主力净流入合计 +3.20 亿元，在 108 个行业中排第 9，42 只中 25 只净流入，其中净额最大的一只为 +4.10 亿元；'
    +'市盈率 TTM 中位数 5.60（40 只为正）；市净率中位数 0.62；'
    +'本股近 5 个交易日 +2.50%，其他成员中位数 +1.60%；本股近 20 个交易日 +6.10%，其他成员中位数 +2.20%；本股近 20 个交易日涨幅在 42 只成员中排第 7；'
    +'本股市盈率 TTM 6.90，在 40 只中由低到高排第 30；本股市净率 0.71，在 42 只中由低到高排第 33。')
  assert.equal(study.coverage.context,'available')
  assert.deepEqual(study.collection.find(c=>c.kind==='context'),{kind:'context',status:'ok',count:2,source:cloudSource})

  // With concept members the stock has a row per concept, strongest first, and each gets an item.
  const concept=i=>({...bank,board_kind:'concept',board_code:String(885000+i)+'.TI',board:'概念'+i,board_as_of:'20260305',brd_count:40-i,brd_total:380,
    brd_rank_20d:i,brd_up_big:i===1?3:0,brd_main_net_5d:-52000,brd_main_net_top:-12000,brd_main_net_top_code:i===1?'600000.SH':'000001.SZ',
    stk_rank_count:30+i})
  const upTo=n=>Array.from({length:n},(_,i)=>i+1)
  rows=upTo(7).map(i=>line(concept(i)))
  const many=(await source.context({symbol:'600000.SH',asOf:'2026-03-09'})).rows[0]
  assert.deepEqual([many.kind,many.asOf,many.boards.length,many.boards[0].code,many.boards[0].mainTopSelf,many.boards[1].mainTopSelf],
    ['concept','2026-03-05',7,'885001.TI',true,false])
  const themed=await collect('concept')
  assert.deepEqual(themed.items.filter(i=>i.id.startsWith('brd-')).map(i=>i.id),upTo(7).map(i=>'brd-'+(885000+i)+'TI'))
  assert.equal(themed.collection.find(c=>c.kind==='context').count,8)
  // A stock in more concepts than a study has room for: the 20 strongest get an item, and lines
  // before them name every concept. The whole packet stays inside the study's limits.
  rows=upTo(45).map(i=>line(concept(i)))
  const wide=await collect('wide')
  const wideIds=wide.items.filter(i=>i.id.startsWith('brd-')).map(i=>i.id)
  assert.deepEqual(wideIds,['brd-all-2026-03-06','brd-all-2026-03-06-2',...upTo(20).map(i=>'brd-'+(885000+i)+'TI')])
  const [all1,all2]=wide.items.filter(i=>i.id.startsWith('brd-all-')).map(i=>i.summary)
  assert.ok(all1.startsWith('所属概念一览（成分截至 2026-03-05，2026-03-06，TradingAgents-AShare Cloud）：'
    +'该股在 45 个有统计的概念里，按近 20 个交易日成员涨跌中位数由强到弱，最强的 20 个另有详细条目：概念1（第 1/380，+2.60%，39 只）、概念2（第 2/380，+2.60%，38 只）、'),all1)
  assert.ok(all2.startsWith('所属概念一览（续 2，2026-03-06）：')&&all2.endsWith('概念45（第 45/380，+2.60%，-5 只）。'),all2)
  assert.equal(upTo(45).every(i=>(all1+all2).includes('概念'+i+'（')),true)
  assert.ok(wide.items.length<=50&&wide.items.every(i=>i.summary.length<=1200))
  assert.ok(Buffer.byteLength(JSON.stringify({items:wide.items,chart}))<48_000)
  // With little room left, fewer get an item; the lines still name them all.
  const tight=boardItems((await source.context({symbol:'600000.SH',asOf:'2026-03-09'})).rows[0],cloudSource,6000).map(i=>i.id)
  assert.deepEqual(tight.slice(0,2),['brd-all-2026-03-06','brd-all-2026-03-06-2'])
  assert.ok(tight.length>2&&tight.length<8,String(tight.length))
  const first=themed.items.find(i=>i.id==='brd-885001TI').summary
  assert.ok(first.startsWith('概念（概念1，成分截至 2026-03-05，39 只成交，2026-03-06，TradingAgents-AShare Cloud）：'
    +'当日上涨 71.43%，涨跌中位数 +0.30%，3 只涨幅不低于 9.8%；'),first)
  assert.ok(first.includes('在 380 个概念中近 5 个交易日排第 12、近 20 个交易日排第 1；'),first)
  // The concept's outflow is mostly this one stock's, and the item says so.
  assert.ok(first.includes('近 5 个交易日主力净流入合计 -5.20 亿元，在 108 个概念中排第 9，42 只中 25 只净流入，其中净额最大的一只为 -1.20 亿元（就是本股）；'),first)
  assert.ok(first.includes('本股近 20 个交易日涨幅在 31 只成员中排第 7；'),first)
  assert.doesNotMatch(themed.items.find(i=>i.id==='brd-885002TI').summary,/就是本股|涨幅不低于 9\.8%/)
  // Concepts from an uploaded file carry no index code: each item still has an id of its own.
  rows=[1,2].map(i=>line({...concept(i),board_code:null}))
  assert.deepEqual((await collect('uncoded')).items.filter(i=>i.id.startsWith('brd-')).map(i=>i.id),['brd-2026-03-06-1','brd-2026-03-06-2'])
  rows=upTo(25).map(i=>line({...concept(i),board_code:null}))
  assert.deepEqual((await collect('uncoded-many')).items.filter(i=>i.id.startsWith('brd-')).map(i=>i.id),
    ['brd-all-2026-03-06',...upTo(20).map(i=>'brd-2026-03-06-'+i)])
  // A stock in no summarised concept: its own row only, and one item that says so.
  rows=[line({...base,board_kind:'concept',board_as_of:'20260305'})]
  const none=await collect('none')
  assert.deepEqual(none.items.filter(i=>i.id.startsWith('brd-')).map(i=>i.summary),
    ['所属概念（成分截至 2026-03-05，2026-03-06）：这只股票不在任何有统计的概念里（成员过少、过多或不是题材的概念不统计），没有概念统计和同概念比较。'])
  assert.ok(none.items.some(i=>i.id==='mkt-2026-03-06'))

  // A row for a later session or another stock is dropped.
  rows=[line({...bank,trade_date:'20260310'})]
  assert.deepEqual((await source.context({symbol:'600000.SH',asOf:'2026-03-09'})).rows,[])
  rows=[line({...bank,ts_code:'600001.SH'})]
  assert.deepEqual((await source.context({symbol:'600000.SH',asOf:'2026-03-09'})).rows,[])
  // An industry too small to summarise is named, and nothing is said about peers.
  rows=[line({...base,board_kind:'industry',board:'银行'})]
  const small=await collect('small')
  assert.deepEqual(small.items.filter(i=>i.id.startsWith('brd-')).map(i=>i.summary),
    ['行业（银行，按当前行业分类，2026-03-06）：这个行业近期有成交的股票不足 5 只，没有行业统计和同业比较。'])
  assert.ok(small.items.some(i=>i.id==='mkt-2026-03-06'))
  // Without money flow and valuation the price facts still stand.
  rows=[fields.map(name=>name.includes('main_net')||/_p[eb]_/.test(name)||name==='stk_pb'?null:bank[name]??null)]
  const bare=await collect('bare')
  const industry=bare.items.find(i=>i.id==='brd-2026-03-06').summary
  assert.match(industry,/本股近 20 个交易日涨幅在 42 只成员中排第 7。$/)
  assert.doesNotMatch(industry,/主力|市盈率|市净率/)
  // A service from before the endpoint: a named gap, and the service is not marked down.
  offered=false
  await assert.rejects(source.context({symbol:'600000.SH',asOf:'2026-03-09'}),{code:'CLOUD_NOT_OFFERED'})
  const old=await collect('old')
  assert.match(old.items.at(-1).summary,/市场与板块（云端暂未提供）/)
  assert.notEqual(client.status().code,'CLOUD_UNAVAILABLE')
})

test('the market row carries turnover and the price-limit counts, and the main indices when the service has them',async t=>{
  const context={ts_code:'600000.SH',trade_date:'20261221',sessions:20,mkt_count:5123,mkt_up_pct:62.31,mkt_median_pct_chg:0.45,mkt_up_big:54,mkt_down_big:3,
    mkt_amount:12345.4,mkt_amount_avg_5d:11800,mkt_amount_avg_20d:10900.6,mkt_limit_up:62,mkt_limit_down:3,mkt_limit_broken:18,
    mkt_limit_up_prev:45,mkt_limit_down_prev:12,mkt_streak_2:14,mkt_streak_3:5,mkt_streak_max:6,mkt_streak_top:'甲股份、<b>乙科技</b>',
    mkt_prev_up_count:44,mkt_prev_up_avg:2.1,mkt_prev_up_up_pct:68,board_kind:'concept',board_as_of:'20261218'}
  const indexFields=['ts_code','name','trade_date','close','pct_chg','ret_5d','ret_20d','ret_60d','vs_ma20','vs_ma60','off_high_60d']
  const listed=[['000001.SH','上证指数','20261221',3912.34,-0.31,-1.2,2.4,5.1,-0.8,1.2,-4.1],
    ['000300.SH','沪深300','20261218',4625.1,0.52,1.1,null,6.3,0.4,null,0],
    // Past the research date, a second row of the same index, and rows without a session or a close: all dropped.
    ['399006.SZ','创业板指','20261222',2100,1,1,1,1,1,1,-1],['000001.SH','上证指数','20261218',3900,1,1,1,1,1,1,-1],
    ['000905.SH','中证500',null,6000,1,1,1,1,1,1,-1],['000852.SH','中证1000','20261221',null,1,1,1,1,1,1,-1]]
  let indices=()=>[200,table(indexFields,listed)]
  const f=await fakeCloud(t,url=>url.pathname==='/v1/market_context'?[200,table(Object.keys(context),[Object.values(context)])]
    :url.pathname==='/v1/indices'?indices():[404,{code:'NO_DATA'}])
  const client=cloudClient({url:f.url,directory:f.dir})
  const source=cloudEvidence(client)
  const row=async()=>(await source.context({symbol:'600000.SH',asOf:'2026-12-21'})).rows[0]
  const full=await row()
  // The indices are the whole market's: asked for by date alone, after the context.
  assert.deepEqual(f.seen.map(call=>[call.path,call.params]),
    [['/v1/market_context',{ts_code:'600000.SH',end_date:'20261221'}],['/v1/indices',{end_date:'20261221'}]])
  assert.deepEqual(full.market,{count:5123,upPct:62.31,medianPct:0.45,upBig:54,downBig:3,upPct5:undefined,ret5:undefined,ret20:undefined,vsMa20:undefined,
    median5:undefined,median20:undefined,amount:12345.4,amountAvg5:11800,amountAvg20:10900.6,limitUp:62,limitDown:3,limitBroken:18,limitUpPrev:45,limitDownPrev:12,
    streak2:14,streak3:5,streakMax:6,streakTop:'甲股份、乙科技',prevUpCount:44,prevUpAvg:2.1,prevUpUpPct:68})
  assert.deepEqual(full.indices,[
    {code:'000001.SH',name:'上证指数',date:'2026-12-21',close:3912.34,pct:-0.31,ret5:-1.2,ret20:2.4,ret60:5.1,vsMa20:-0.8,vsMa60:1.2,offHigh60:-4.1},
    {code:'000300.SH',name:'沪深300',date:'2026-12-18',close:4625.1,pct:0.52,ret5:1.1,ret60:6.3,vsMa20:0.4,offHigh60:0}])
  const chart={source:cloudSource,adjustment:'unadjusted',bars:[{date:'2026-12-18',open:1,high:1,low:1,close:1,volume:1},{date:'2026-12-21',open:1,high:1,low:1,close:1,volume:1}]}
  const collect=name=>autoEvidence({directory:join(f.dir,name),source}).collect({symbol:'600000.SH',asOf:'2026-12-21',chart})
  const study=await collect('full')
  // The index item follows the market item, and both are the market's kind.
  assert.deepEqual(study.items.map(i=>i.id),['market-2026-12-21','bars-2026-12-21','mkt-2026-12-21','mkt-idx-2026-12-21','brd-2026-12-21','gap-2026-12-21'])
  study.items.splice(1,1)
  assert.equal(study.items[1].summary,'市场环境（2026-12-21，沪深 5123 只成交，TradingAgents-AShare Cloud）：上涨 62.31%，涨跌中位数 +0.45%；'
    +'涨幅不低于 9.8% 的 54 只、跌幅不低于 9.8% 的 3 只；两市成交额 12345 亿元，近 5 个交易日日均 11800 亿元、近 20 个交易日日均 10901 亿元；'
    +'收盘涨停 62 只、跌停 3 只（前一交易日涨停 45 只、跌停 12 只），盘中触及涨停但收盘未封住的 18 只；'
    +'涨停股中连续涨停 2 天及以上的 14 只、3 天及以上的 5 只，最长连续 6 天（甲股份、乙科技）；'
    +'前一交易日涨停、当日有成交的 44 只当日平均 +2.10%，其中 68.00% 上涨。')
  assert.equal(study.items[2].summary,'指数（2026-12-21，TradingAgents-AShare Cloud）：上证指数收 3912.34 点，当日 -0.31%，'
    +'近 5 个交易日 -1.20%、近 20 个交易日 +2.40%、近 60 个交易日 +5.10%，收盘低于 20 日均值 0.80%、高于 60 日均值 1.20%，较近 60 个交易日最高收盘 -4.10%；'
    +'沪深300（2026-12-18）收 4625.10 点，当日 +0.52%，近 5 个交易日 +1.10%、近 60 个交易日 +6.30%，收盘高于 20 日均值 0.40%，收盘是近 60 个交易日的最高收盘。')
  assert.equal(study.items[2].publishedOn,'2026-12-21')
  assert.deepEqual(study.collection.find(c=>c.kind==='context'),{kind:'context',status:'ok',count:3,source:cloudSource})

  // However the indices fail, the context is what it was without them, and no gap is named for them.
  const {indices:_,...bare}=full
  for(const reply of [[404,{code:'NO_DATA'}],[200,table(indexFields,[])],[200,{code:0,data:{rows:[]}}],[500,{code:'INTERNAL'}],
    [200,table(indexFields,[null,'x',[1,2,3]])],[404,{code:'NOT_FOUND'}]]){
    indices=()=>reply
    assert.deepEqual(await row(),bare)
  }
  // The indices are an extra: when they fail, the service is not marked down and nothing rests after a refusal.
  for(const reply of [[500,{code:'INTERNAL'}],[401,{code:'AUTH_FAILED'}],[403,{code:'DEVICE_LIMIT'}],[429,{code:'QUOTA_EXHAUSTED'}],[200,{code:0,data:'x'}]]){
    indices=()=>reply
    assert.deepEqual(await row(),bare)
    assert.equal(client.status().state,'ok')
  }
  // Asked for on their own, the failure is the caller's to see.
  await assert.rejects(source.indices({asOf:'2026-12-21'}),{code:'CLOUD_UNAVAILABLE'})
  assert.equal(client.status().state,'ok')
  indices=()=>[404,{code:'NOT_FOUND'}]
  // A service from before the endpoint is not marked down, and the study has the market and the board as before.
  assert.equal(client.status().state,'ok')
  const old=await collect('old')
  assert.deepEqual(old.items.map(i=>i.id),['market-2026-12-21','bars-2026-12-21','mkt-2026-12-21','brd-2026-12-21','gap-2026-12-21'])
  assert.doesNotMatch(old.items.at(-1).summary,/指数|市场与板块/)
  assert.equal(old.coverage.context,'available')
  // A service that does not answer in time: the same.
  const slow=cloudEvidence(cloudClient({url:f.url,directory:f.dir,fetch:(url,init)=>String(url).includes('/v1/indices')?Promise.reject(Error('timeout')):fetch(url,init)}))
  assert.deepEqual((await slow.context({symbol:'600000.SH',asOf:'2026-12-21'})).rows[0],bare)
})

test('cloud evidence never looks past the research date',async t=>{
  const f=await fakeCloud(t,url=>{
    switch(url.pathname){
      case '/v1/fina_indicator':return [200,table(['ts_code','ann_date','end_date','total_revenue','n_income_attr_p','or_yoy','netprofit_yoy','eps','roe_waa','grossprofit_margin','bps','ocfps'],
        [['600000.SH','20251030','20250930',5e9,8e8,12.5,-3.2,0.42,6.1,31.2,15.1,0.8],['600000.SH','20260420','20251231',7e9,1e9,1,1,1,1,1,1,1]])]
      case '/v1/anns':return [200,table(['ts_code','ann_date','title','ann_type'],[['600000.SH','20260302','关于回购股份的公告','重大事项'],['600000.SH','20260312','晚了','']])]
      case '/v1/news':return [200,table(['datetime','title','content','src','url'],[['2026-03-08 10:00:00','公司获大单','正文','某报','https://news.example.com/1'],
        ['2026-03-11 09:00:00','未来','','',''],['2026-03-09 09:00:00','行业消息','','','javascript:alert(1)']])]
      case '/v1/stock_basic':return [200,table(['ts_code','name'],[['600519.SH','贵州茅台'],['830799.BJ','北交所']])]
    }
    return [404,{}]
  })
  const source=cloudEvidence(cloudClient({url:f.url,directory:f.dir}))
  const results=await source.results({symbol:'600000.SH',asOf:'2026-03-09'})
  assert.equal(results.source,cloudSource)
  assert.deepEqual(results.rows,[{period:'2025-09-30',published:'2025-10-30',revenue:5e9,revenueYoY:12.5,profit:8e8,profitYoY:-3.2,
    eps:0.42,roe:6.1,grossMargin:31.2,bps:15.1,cashPerShare:0.8}])
  const notices=await source.notices({symbol:'600000.SH',asOf:'2026-03-09'})
  assert.deepEqual(notices.rows.map(r=>[r.date,r.title,r.kind]),[['2026-03-02','关于回购股份的公告','重大事项']])
  assert.equal(f.seen[1].params.start_date,'20251209')
  const news=await source.news({symbol:'600000.SH',asOf:'2026-03-09'})
  // In the service's order, the best first; a link is a web address or nothing.
  assert.deepEqual(news.rows.map(r=>[r.date,r.title,r.source,r.url]),[['2026-03-08','公司获大单','某报','https://news.example.com/1'],['2026-03-09','行业消息',undefined,undefined]])
  assert.deepEqual(await source.stocks(),[{symbol:'600519.SH',name:'贵州茅台'}])
})

test('登录 / 恢复购买 trades an emailed code for a key of the account; a pasted key also works; sign-out forgets it here',async t=>{
  const loginKey='ta_live_0123456789abcdefABCDEFghijklmnop', pastedKey='ta_live_pastedpastedpastedpasted0123'
  const account=(plan,extra={})=>({code:0,msg:'',data:{plan,plan_name:plan==='pro'?'专业版':'免费',limit:plan==='pro'?200:5,remaining:plan==='pro'?180:4,
    reset_at:'2026-03-10T00:00:00+08:00',expires_at:plan==='pro'?'2027-03-09T00:00:00+08:00':null,market_list:plan==='pro',
    promo:false,purchasable:true,early_user:false,upgrade_url:'https://evil.example.com/upgrade',...extra}})
  const f=await fakeCloud(t,(url,req,json)=>{
    if(url.pathname==='/v1/login/start'){
      if(json?.email==='me@example.com')return [200,{code:0,data:{sent:true,expires_in:600}}]
      if(json?.email==='soon@example.com')return [429,{code:'CODE_TOO_SOON'}]
      return [503,{code:'MAIL_FAILED'}]
    }
    if(url.pathname==='/v1/login/verify'){
      if(json?.email==='free@example.com')return [403,{code:'PLAN_REQUIRED',upgrade_url:'https://x/upgrade'}]
      if(json?.code==='000000')return [429,{code:'CODE_LOCKED'}]
      return json?.email==='me@example.com'&&json?.code==='123456'&&req.headers['x-ta-device']
        ?[200,{...account('pro',{email:'m****@example.com'}),data:{...account('pro',{email:'m****@example.com'}).data,key:loginKey}}]
        :[400,{code:'CODE_INVALID'}]
    }
    if(url.pathname==='/v1/activate'){
      if(req.headers.authorization==='Bearer '+pastedKey)return [200,account('pro',{email:'m****@example.com'})]
      if(req.headers.authorization==='Bearer ta_live_fullfullfullfullfullfull0000')return [403,{code:'DEVICE_LIMIT'}]
      return [401,{code:'AUTH_FAILED'}]
    }
    if(url.pathname==='/v1/account')return [200,req.headers.authorization?account('pro',{email:'m****@example.com'}):account('free')]
    return [200,table(['ts_code','name'],[])]
  })
  const client=cloudClient({url:f.url,directory:f.dir})
  assert.equal(client.keyed,false)
  const free=await client.refreshAccount()
  assert.equal(free.plan,'free');assert.equal(free.purchasable,true);assert.equal(free.email,undefined)
  assert.equal(free.upgradeUrl,undefined,'the purchase page address is never taken from a reply')
  await assert.rejects(client.sendCode('not-an-email'),{code:'CLOUD_EMAIL_INVALID'})
  await assert.rejects(client.sendCode('soon@example.com'),{code:'CLOUD_CODE_TOO_SOON'})
  await assert.rejects(client.sendCode('bounce@example.com'),{code:'CLOUD_MAIL_FAILED'})
  await client.sendCode(' Me@Example.com ')
  const sent=f.seen.findLast(s=>s.path==='/v1/login/start')
  assert.deepEqual(sent.json,{email:'me@example.com'})
  assert.equal(sent.auth,undefined,'asking for a code carries no credential')
  await assert.rejects(client.login('me@example.com','12345'),{code:'CLOUD_CODE_INVALID'})
  await assert.rejects(client.login('me@example.com','654321'),{code:'CLOUD_CODE_INVALID'})
  await assert.rejects(client.login('me@example.com','000000'),{code:'CLOUD_CODE_LOCKED'})
  await assert.rejects(client.login('free@example.com','123456'),{code:'CLOUD_NO_PLAN'})
  assert.equal(client.status().state,'ok','a refused sign-in is not a data outage')
  await assert.rejects(readFile(join(f.dir,'cloud-key.json')),'nothing is kept before a sign-in succeeds')
  const signed=await client.login('me@example.com','123456')
  assert.equal(signed.plan,'pro');assert.equal(signed.planName,'专业版');assert.equal(signed.marketList,true)
  assert.equal(client.email,'m****@example.com','the masked address from the service, not the typed one')
  assert.equal(client.keyed,true);assert.equal(client.ownKey,true)
  assert.deepEqual(JSON.parse(await readFile(join(f.dir,'cloud-key.json'),'utf8')),{key:loginKey,email:'m****@example.com'})
  const device=JSON.parse(await readFile(join(f.dir,'cloud-device.json'),'utf8')).deviceId
  assert.ok(f.seen.filter(s=>s.path.startsWith('/v1/login/')).every(s=>s.device===device))
  // A restart picks the key up, and it wins over an operator key.
  const later=cloudClient({url:f.url,directory:f.dir,key:'operator-key-0123456789'})
  await later.get('/v1/stock_basic',{})
  assert.equal(f.seen.at(-1).auth,'Bearer '+loginKey)
  assert.equal(later.email,'m****@example.com')
  assert.equal((await later.refreshAccount()).remaining,180)
  assert.equal(await later.upgradeUrl(),f.url+'/upgrade?device='+device)
  await later.logout()
  assert.equal(later.email,undefined);assert.equal(later.ownKey,false)
  await later.get('/v1/stock_basic',{})
  assert.equal(f.seen.at(-1).auth,'Bearer operator-key-0123456789')
  await assert.rejects(readFile(join(f.dir,'cloud-key.json')))
  // Pasting a key from the purchase page.
  await assert.rejects(later.activate('short'),{code:'CLOUD_KEY_INVALID'})
  await assert.rejects(later.activate('ta_live_wrongwrongwrongwrongwrong00'),{code:'CLOUD_AUTH_FAILED'})
  await assert.rejects(later.activate('ta_live_fullfullfullfullfullfull0000'),{code:'CLOUD_DEVICE_LIMIT'})
  await assert.rejects(readFile(join(f.dir,'cloud-key.json')),'a refused key is not kept')
  assert.equal((await later.activate(pastedKey)).plan,'pro')
  assert.equal(JSON.parse(await readFile(join(f.dir,'cloud-key.json'),'utf8')).key,pastedKey)
  assert.equal(await cloudClient({url:undefined}).upgradeUrl(),undefined)
})

test('the free period and an early-user discount come from the service; a full account stops data calls for a while',async t=>{
  let full=true
  const f=await fakeCloud(t,url=>{
    if(url.pathname==='/v1/account')return [200,{code:0,data:{plan:'promo',plan_name:'限时免费<b>',limit:50,remaining:50,promo:true,purchasable:false,
      early_user:true,early_user_discount_percent:30,reset_at:'2026-03-10T00:00:00+08:00',expires_at:null}}]
    return full?[403,{code:'DEVICE_LIMIT'}]:[200,table(['ts_code','name'],[])]
  })
  const client=cloudClient({url:f.url,directory:f.dir,key:'operator-key-0123456789',clock:()=>Date.parse('2026-03-09T08:00:00Z')})
  const promo=await client.refreshAccount()
  assert.deepEqual({plan:promo.plan,name:promo.planName,promo:promo.promo,buy:promo.purchasable,early:promo.earlyUser,pct:promo.discountPercent},
    {plan:'promo',name:'限时免费',promo:true,buy:false,early:true,pct:30})
  await assert.rejects(client.get('/v1/stock_basic',{}),{code:'CLOUD_DEVICE_LIMIT'})
  full=false
  const calls=f.seen.length
  await assert.rejects(client.get('/v1/stock_basic',{}),{code:'CLOUD_DEVICE_LIMIT'})
  assert.equal(f.seen.length,calls,'no new request while resting')
})

test('boards and a board\'s members are read as the service orders them; anything malformed is dropped',()=>{
  const head={trade_date:'20261221',sessions:20,board_kind:'concept',board_as_of:'20260921'}
  const view=boardRows([
    {...head,board_code:null,board:'固态电池',brd_count:120,brd_up_pct:88.3,brd_median_pct_chg:2.1,brd_up_big:6,brd_median_ret_5d:1.2,brd_median_ret_20d:9.6,
      brd_rank_5d:40,brd_rank_20d:1,brd_main_net_5d:-32000,brd_main_net_rank_5d:300,brd_main_net_up:40,brd_main_net_count:120,brd_main_net_top:-41000,
      brd_main_net_top_code:'300750.SZ',brd_main_net_top_name:'宁德<b>时代</b>',brd_pe_ttm_median:38.2,brd_pb_median:3.1,brd_amount:512.34},
    {...head,board_code:'885001.TI',board:'白酒概念',brd_count:47,brd_median_ret_20d:4.4,brd_main_net_5d:null},
    {...head,board:'固态电池',brd_count:1},{...head,board:'',brd_count:5},{...head,board:'无数量'},{...head,trade_date:'20261218',board:'别的日子',brd_count:9},null])
  assert.deepEqual([view.date,view.sessions,view.kind,view.asOf,view.boards.map(b=>b.name)],['2026-12-21',20,'concept','2026-09-21',['固态电池','白酒概念']])
  assert.deepEqual(view.boards[0],{name:'固态电池',code:undefined,count:120,upPct:88.3,medianPct:2.1,upBig:6,median5:1.2,median20:9.6,rank5:40,rank20:1,
    mainNet5:-32000,mainRank:300,mainUp:40,mainCount:120,mainTop:-41000,mainTopName:'宁德时代',peMedian:38.2,pbMedian:3.1,amount:512.34})
  assert.deepEqual([view.boards[1].code,view.boards[1].mainNet5,view.boards[1].mainTopName],['885001.TI',undefined,undefined])
  assert.equal(boardRows([]),null)
  assert.equal(boardRows([{board:'x',brd_count:5}]),null)
  const row={...head,board_code:null,board:'固态电池'}
  const members=boardMemberRows([
    {...row,ts_code:'300750.SZ',name:'宁德时代',pct_chg:1.5,ret_5d:0.46,ret_20d:-8.18,rank_20d:118,main_net_5d:-41000,pe_ttm:21.3,pb:4.2},
    {...row,ts_code:'002594.SZ',name:null,pct_chg:null},{...row,ts_code:'300750.SZ',name:'重复'},{...row,ts_code:'830799.BJ',name:'北交所'},
    {...row,board:'别的板块',ts_code:'600519.SH'},{...row,ts_code:'bad'}])
  assert.deepEqual(members,{date:'2026-12-21',sessions:20,kind:'concept',asOf:'2026-09-21',board:{name:'固态电池',code:undefined},members:[
    {symbol:'300750.SZ',name:'宁德时代',pct:1.5,ret5:0.46,ret20:-8.18,rank20:118,mainNet5:-41000,pe:21.3,pb:4.2},
    {symbol:'002594.SZ',name:'002594.SZ',pct:undefined,ret5:undefined,ret20:undefined,rank20:undefined,mainNet5:undefined,pe:undefined,pb:undefined}]})
  assert.equal(boardMemberRows([]),null)
})

test('one board session by session is read in order, with a session under way only at the end',()=>{
  const row=(trade_date,brd_index,more={})=>({trade_date,board_kind:'concept',board_code:null,board:'固态电池',board_as_of:'20260921',brd_members:120,brd_count:118,
    brd_up_pct:60,brd_ew_pct_chg:0.8,brd_amount:412.5,brd_index,trade_time:null,...more})
  const closed=[row('20261218',100),row('20261221',101.2,{brd_ew_pct_chg:1.2,brd_amount:null})]
  const now=row('20261222',100.19,{brd_ew_pct_chg:-1,trade_time:'2026-12-22T10:32:08+08:00'})
  const day={date:'2026-12-18',index:100,pct:0.8,upPct:60,count:118,amount:412.5}
  assert.deepEqual(boardSeriesRows(closed,'2026-12-22'),{board:'固态电池',date:'2026-12-21',kind:'concept',asOf:'2026-09-21',members:120,
    days:[day,{date:'2026-12-21',index:101.2,pct:1.2,upPct:60,count:118}]})
  const live=boardSeriesRows([...closed,now,row('20261223',99)],'2026-12-23')
  assert.deepEqual([live.date,live.days.length,live.days[2]],['2026-12-21',3,{date:'2026-12-22',index:100.19,pct:-1,upPct:60,count:118,amount:412.5,live:'10:32'}])
  // Not a session of this board on or before the date: dropped.
  const odd=[...closed,row('20261221',5),row('2026',5),row('20261222',0),row('20261222',5,{board:'别的'}),row('20261222',5,{brd_count:0}),row('20261222',5,{brd_ew_pct_chg:null}),row('20270101',5),null]
  assert.deepEqual(boardSeriesRows(odd,'2026-12-22'),boardSeriesRows(closed,'2026-12-22'))
  // The changes over a window are the line's: its last close against the one that many sessions before, whatever a session under way does.
  const index=i=>100+10*Math.sin(i/7)+i/10, many=n=>Array.from({length:n},(_,i)=>row('2026'+String(601+Math.floor(i/28)*100+i%28).padStart(4,'0'),index(i)))
  const full=boardSeriesRows([...many(61),now],'2026-12-22'), ratio=n=>Math.round((index(60)/index(60-n)-1)*1e4)/100
  assert.deepEqual([full.days.length,full.ret5,full.ret20,full.ret60],[62,ratio(5),ratio(20),ratio(60)])
  const shorter=boardSeriesRows(many(60),'2026-12-22')
  assert.deepEqual([shorter.ret20!==undefined,'ret60' in shorter],[true,false])
  for(const none of [null,[],[closed[0]],[now,row('20261223',1)]])assert.equal(boardSeriesRows(none,'2026-12-23'),null)
})

test('shared briefs keep line breaks, drop malformed rows and read newest first',()=>{
  const rows=briefRows([
    {slot:'2026-12-21 08:30',kind:'盘前早报',title:'盘前早报 · 12月21日',content:'一、要闻\r\n· 第一条<b>粗</b>'},
    {slot:'2026-12-21 11:40',kind:'午间快报',title:'午间快报 · 12月21日',content:'· 第二条'},
    {slot:'yesterday',kind:'x',title:'bad',content:'bad'},
    {slot:'2026-12-20 21:30',kind:'夜间要闻',title:'',content:'no title'},
    null,
  ])
  assert.deepEqual(rows.map(r=>r.slot),['2026-12-21 11:40','2026-12-21 08:30'])
  assert.equal(rows[1].content,'一、要闻\n· 第一条粗')
  assert.deepEqual(briefRows(undefined),[])
})

test('the plan on sale is read from the purchase page and says nothing about the data service',async t=>{
  const plan={id:'pro',name:'专业版',price_cents:990,list_price_cents:3990,price_kind:'first_period',period_days:30,daily_units:200,max_devices:3,highlight:true}
  const free={id:'free',daily_units:5,max_devices:1}
  let reply=[200,{code:0,data:{free,plans:[{...plan,id:'x',name:'别的',highlight:false},plan]}}]
  const f=await fakeCloud(t,url=>url.pathname==='/web/state'?reply:[429,{code:'QUOTA_EXHAUSTED'}])
  const client=cloudClient({url:f.url,directory:f.dir})
  await assert.rejects(client.get('/v1/daily',{}),{code:'CLOUD_QUOTA_EXHAUSTED'})
  const offer={free:{daily:5,computers:1},plan:{name:'专业版',cents:990,listCents:3990,days:30,daily:200,computers:3}}
  assert.equal(client.purchasable(),undefined)
  assert.deepEqual(await client.refreshOffer(),offer)
  assert.equal(client.purchasable(),undefined,'a service that does not say')
  assert.equal(f.seen.at(-1).auth,undefined,'no credential is sent for it')
  assert.equal(client.status().code,'CLOUD_QUOTA_EXHAUSTED','what the data service last said stands')
  reply=[500,{}]
  assert.deepEqual(await client.refreshOffer(),offer,'the last one read is kept')
  reply=[200,{code:0,data:{free,plans:[plan],purchasable:true}}]
  await client.refreshOffer()
  assert.equal(client.purchasable(),true)
  reply=[503,{}]
  await client.refreshOffer()
  assert.equal(client.purchasable(),true,'the last word is kept')
  reply=[200,{code:0,data:{free,plans:[],purchasable:false}}]
  assert.equal(await client.refreshOffer(),undefined,'nothing on sale')
  assert.equal(client.purchasable(),false)
  assert.deepEqual([null,{plans:[plan]},{free,plans:[{...plan,price_cents:9.9}]}].map(saleOf),[undefined,undefined,undefined])
  assert.equal(await cloudClient({url:undefined}).refreshOffer(),undefined)
})

test('the market\'s state is read only whole, and its history only for that state',()=>{
  const row={trade_date:'20261225',state:'pullback',sessions_in_state:3,since:'20261223',ew_vs_ma20:-4.21,ma20_chg_5d:1.31,flat_band:0.5,held_from:'20251209',held_sessions:255}
  assert.deepEqual(marketStateRow([row],'2026-12-26'),{date:'2026-12-25',key:'pullback',sessions:3,since:'2026-12-23',vsMa20:-4.21,maChange:1.31,band:0.5})
  for(const odd of [{state:'euphoric'},{trade_date:'20261227'},{since:'20261226'},{since:null},{sessions_in_state:0},{ew_vs_ma20:null},{ma20_chg_5d:null},{flat_band:undefined}])
    assert.equal(marketStateRow([{...row,...odd}],'2026-12-26'),null,JSON.stringify(odd))
  for(const none of [[],null,undefined,[null]])assert.equal(marketStateRow(none,'2026-12-26'),null)
  // A run that reaches the oldest session a state can be read on is marked a floor; anything but true is not.
  assert.equal(marketStateRow([{...row,sessions_at_least:true}],'2026-12-26').atLeast,true)
  for(const not of [false,1,'true',null])assert.equal('atLeast' in marketStateRow([{...row,sessions_at_least:not}],'2026-12-26'),false)

  const past={horizon:5,from:'20200213',to:'20261221',days:68,episodes:37,windows:33,up_pct:53,up_margin:18,median:0.42,p25:-2.8,p75:3.59}
  const rows=[{...past,state:'all',episodes:null,up_pct:54},{...past,state:'pullback'},{...past,state:'pullback',horizon:20,windows:26,up_pct:null,up_margin:null,median:null,p25:null,p75:null},{...past,state:'falling'}]
  assert.deepEqual(marketStateHistoryRows(rows,'pullback','2026-12-26'),[
    {horizon:5,from:'2020-02-13',to:'2026-12-21',days:68,episodes:37,windows:33,up:53,margin:18,median:0.42,p25:-2.8,p75:3.59,every:54},
    {horizon:20,from:'2020-02-13',to:'2026-12-21',days:68,episodes:37,windows:26}])
  // A row with some of its figures is a row with none; one without its counts, or of later sessions, is no row.
  assert.equal('up' in marketStateHistoryRows([{...past,state:'pullback',p75:null}],'pullback','2026-12-26')[0],false)
  assert.deepEqual(marketStateHistoryRows([{...past,state:'pullback',episodes:null},{...past,state:'pullback',to:'20270101'},{...past,state:'pullback',from:null}],'pullback','2026-12-26'),[])
  assert.deepEqual(marketStateHistoryRows(null,'pullback','2026-12-26'),[])
})

test('those the project thanks are read strictly: a kind, a name and a day, and at most an account and a provider',()=>{
  assert.deepEqual(sponsorRows([
    {kind:'token',name:' 乙 ',github:'',provider:'某模型<b>服务</b>',day:'2026-12-20',email:'b@example.com'},
    {kind:'money',name:'甲',github:'some-one',provider:'',day:'2026-12-01'},
    {kind:'money',name:'丙',github:'https://github.com/x',day:'2026-11-30'},
    {kind:'code',name:'己',github:'coder',provider:'修了续跑',day:'2026-11-20',avatar:'data:image/png;base64,iVBORw0KGgo='},
    {kind:'code',name:'庚',github:'other',day:'2026-11-19',avatar:'https://example.com/picture.png'},
    {kind:'gift',name:'丁',day:'2026-11-01'},{kind:'money',name:'',day:'2026-11-01'},{kind:'money',name:'戊',day:'last week'},null,
  ]),[
    {kind:'token',name:'乙',day:'2026-12-20',provider:'某模型服务'},
    {kind:'money',name:'甲',day:'2026-12-01',github:'some-one'},
    {kind:'money',name:'丙',day:'2026-11-30'},
    {kind:'code',name:'己',day:'2026-11-20',github:'coder',provider:'修了续跑',avatar:'data:image/png;base64,iVBORw0KGgo='},
    {kind:'code',name:'庚',day:'2026-11-19',github:'other'},
  ])
  assert.deepEqual(sponsorRows(undefined),[])
})
