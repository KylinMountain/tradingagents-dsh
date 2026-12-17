import assert from 'node:assert/strict'
import test from 'node:test'
import {coverageRows,createDataClient,dataOverview,DataRefusal,directorySchedule,marketControl,parseDataView} from '../../src/ui/data-api.ts'
const state={ok:true,configured:true,sourceConfigured:true,
  latest:{symbol:'600000.SH',asOf:'2026-01-05',version:'TEST-DATA',importedAt:'2026-01-05T00:00:00Z',source:'import',coverage:{news:'missing'},hasChart:false,path:'/discarded',secret:'discarded'},
  snapshots:[],lastAttempt:{at:'2026-01-05T00:00:00Z',status:'unchanged'},schedule:{enabled:false,status:'disabled',time:'18:00',timezone:'Asia/Shanghai',days:'trading-days'}}
const json=(value:unknown)=>new Response(JSON.stringify(value))
test('reads a real-shaped data summary without exposing local paths or credentials',()=>{
  const result=parseDataView(state)
  assert.equal(result.latest?.coverage.news,'missing')
  assert.equal(result.lastAttempt?.status,'unchanged')
  assert.ok(!JSON.stringify(result).includes('discarded'))
  assert.equal(parseDataView({...state,schedule:{...state.schedule,enabled:true}}).schedule,null)
})
test('sends only packet bytes as parsed JSON and refuses unsupported scheduling',async()=>{
  const requests:unknown[]=[]
  const client=createDataClient(async(url,options)=>{
    assert.equal(url,'/api/tradingagents/data');assert.equal(options?.credentials,'same-origin')
    const body=options?.body?JSON.parse(String(options.body)):undefined
    requests.push(body)
    return body?.action==='schedule'?json({ok:false,code:'SCHEDULE_UNAVAILABLE'}):json(state)
  })
  await client.read()
  await client.act({action:'import',packet:{version:'TEST-DATA'}})
  const schedule={action:'schedule',time:'18:00',timezone:'Asia/Shanghai',days:'daily',scope:'market',enabled:false} as const
  await assert.rejects(client.act(schedule),/无法启用定时同步/)
  assert.deepEqual(requests,[undefined,{action:'import',packet:{version:'TEST-DATA'}},schedule])
})

test('core coverage separates unavailable declarations from undeclared categories',()=>{
  const latest=parseDataView(state).latest!
  assert.deepEqual(coverageRows(null),[['market','undeclared'],['fundamentals','undeclared'],['news','undeclared'],['smart_money','undeclared']])
  assert.deepEqual(coverageRows({...latest,hasChart:true,coverage:{fundamentals_analyst:'available',news:'missing',macro_analyst:'available'}}),
    [['market','available'],['fundamentals','available'],['news','missing'],['smart_money','undeclared'],['macro_analyst','available']])
  assert.deepEqual(coverageRows({...latest,coverage:{daily:'missing'}})[0],['market','missing'])
})

test('old schedule data cannot hide the catalog; statuses distinguish historical duplicate',()=>{
  const result=parseDataView({...state,schedule:{...state.schedule,timezone:'America/Chicago'},lastAttempt:{...state.lastAttempt,status:'historical_duplicate'}})
  assert.equal(result.schedule,null)
  assert.equal(result.latest?.version,'TEST-DATA')
  assert.equal(result.lastAttempt?.status,'historical_duplicate')
})

test('plain HTTP and typed owner refusals are distinct from temporary unavailability',async()=>{
  for(const reply of [new Response('Unauthorized',{status:401}),new Response('Forbidden',{status:403}),json({ok:false,code:'OWNER_REQUIRED'})]){
    await assert.rejects(createDataClient(async()=>reply).read(),(reason:unknown)=>reason instanceof DataRefusal&&reason.denied)
  }
  await assert.rejects(createDataClient(async()=>json({ok:false,code:'DATA_UNAVAILABLE'})).read(),(reason:unknown)=>reason instanceof DataRefusal&&!reason.denied)
  await assert.rejects(createDataClient(async()=>json({ok:false,code:'DATA_CAPACITY'})).act({action:'sync'}),/128 份.*已有快照保留/)
})

test('historical duplicate identifies the active same-key snapshot rather than global latest',()=>{
  const matchedSha256='a'.repeat(64), activeSha256='b'.repeat(64)
  const matched={...state.latest,version:'OLD',sha256:matchedSha256}
  const active={...state.latest,version:'ACTIVE',sha256:activeSha256}
  const latest={...state.latest,symbol:'000001.SZ',version:'OTHER'}
  const lastAttempt={...state.lastAttempt,status:'historical_duplicate',matchedSha256,activeSha256}
  const result=parseDataView({...state,latest,snapshots:[latest,active,matched],lastAttempt})
  assert.equal(result.latest?.version,'OTHER')
  assert.deepEqual(result.lastAttempt?.activeSnapshot,{symbol:active.symbol,asOf:active.asOf,version:'ACTIVE'})
  assert.ok(!JSON.stringify(result).includes(activeSha256))
  assert.equal(parseDataView({...state,snapshots:[latest,matched],lastAttempt}).lastAttempt?.activeSnapshot,undefined)
})

test('fetches BaoStock only with scoped symbol and dates, decoding verified snapshots',async()=>{
  const intent={action:'fetch_baostock',symbol:'600000.SH',start:'2026-01-01',asOf:'2026-01-05'} as const
  const client=createDataClient(async(url,options)=>{
    assert.equal(url,'/api/tradingagents/data')
    assert.equal(options?.method,'POST')
    assert.equal(options?.credentials,'same-origin')
    assert.deepEqual(JSON.parse(String(options?.body)),intent)
    return json({...state,baoStockConfigured:true,latest:{...state.latest,source:'baostock',hasChart:true}})
  })
  const result=await client.act(intent)
  assert.equal(result.baoStockConfigured,true)
  assert.equal(result.latest?.source,'baostock')
  assert.equal(result.latest?.hasChart,true)
})

test('single and all-directory requests preserve exactly the chosen scope',async()=>{
  const requests:unknown[]=[]
  const client=createDataClient(async(_url,options)=>{
    requests.push(JSON.parse(String(options?.body)))
    return json({...state,marketSourceConfigured:true, dataDirectory:{configured:true,selection:'nightly',choices:['nightly']},
      marketSnapshot:{asOf:'2026-01-05',scope:'all',importedAt:'2026-01-05T00:00:00Z',coverage:{status:'unverified',symbols:12}},
      schedule:{enabled:true,scope:'market',days:'daily',timezone:'Asia/Shanghai',time:'19:30',status:'ready',nextRun:'2026-01-06T11:30:00Z',lastRun:null}})
  })
  const district={action:'sync_market',scope:'all',asOf:'2026-01-05'} as const
  const single={...district,scope:'single',symbol:'600000.SH'} as const
  const result=await client.act(district)
  await client.act(single)
  assert.deepEqual(requests,[district,single])
  assert.equal(result.marketSnapshot?.symbols,12)
  assert.equal(result.schedule?.scope,'market')
  assert.equal(result.dataDirectory.selection,'nightly')
})

test('directory chart GET reads exact persisted identity and last actual bar date',async()=>{
  const request=[]
  const client=createDataClient(async(url,options)=>{
    request.push([url,options?.method])
    return json({ok:true,chart:{symbol:'600000.SH',asOf:'2026-01-08',source:'Approved local',adjustment:'unadjusted',
      bars:[{date:'2026-01-05',open:2,high:3,low:1,close:2,volume:10}]}})
  })
  const chart=await client.chart('600000.SH','2026-01-08')
  assert.equal(chart?.lastBarDate,'2026-01-05')
  assert.deepEqual(request,[['/api/tradingagents/data?symbol=600000.SH&asOf=2026-01-08',undefined]])
  await assert.rejects(client.chart('000001.SZ','2026-01-08'),/无法核实/)
  await assert.rejects(createDataClient(async()=>new Response('Forbidden',{status:403})).chart('600000.SH','2026-01-08'),(error:unknown)=>error instanceof DataRefusal&&error.denied)
})

test('scheduled failure preserves verified scope and maps the actual Host refusal',()=>{
  const result=parseDataView({...state,schedule:{enabled:true,scope:'market',days:'daily',timezone:'Asia/Shanghai',
    time:'19:30',status:'ready',nextRun:null,lastRun:{at:'2026-01-05T00:00:00Z',scope:'symbol',status:'failed',code:'MARKET_NO_SYMBOL'}}})
  assert.equal(result.schedule?.lastRun?.scope,'symbol')
  assert.equal(result.schedule?.lastRun?.code,'MARKET_NO_SYMBOL')
  assert.match(new DataRefusal(result.schedule!.lastRun!.code!).message,/未包含所选标的/)
  assert.match(new DataRefusal('MARKET_INVALID_PACKET').message,/未通过.*校验/)
  assert.match(new DataRefusal('MARKET_INVALID_INPUT').message,/标的和截至日期/)
  assert.equal(new DataRefusal('BAOSTOCK_BUSY').message,new DataRefusal('MARKET_BUSY').message)
})

const directory={
  asOf:'2026-01-06',scope:'all',importedAt:'2026-01-07T00:00:00Z',
  coverage:{status:'unverified',symbols:2},
}

test('overview shows only actual datasets and keeps their independent cutoff and acceptance times',()=>{
  assert.deepEqual(dataOverview(null),{datasets:[],attempt:null})
  assert.deepEqual(dataOverview(parseDataView(state)).datasets,[
    {kind:'research',asOf:'2026-01-05',importedAt:'2026-01-05T00:00:00Z'},
  ])
  const directoryOnly=parseDataView({...state,latest:null,marketSnapshot:directory})
  assert.deepEqual(dataOverview(directoryOnly).datasets,[
    {kind:'directory',asOf:'2026-01-06',importedAt:'2026-01-07T00:00:00Z'},
  ])
  assert.deepEqual(dataOverview(parseDataView({...state,marketSnapshot:directory})).datasets,[
    {kind:'research',asOf:'2026-01-05',importedAt:'2026-01-05T00:00:00Z'},
    {kind:'directory',asOf:'2026-01-06',importedAt:'2026-01-07T00:00:00Z'},
  ])
})

test('chronological attempts use instants across offsets and never advance acceptance times',()=>{
  const schedule={enabled:true,scope:'market',days:'daily',timezone:'Asia/Shanghai',time:'19:30',status:'ready',
    nextRun:'2026-01-08T11:30:00Z',lastRun:{at:'2026-01-07T23:45:00-05:00',day:'2026-01-08',status:'failed',code:'MARKET_NO_SYMBOL'}}
  const lastAttempt={at:'2026-01-08T02:00:00Z',status:'unchanged'}
  const baseline={...state,marketSnapshot:directory,schedule,lastAttempt}
  const failure=dataOverview(parseDataView(baseline))
  assert.equal(failure.attempt?.kind,'scheduled')
  assert.equal(failure.attempt?.status,'failed')
  const noChange=dataOverview(parseDataView({...baseline,lastAttempt:{...lastAttempt,at:'2026-01-08T05:00:00Z'}}))
  assert.equal(noChange.attempt?.kind,'manual')
  assert.equal(noChange.attempt?.status,'unchanged')
  assert.deepEqual(noChange.datasets,failure.datasets)
})

test('only a connected directory with dated data enables one-click market sync',async()=>{
  const available={...state,marketSourceConfigured:true,baoStockConfigured:true,
    dataDirectory:{configured:true,selection:'nightly',choices:['nightly'],latestFileDate:'2026-01-09'}}
  // Evidence and a provider flag alone are not a market directory.
  assert.deepEqual(marketControl(parseDataView({...state,baoStockConfigured:true})),{label:'接入行情',action:null})
  assert.equal(marketControl(parseDataView({...available,marketSourceConfigured:false})).action,null)
  assert.deepEqual(marketControl(parseDataView({...available,dataDirectory:{...available.dataDirectory,latestFileDate:null}})),
    {label:'检查目录',action:null})
  const {label,action}=marketControl(parseDataView(available))
  assert.equal(label,'同步行情')
  assert.deepEqual(action,{action:'sync_market',scope:'all',asOf:'latest',selection:'nightly'})
  const calls:unknown[]=[]
  const client=createDataClient(async(_url,options)=>{
    calls.push(JSON.parse(String(options?.body)))
    return json({...available,lastAttempt:{at:'2026-01-10T10:30:00Z',status:'saved',
      marketAsOf:'2026-01-09',marketSymbols:555,marketScope:'all'}})
  })
  const result=await client.act(action!)
  assert.deepEqual(calls,[action])
  assert.equal(result.lastAttempt?.marketSymbols,555)
  assert.equal(result.lastAttempt?.marketScope,'all')
  assert.equal(result.lastAttempt?.marketAsOf,'2026-01-09')
})

test('an existing schedule needs explicit replacement to expand its scope',()=>{
  const saved={enabled:true,scope:'symbol',symbol:'600000.SH',source:'directory',
    days:'daily',timezone:'Asia/Shanghai',time:'16:30',status:'ready',nextRun:null,lastRun:null}
  const view=parseDataView({...state,schedule:saved})
  const stop=directorySchedule(view.schedule,false,'18:45')
  assert.deepEqual(stop,{action:'schedule',scope:'symbol',source:'directory',symbol:'600000.SH',
    enabled:false,days:'daily',timezone:'Asia/Shanghai',time:'16:30'})
  const replace=directorySchedule(view.schedule,true,'18:45')
  assert.deepEqual(replace,{action:'schedule',scope:'market',source:'directory',
    enabled:true,days:'daily',timezone:'Asia/Shanghai',time:'18:45'})
  assert.equal(view.schedule?.scope,'symbol')
  assert.equal(view.schedule?.enabled,true)
  assert.equal(directorySchedule(null,true,'19:00').scope,'market')
})
