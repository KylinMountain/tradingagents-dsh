import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { barCache } from '../../src/host/bar-cache.mjs'
import { autoEvidence } from '../../src/host/auto-evidence.mjs'
import { cloudBarProvider, cloudClient, cloudEvidence, cloudSource, cloudUrl, dailyBar, defaultCloudUrl,
  tableRows, briefRows } from '../../src/host/cloud.mjs'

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

test('the cloud address must be HTTPS (or a local test service) and is off until set',()=>{
  assert.equal(defaultCloudUrl,undefined)
  assert.equal(cloudUrl({}),undefined)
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

test('Tushare-shaped daily bars, a stable device id, and the key only when given',async t=>{
  const fields=['ts_code','trade_date','open','high','low','close','vol','amount']
  const f=await fakeCloud(t,url=>{
    if(url.searchParams.get('trade_date')==='latest')return [200,table(fields,[
      ['600000.SH','20260309',10,11,9,10.5,1000,1],['000001.SZ','20260309',8,8.2,7.9,8.1,500,1],['000002.SZ','20260309',7,7,7,7,0,0]])]
    return [200,table(fields,[['600000.SH','20260306',10,11,9,10.2,100,1],['600000.SH','20260305',9,10,8.5,9.5,200,1]])]
  })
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
  const snap=await cloudBarProvider(again).snapshot()
  assert.equal(f.seen[1].device,saved.deviceId,'device id survives a restart')
  assert.equal(f.seen[1].auth,'Bearer sk-test-0123456789abcdef')
  assert.equal(snap.date,'2026-03-09')
  assert.deepEqual(snap.items.map(i=>i.symbol),['600000.SH','000001.SZ'])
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
  now+=11*60_000;mode='auth'
  await assert.rejects(provider.fetch({symbol:'600000.SH',start:'2026-03-01',end:'2026-03-06'}),{code:'CLOUD_AUTH_FAILED'})
  now+=11*60_000;mode='down'
  await assert.rejects(provider.fetch({symbol:'600000.SH',start:'2026-03-01',end:'2026-03-06'}),{code:'CLOUD_UNAVAILABLE'})
  await assert.rejects(provider.fetch({symbol:'600000.SH',start:'2026-03-01',end:'2026-03-06'}),{code:'CLOUD_UNAVAILABLE'})
  assert.equal(f.seen.length,4,'an outage is asked again next time')
  mode='plan'
  await assert.rejects(provider.snapshot(),{code:'CLOUD_PLAN_REQUIRED'})
  mode='none'
  assert.equal(await provider.fetch({symbol:'600000.SH',start:'2026-03-01',end:'2026-03-06'}),null)
  assert.equal(client.status().state,'ok')
  assert.equal(f.seen.length,6)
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
    [['market','ok',cloudSource],['valuation','unavailable',cloudSource],['moneyflow','unavailable',cloudSource],
      ['fundamentals','unavailable',cloudSource],['announcements','unavailable',cloudSource],['news','unavailable',cloudSource]])
})

test('valuation and money flow follow Tushare daily_basic and moneyflow; an endpoint not offered yet is a gap, not an outage',async t=>{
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
  assert.match(valItem.summary,/^估值（2026-03-06，TradingAgents Cloud）：市盈率 TTM 29\.00，市净率 1\.20，市销率 TTM 3\.10，股息率 TTM 4\.50%，总市值 3000\.00 亿元/)
  assert.match(valItem.summary,/近 6 个交易日市盈率 TTM 在 24\.00 到 29\.00 之间/)
  assert.match(flowItem.summary,/^资金流向（近 6 个交易日，2026-03-01 至 2026-03-06，TradingAgents Cloud）：主力（大单 \+ 特大单）净流入 \+1\.80 亿元，其中特大单 \+1\.20 亿元、大单 \+6000 万元；中小单净流入 -1200 万元/)
  assert.match(flowItem.summary,/6 天主力净流入/)
  assert.deepEqual(got.collection.filter(c=>['valuation','moneyflow'].includes(c.kind)).map(c=>[c.kind,c.status,c.count]),[['valuation','ok',6],['moneyflow','ok',6]])
  // Before the service offers them: a named gap, and the service still reads as fine.
  offered=false
  await assert.rejects(source.valuation({symbol:'600001.SH',asOf:'2026-03-09'}),{code:'CLOUD_NOT_OFFERED'})
  const later=await autoEvidence({directory:join(f.dir,'b'),source}).collect({symbol:'600001.SH',asOf:'2026-03-09',chart})
  assert.match(later.items.at(-1).summary,/估值（云端暂未提供）、资金流向（云端暂未提供）/)
  assert.notEqual(client.status().code,'CLOUD_UNAVAILABLE')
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
  assert.deepEqual(got.coverage,{market:'available',valuation:'missing',moneyflow:'missing',fundamentals:'available',announcements:'missing',news:'missing'})
  assert.equal(client.status().state,'ok')
})

test('cloud evidence follows Tushare fields and never looks past the research date',async t=>{
  const f=await fakeCloud(t,url=>{
    switch(url.pathname){
      case '/v1/fina_indicator':return [200,table(['ts_code','ann_date','end_date','total_revenue','n_income_attr_p','or_yoy','netprofit_yoy','eps','roe_waa','grossprofit_margin','bps','ocfps'],
        [['600000.SH','20251030','20250930',5e9,8e8,12.5,-3.2,0.42,6.1,31.2,15.1,0.8],['600000.SH','20260420','20251231',7e9,1e9,1,1,1,1,1,1,1]])]
      case '/v1/anns':return [200,table(['ts_code','ann_date','title','ann_type'],[['600000.SH','20260302','关于回购股份的公告','重大事项'],['600000.SH','20260312','晚了','']])]
      case '/v1/news':return [200,table(['datetime','title','content','src'],[['2026-03-08 10:00:00','公司获大单','正文','某报'],['2026-03-11 09:00:00','未来','','']])]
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
  assert.deepEqual(news.rows.map(r=>[r.date,r.title,r.source]),[['2026-03-08','公司获大单','某报']])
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
