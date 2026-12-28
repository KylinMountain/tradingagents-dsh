import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { cloudClient, cloudSource } from '../../src/host/cloud.mjs'
import { quotableSymbol, quoteReader, quoteView } from '../../src/host/quote.mjs'
import { mountResearchRoute } from '../../src/host/research-host.mjs'

const fields=['ts_code','trade_date','open','high','low','close','vol','amount','pre_close','pct_chg']
const symbol='600519.SH'
const now=Date.parse('2026-12-28T10:31:20+08:00')
// n sessions that end on 25 December, the newest first as the service sends them, each up 1%.
function bars(n,change=(row)=>row){
  const out=[]
  let close=100
  for(let i=0;i<n;i++){
    const day=new Date(Date.UTC(2026,11,25)-(n-1-i)*86_400_000).toISOString().slice(0,10).replaceAll('-','')
    const previous=close
    close=Number((previous*1.01).toFixed(4))
    out.push(change([symbol,day,previous,close+1,previous-1,close,1000+i,5,previous,1],i))
  }
  return out.reverse()
}
const latest={trade_time:'2026-12-28T10:31:05+08:00',price:330,pct_chg:1.5,open:326,high:331,low:325,volume:812300,amount_yi:12.28}
const reply=(items,more={})=>({ts_code:symbol,name:'贵州茅台',fields,items,latest:null,...more})
const reset='2026-12-29T00:00:00+08:00'

test('a quote is the closed bars, the oldest first, with changes compounded from each session',()=>{
  const view=quoteView(reply(bars(120),{latest}),symbol,now)
  assert.equal(view.bars.length,120)
  assert.deepEqual([view.name,view.date,view.pct,view.source,view.adjustment],['贵州茅台','2026-12-25',1,cloudSource,'unadjusted'])
  assert.deepEqual([view.bars[0].date<view.bars[1].date,view.bars.at(-1).volume],[true,111900])
  assert.deepEqual(view.moves,[{sessions:5,pct:5.1},{sessions:20,pct:22.02},{sessions:60,pct:81.67}])
  assert.deepEqual([view.high.date,view.low],['2026-12-25',{price:99,date:view.bars[0].date}])
  assert.deepEqual(view.exRights,[])
  assert.deepEqual(view.latest,{at:latest.trade_time,price:330,pct:1.5,open:326,high:331,low:325,volume:812300,amount:12.28})
  // Fewer sessions have fewer spans; more than the window is cut to its newest.
  assert.deepEqual(quoteView(reply(bars(12)),symbol,now).moves.map(m=>m.sessions),[5])
  assert.equal(quoteView(reply(bars(130)),symbol,now).bars.length,120)
})

test('an ex-rights day is named and is no fall; a span with an unknown change is left out',()=>{
  // Half the price overnight, with the previous close restated to match: the session itself rose 1%.
  const split=bars(10,(row,i)=>i<5?row:row.map((v,k)=>[2,3,4,5,8].includes(k)?v/2:v))
  const view=quoteView(reply(split),symbol,now)
  assert.deepEqual(view.exRights,[view.bars[5].date])
  assert.deepEqual(view.moves,[{sessions:5,pct:5.1}])
  const gap=bars(20);gap[9][9]=null
  assert.deepEqual(quoteView(reply(gap),symbol,now).moves.map(m=>m.sessions),[5])
})

test('a price that is not today\'s, not whole or already closed is not shown; nor is a row of another stock',()=>{
  for(const bad of [{...latest,trade_time:'2026-12-25T10:31:05+08:00'},{...latest,trade_time:'10:31'},{...latest,price:null},{...latest,high:320},{...latest,volume:0},'x',null])
    assert.equal(quoteView(reply(bars(5),{latest:bad}),symbol,now).latest,undefined)
  const today=bars(5);today.unshift([symbol,'20261228',326,331,325,330,1,1,325,1.5])
  assert.equal(quoteView(reply(today,{latest}),symbol,now).latest,undefined,'the day has its own bar')
  const mixed=bars(5);mixed[0][0]='000001.SZ';mixed[1][3]=1
  assert.equal(quoteView(reply(mixed),symbol,now).bars.length,3)
  assert.equal(quoteView(reply([]),symbol,now),null)
  assert.throws(()=>quoteView({ts_code:symbol},symbol,now))
  assert.deepEqual([symbol,'830799.BJ','600519','600519.SH,000001.SZ',null].map(quotableSymbol),[true,false,false,false,false])
})

async function service(t,answer) {
  const seen=[]
  const server=createServer((req,res)=>{
    const url=new URL(req.url,'http://x');seen.push({path:url.pathname,params:Object.fromEntries(url.searchParams),auth:req.headers.authorization,device:req.headers['x-ta-device']})
    const [status,body,headers={}]=answer(url)
    res.writeHead(status,{'content-type':'application/json',...headers});res.end(typeof body==='string'?body:JSON.stringify(body))
  })
  await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>new Promise(r=>server.close(r)))
  const dir=await mkdtemp(join(tmpdir(),'ta-quote-'));t.after(()=>rm(dir,{recursive:true,force:true}))
  return {seen,dir,url:'http://127.0.0.1:'+server.address().port}
}
const left=(remaining,limit=10)=>({'X-TA-Quote-Views-Limit':String(limit),'X-TA-Quote-Views-Remaining':String(remaining),'X-TA-Quote-Views-Reset':reset})

test('the service is asked for one stock and no dates; each refusal has its own code and none marks the service down',async t=>{
  let answer=[200,{code:0,data:reply(bars(3))},left(9)]
  const f=await service(t,()=>answer)
  await writeFile(join(f.dir,'cloud-key.json'),JSON.stringify({key:'ta_live_0123456789abcdef'}))
  const cloud=cloudClient({url:f.url,directory:f.dir})
  const got=await cloud.quote(symbol)
  assert.deepEqual([got.data.items.length,got.allowance],[3,{limit:10,remaining:9,resetAt:reset}])
  assert.deepEqual({...f.seen[0],device:undefined},{path:'/v1/quote',params:{ts_code:symbol},auth:'Bearer ta_live_0123456789abcdef',device:undefined})
  assert.match(f.seen[0].device,/^[0-9a-f-]{36}$/)
  answer=[404,{code:'NO_DATA'},left(9)]
  assert.deepEqual(await cloud.quote(symbol),{allowance:{limit:10,remaining:9,resetAt:reset}})
  answer=[429,{code:'QUOTE_VIEWS_USED_UP',reset_at:reset,limit:10,scope:'device',sign_in_raises:true},left(0)]
  await assert.rejects(cloud.quote(symbol),{code:'CLOUD_QUOTES_USED_UP',resetAt:reset,signIn:true})
  answer=[429,{code:'QUOTE_VIEWS_USED_UP',reset_at:reset,scope:'account',sign_in_raises:false}]
  await assert.rejects(cloud.quote(symbol),{code:'CLOUD_QUOTES_USED_UP',signIn:false})
  // A service with months says which of the two ended; the month's figures come beside the nearer one's.
  answer=[429,{code:'QUOTE_VIEWS_USED_UP',reset_at:'2027-01-01T00:00:00+08:00',period:'month',scope:'network',sign_in_raises:true,sign_in:{day:10,month:60},plan_raises:true,purchasable:false}]
  await assert.rejects(cloud.quote(symbol),{period:'month',scope:'network',resetAt:'2027-01-01T00:00:00+08:00',signInLimits:{day:10,month:60},planRaises:true,purchasable:false})
  answer=[403,{code:'BLOCKED',scope:'device',until:'2027-01-04T10:00:00+08:00',sign_in_raises:false}]
  await assert.rejects(cloud.quote(symbol),{code:'CLOUD_BLOCKED',scope:'device',resetAt:'2027-01-04T10:00:00+08:00'})
  answer=[429,{code:'RATE_LIMITED',scope:'network',sign_in_raises:true,reset_at:reset}]
  await assert.rejects(cloud.quote(symbol),{code:'CLOUD_QUOTES_USED_UP',period:'day',scope:'network',signIn:true})
  answer=[200,{code:0,data:reply(bars(3))},{...left(2,3),'X-TA-Quote-Views-Month-Limit':'10','X-TA-Quote-Views-Month-Remaining':'9','X-TA-Quote-Views-Month-Reset':'2027-01-01T00:00:00+08:00'}]
  assert.deepEqual((await cloud.quote(symbol)).allowance,{limit:3,remaining:2,resetAt:reset,month:{limit:10,remaining:9,resetAt:'2027-01-01T00:00:00+08:00'}})
  for(const [status,body,code] of [[404,'404 page not found','CLOUD_NOT_OFFERED'],[404,{code:'NOT_ENABLED'},'CLOUD_NOT_OFFERED'],[429,{code:'RATE_LIMITED'},'CLOUD_RATE_LIMITED'],
    [401,{code:'AUTH_FAILED'},'CLOUD_AUTH_FAILED'],[403,{code:'DEVICE_LIMIT'},'CLOUD_DEVICE_LIMIT'],[503,{code:'UNAVAILABLE'},'CLOUD_UNAVAILABLE'],[200,'<html>','CLOUD_UNAVAILABLE']]){
    answer=[status,body]
    await assert.rejects(cloud.quote(symbol),{code},code)
  }
  assert.deepEqual(cloud.status(),{state:'unused'})
  // A spent research quota rests the studies' calls and leaves these alone.
  answer=[429,{code:'QUOTA_EXHAUSTED',reset_at:reset}]
  await assert.rejects(cloud.get('/v1/daily',{}),{code:'CLOUD_QUOTA_EXHAUSTED'})
  answer=[200,{code:0,data:reply(bars(3))}]
  assert.equal((await cloud.quote(symbol)).data.items.length,3)
})

test('signing in asks for a key that works without a plan',async t=>{
  let sent
  const f=await service(t,()=>[200,{code:0,data:{plan:'free',plan_name:'免费',limit:5,remaining:5,expires_at:null,email:'m****@example.com',key:'ta_live_0123456789abcdef'}}])
  const cloud=cloudClient({url:f.url,directory:f.dir,fetch:(url,options)=>{if(options.body)sent=JSON.parse(options.body);return fetch(url,options)}})
  const account=await cloud.login('me@example.com','123456')
  assert.deepEqual(sent,{email:'me@example.com',code:'123456',without_plan:true})
  assert.deepEqual([account.plan,account.expiresAt,cloud.ownKey,cloud.email],['free',undefined,true,'m****@example.com'])
})

test('a panel opened again asks nothing for a while, and an outage leaves the day\'s last reading',async()=>{
  let time=now, calls=0, fails, remaining=9
  const cloud={configured:()=>true,async quote(){
    calls++
    if(fails)throw Object.assign(Error(fails),{code:fails})
    return {data:reply(bars(3),{latest}),allowance:{limit:10,remaining,resetAt:reset}}
  }}
  const read=quoteReader({cloud,clock:()=>time})
  const [a,b]=await Promise.all([read(symbol),read(symbol)])
  assert.deepEqual([calls,a.allowance.remaining,b.bars.length],[1,9,3],'two panels at once share one request')
  await read(symbol);assert.equal(calls,1)
  time+=61_000;await read(symbol);assert.equal(calls,2,'a minute later while stocks trade')
  // What is left is the newest word on it, whichever stock brought it.
  remaining=8;await read('000001.SZ').catch(()=>{});assert.equal((await read(symbol)).allowance.remaining,8)
  time+=61_000;fails='CLOUD_UNAVAILABLE'
  assert.equal((await read(symbol)).latest.price,330)
  fails='CLOUD_AUTH_FAILED';await assert.rejects(read(symbol),{code:'CLOUD_AUTH_FAILED'})
  // In the evening ten minutes pass before it is asked again, and the next day the reading is no longer the day's.
  fails=undefined;time=Date.parse('2026-12-28T20:00:00+08:00');await read(symbol);const evening=calls
  time+=9*60_000;await read(symbol);assert.equal(calls,evening)
  fails='CLOUD_UNAVAILABLE';time=Date.parse('2026-12-29T00:01:00+08:00');await assert.rejects(read(symbol),{code:'CLOUD_UNAVAILABLE'})
})

test('a service without quotes is not asked by every click',async()=>{
  let time=now, calls=0
  const cloud={configured:()=>true,async quote(){calls++;throw Object.assign(Error(),{code:'CLOUD_NOT_OFFERED'})}}
  const read=quoteReader({cloud,clock:()=>time})
  for(let i=0;i<3;i++)await assert.rejects(read(symbol),{code:'CLOUD_NOT_OFFERED'})
  assert.equal(calls,1)
  time+=11*60_000;await assert.rejects(read(symbol),{code:'CLOUD_NOT_OFFERED'});assert.equal(calls,2)
  await assert.rejects(quoteReader({cloud:{configured:()=>false}})(symbol),{code:'CLOUD_NOT_OFFERED'})
  await assert.rejects(quoteReader()(symbol),{code:'CLOUD_NOT_OFFERED'})
})

test('the data route serves a quote to the owner, and tells an ordinary refusal as an answer',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'ta-quote-route-'));t.after(()=>rm(dir,{recursive:true,force:true}))
  let route, refusal
  const ctx={webServer:{register(r){if(r.path.endsWith('/data'))route=r}}}
  const cloud={configured:()=>true,status:()=>({state:'ok'}),async quote(){
    if(refusal)throw Object.assign(Error(),refusal)
    return {data:reply(bars(3)),allowance:{limit:10,remaining:9,resetAt:'2099-01-01T00:00:00+08:00'}}
  }}
  mountResearchRoute(ctx,{receiptDirectory:dir},undefined,undefined,undefined,cloud)
  async function get(query,principal={kind:'owner'}){
    const res={writeHead(status){this.status=status},end(str){this.body=JSON.parse(str)}}
    await route.handler({method:'GET',url:'/api/tradingagents/data'+query,headers:{}},res,{principal})
    return [res.status,res.body]
  }
  const [status,body]=await get('?quote='+symbol)
  assert.deepEqual([status,body.ok,body.quote.symbol,body.quote.bars.length,body.quote.allowance.remaining],[200,true,symbol,3,9])
  assert.deepEqual(await get('?quote=600519'),[422,{ok:false,code:'INVALID_INPUT'}])
  assert.equal((await get('?quote='+symbol,{kind:'guest'}))[0],403)
  refusal={code:'CLOUD_QUOTES_USED_UP',resetAt:reset,signIn:true}
  assert.deepEqual(await get('?quote=000001.SZ'),[200,{ok:false,code:'CLOUD_QUOTES_USED_UP',resetAt:reset,signIn:true}])
  refusal={code:'CLOUD_UNAVAILABLE'}
  assert.deepEqual(await get('?quote=000001.SZ'),[503,{ok:false,code:'CLOUD_UNAVAILABLE'}])
  refusal={code:'CLOUD_NOT_OFFERED'}
  assert.deepEqual(await get('?quote=000001.SZ'),[200,{ok:false,code:'CLOUD_NOT_OFFERED'}])
})
