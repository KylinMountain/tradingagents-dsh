import assert from 'node:assert/strict'
import test from 'node:test'
import {coverageRows,createDataClient,DataRefusal,parseBriefs,parseDataView} from '../../src/ui/data-api.ts'
const state={ok:true,configured:true,sourceConfigured:true,bars:{configured:true,source:'TradingAgents Cloud'},
  latest:{symbol:'600000.SH',asOf:'2026-01-05',version:'TEST-DATA',importedAt:'2026-01-05T00:00:00Z',source:'import',coverage:{news:'missing'},hasChart:false,path:'/discarded',secret:'discarded'},
  snapshots:[],lastAttempt:{at:'2026-01-05T00:00:00Z',status:'unchanged'}}
const json=(value:unknown)=>new Response(JSON.stringify(value))
test('reads a real-shaped data summary without exposing local paths or credentials',()=>{
  const result=parseDataView(state)
  assert.equal(result.latest?.coverage.news,'missing')
  assert.equal(result.lastAttempt?.status,'unchanged')
  assert.deepEqual(result.bars,{configured:true,source:'TradingAgents Cloud'})
  assert.ok(!JSON.stringify(result).includes('discarded'))
  assert.deepEqual(parseDataView({...state,bars:{configured:true,source:'<script>'}}).bars,{configured:true,source:null})
  assert.deepEqual(parseDataView({...state,bars:undefined}).bars,{configured:false,source:null})
})
test('sends only packet bytes as parsed JSON; old schedule fields are ignored',async()=>{
  const requests:unknown[]=[]
  const client=createDataClient(async(url,options)=>{
    assert.equal(url,'/api/tradingagents/data');assert.equal(options?.credentials,'same-origin')
    const body=options?.body?JSON.parse(String(options.body)):undefined
    requests.push(body)
    return json({...state,schedule:{enabled:true,time:'18:00'}})
  })
  const view=await client.read()
  assert.ok(!('schedule' in view))
  await client.act({action:'import',packet:{version:'TEST-DATA'}})
  assert.deepEqual(requests,[undefined,{action:'import',packet:{version:'TEST-DATA'}}])
})
test('older catalogs with legacy market snapshots still read',()=>{
  const old={...state.latest,source:'baostock'}
  assert.equal(parseDataView({...state,latest:old,snapshots:[old]}).latest?.source,'baostock')
})

test('core coverage separates unavailable declarations from undeclared categories',()=>{
  const latest=parseDataView(state).latest!
  assert.deepEqual(coverageRows(null),[['market','undeclared'],['fundamentals','undeclared'],['news','undeclared'],['smart_money','undeclared']])
  assert.deepEqual(coverageRows({...latest,hasChart:true,coverage:{fundamentals_analyst:'available',news:'missing',macro_analyst:'available'}}),
    [['market','available'],['fundamentals','available'],['news','missing'],['smart_money','undeclared'],['macro_analyst','available']])
  assert.deepEqual(coverageRows({...latest,coverage:{daily:'missing'}})[0],['market','missing'])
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

test('chart GET reads the requested identity and reports the last actual bar date',async()=>{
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


test('analyst seats: every seat is described and limited seats say why',async()=>{
  const {analystInfo,parseAnalysts}=await import('../../src/ui/data-api.ts')
  const {defaultAnalystIds}=await import('../../src/research/catalog.mts')
  assert.deepEqual(Object.keys(analystInfo).sort(),[...defaultAnalystIds].sort())
  assert.deepEqual(Object.entries(analystInfo).filter(([,v])=>v.limit).map(([k])=>k).sort(),
    ['macro_analyst','social_media_analyst'])
  assert.deepEqual(parseAnalysts({selected:['news_analyst','x-bad','other'],all:['news_analyst','market_analyst'],saved:true}),
    {selected:['news_analyst'],all:['news_analyst','market_analyst'],saved:true,rounds:1,mode:'standard',modes:['quick','standard','full'],horizons:['short','long']})
  assert.equal(parseAnalysts({selected:[],all:[],rounds:2}).rounds,2)
  assert.deepEqual(parseAnalysts(null),{selected:[],all:[],saved:false,rounds:1,mode:'standard',modes:['quick','standard','full'],horizons:['short','long']})
  // The horizons of the next study, short first; a Host that names none it knows looks at both.
  assert.deepEqual([['long'],['long','short'],['week'],[],'short'].map(horizons=>parseAnalysts({horizons}).horizons),
    [['long'],['short','long'],['short','long'],['short','long'],['short','long']])
  const {horizonInfo}=await import('../../src/ui/data-api.ts')
  assert.deepEqual(Object.keys(horizonInfo),(await import('../../src/research/horizon.mts')).horizonIds)
  // The modes the Host offers; one that says nothing offers all three.
  assert.deepEqual(parseAnalysts({modes:['standard','quick','deep']}).modes,['quick','standard'])
  assert.deepEqual(parseAnalysts({modes:'full'}).modes,['quick','standard','full'])
  // quick and full are kept; anything else, or a Host from before modes, reads as standard
  assert.deepEqual(['quick','full','standard','deep',undefined].map(mode=>parseAnalysts({selected:[],all:[],mode}).mode),
    ['quick','full','standard','standard','standard'])
})

test('the data service state reads as one plain line',async()=>{
  const {parseCloud,cloudText}=await import('../../src/ui/data-api.ts')
  assert.deepEqual(parseCloud(undefined),{enabled:false,keyed:false,state:'off'})
  assert.equal(cloudText(parseCloud(undefined)),'')
  const ok=parseCloud({enabled:true,keyed:false,state:'ok',limit:5,remaining:3,at:'2026-03-09T08:00:00Z'})
  assert.equal(cloudText(ok),'数据由 TradingAgents 云端提供，现在用的是免费额度，不用登录。今天还能取 3/5 只股票。')
  const spent=parseCloud({enabled:true,state:'error',code:'CLOUD_QUOTA_EXHAUSTED',resetAt:'2026-03-09T16:00:00Z'})
  assert.equal(cloudText(spent),'今天的免费额度用完了，2026/3/10 00:00:00 恢复。升级套餐可以多研究几只。')
  assert.match(cloudText(parseCloud({enabled:true,state:'error',code:'CLOUD_NOT_CONFIGURED'})),/还没开通/)
  assert.match(cloudText(parseCloud({enabled:true,keyed:true,state:'error',code:'CLOUD_AUTH_FAILED',ownKey:true})),/登录已失效/)
  assert.equal(parseCloud({enabled:true,state:'error',code:'rm -rf'}).code,undefined)
})

test('plan, quota and the purchase page come from the service; other pages are not opened',async()=>{
  const {parseCloud,cloudText}=await import('../../src/ui/data-api.ts')
  const state=parseCloud({enabled:true,keyed:true,ownKey:true,email:'m****@example.com',state:'ok',account:{plan:'pro',limit:200,remaining:180,expiresAt:'2027-03-09T00:00:00Z'},
    upgradeUrl:'https://data.example.com/upgrade?device=d1'})
  assert.equal(cloudText(state),'数据由 TradingAgents 云端提供，用的是 m****@example.com 的套餐额度。当前套餐：专业版。今天还能取 180/200 只股票。')
  assert.equal(state.upgradeUrl,'https://data.example.com/upgrade?device=d1')
  assert.equal(parseCloud({enabled:true,email:'<b>@x'}).email,undefined)
})

test('the free period hides buying; max and promo plans have names; an early-user discount is read',async()=>{
  const {parseCloud,cloudText,canBuy,planName}=await import('../../src/ui/data-api.ts')
  assert.equal(planName('max'),'旗舰版');assert.equal(planName('promo'),'限时免费');assert.equal(planName('x1','季卡'),'季卡')
  const promo=parseCloud({enabled:true,state:'ok',upgradeUrl:'https://data.example.com/upgrade?device=d1',
    account:{plan:'promo',planName:'限时免费',limit:50,remaining:49,promo:true,purchasable:false,earlyUser:true,discountPercent:30}})
  assert.equal(canBuy(promo),false)
  assert.equal(cloudText(promo),'现在是限时免费期，不用登录。今天还能取 49/50 只股票。')
  assert.equal(promo.account?.discountPercent,30)
  const paid=parseCloud({enabled:true,state:'ok',upgradeUrl:'https://data.example.com/upgrade?device=d1',account:{plan:'max',planName:'旗舰版',purchasable:true}})
  assert.equal(canBuy(paid),true)
  assert.match(cloudText(paid),/当前套餐：旗舰版/)
  assert.equal(parseCloud({enabled:true,account:{discountPercent:150}}).account?.discountPercent,undefined)
  for(const bad of ['javascript:alert(1)','http://data.example.com/upgrade','https://u:p@data.example.com/upgrade','https://data.example.com/pay'])
    assert.equal(parseCloud({enabled:true,upgradeUrl:bad}).upgradeUrl,undefined)
})

test('briefs from the host are read strictly',async()=>{
  assert.deepEqual(parseBriefs({briefs:[{slot:'2026-12-21 15:30',kind:'收盘晚报',title:'收盘晚报 · 12月21日',content:'· 一条'},{slot:'x',kind:'a',title:'b',content:'c'},7]}),
    [{slot:'2026-12-21 15:30',kind:'收盘晚报',title:'收盘晚报 · 12月21日',content:'· 一条'}])
  assert.deepEqual(parseBriefs(null),[])
  const client=createDataClient(async url=>{
    assert.equal(String(url),'/api/tradingagents/data?briefs=1')
    return new Response(JSON.stringify({ok:true,briefs:[{slot:'2026-12-21 21:30',kind:'夜间要闻',title:'夜间要闻',content:'· x'}]}),{status:200})
  })
  assert.equal((await client.briefs()).length,1)
  const refused=createDataClient(async()=>new Response(JSON.stringify({ok:false,code:'CLOUD_UNAVAILABLE'}),{status:503}))
  await assert.rejects(refused.briefs(),DataRefusal)
})
