import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { barCache } from '../../src/host/bar-cache.mjs'
import { autoEvidence } from '../../src/host/auto-evidence.mjs'
import { cloudBarProvider, cloudClient, cloudEvidence, cloudSource, cloudUrl, dailyBar, defaultCloudUrl,
  tableRows } from '../../src/host/cloud.mjs'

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
    [['market','ok',cloudSource],['fundamentals','unavailable',cloudSource],['announcements','unavailable',cloudSource],['news','unavailable',cloudSource]])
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

test('paid plans need an emailed-code sign-in; the session is kept, restored after a restart and dropped on sign-out',async t=>{
  const token='tas_0123456789abcdef0123'
  const f=await fakeCloud(t,(url,req,json)=>{
    if(url.pathname==='/v1/auth/code')return json?.email==='me@example.com'?[200,{code:0,msg:'',data:{expires_in:600,resend_after:60}}]:[429,{code:'RATE_LIMITED'}]
    if(url.pathname==='/v1/auth/login'){
      if(json?.code==='000000')return [400,{code:'CODE_EXPIRED'}]
      return json?.email==='me@example.com'&&json?.code==='123456'
        ?[200,{code:0,data:{token,email:'me@example.com',plan:'pro',limit:200,remaining:200,expires_at:'2027-03-09T00:00:00+08:00'}}]
        :[400,{code:'CODE_INVALID'}]
    }
    if(url.pathname==='/v1/auth/logout')return [200,{code:0}]
    if(url.pathname==='/v1/account')return [200,{code:0,data:req.headers.authorization?{plan:'pro',limit:200,remaining:180}:{plan:'free',limit:5,remaining:4}}]
    return [200,table(['ts_code','name'],[])]
  })
  const client=cloudClient({url:f.url,directory:f.dir})
  assert.equal(client.keyed,false)
  assert.deepEqual({...await client.refreshAccount(),at:undefined},{plan:'free',limit:5,remaining:4,resetAt:undefined,expiresAt:undefined,at:undefined})
  await assert.rejects(client.sendCode('not-an-email'),{code:'CLOUD_EMAIL_INVALID'})
  await assert.rejects(client.sendCode('other@example.com'),{code:'CLOUD_RATE_LIMITED'})
  await client.sendCode(' Me@Example.com ')
  const sent=f.seen.findLast(s=>s.path==='/v1/auth/code')
  assert.deepEqual(sent.json,{email:'me@example.com'})
  assert.equal(sent.auth,undefined,'asking for a code carries no credential')
  await assert.rejects(client.login('me@example.com','12345'),{code:'CLOUD_CODE_INVALID'})
  await assert.rejects(client.login('me@example.com','654321'),{code:'CLOUD_CODE_INVALID'})
  await assert.rejects(client.login('me@example.com','000000'),{code:'CLOUD_CODE_EXPIRED'})
  assert.equal(client.status().state,'ok','a wrong code is not a data outage')
  await assert.rejects(readFile(join(f.dir,'cloud-session.json')),'nothing is kept before a sign-in succeeds')
  const signed=await client.login('me@example.com','123456')
  assert.equal(signed.plan,'pro')
  assert.equal(client.email,'me@example.com')
  assert.equal(client.keyed,true)
  const device=JSON.parse(await readFile(join(f.dir,'cloud-device.json'),'utf8')).deviceId
  assert.ok(f.seen.filter(s=>s.path.startsWith('/v1/auth/')).every(s=>s.device===device))
  // A restart picks the session up, and it wins over an operator key.
  const later=cloudClient({url:f.url,directory:f.dir,key:'operator-key-0123456789'})
  await later.get('/v1/stock_basic',{})
  assert.equal(f.seen.at(-1).auth,'Bearer '+token)
  assert.equal(later.email,'me@example.com')
  assert.equal((await later.refreshAccount()).remaining,180)
  assert.equal(await later.upgradeUrl(),f.url+'/upgrade?device='+device)
  await later.logout()
  assert.equal(f.seen.findLast(s=>s.path==='/v1/auth/logout').auth,'Bearer '+token)
  assert.equal(later.email,undefined)
  await later.get('/v1/stock_basic',{})
  assert.equal(f.seen.at(-1).auth,'Bearer operator-key-0123456789')
  await assert.rejects(readFile(join(f.dir,'cloud-session.json')))
  assert.equal(await cloudClient({url:undefined}).upgradeUrl(),undefined)
})
