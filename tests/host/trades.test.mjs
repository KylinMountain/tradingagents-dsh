import assert from 'node:assert/strict'
import { mkdtemp, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { cloudClient } from '../../src/host/cloud.mjs'
import { mountResearchRoute } from '../../src/host/research-host.mjs'
import { reviewBody, reviewClient, reviewPath } from '../../src/host/trade-review.mjs'
import { tradeStore } from '../../src/host/trade-store.mjs'
import { createTrades } from '../../src/host/trades.mjs'

const stocks=[['300750.SZ','宁德时代'],['601318.SH','中国平安'],['000001.SZ','平安银行'],['600519.SH','贵州茅台']]
// As the Host's own resolver answers: the stocks a text names by name or by code.
const resolve=async query=>[...stocks.filter(([symbol,name])=>query.includes(name)||query.includes(symbol.slice(0,6))).map(([symbol,name])=>({symbol,name})),
  ...(query==='平安'?[{symbol:'601318.SH',name:'中国平安'},{symbol:'000001.SZ',name:'平安银行'}]:[]),...(query==='农产品'?[{symbol:'000061.SZ',name:'农 产 品',loose:true}]:[])]
async function fixture(t,extra={}){
  const dir=await mkdtemp(join(tmpdir(),'ta-trades-'))
  const sent=[]
  const trades=createTrades({directory:dir,resolve,clock:()=>Date.parse('2026-12-31T04:00:00Z'),
    review:reviewClient(async(body,signal)=>{sent.push(body);assert.ok(signal instanceof AbortSignal);throw Object.assign(Error('Not offered'),{code:'CLOUD_NOT_OFFERED'})}),...extra})
  t.after(async()=>{trades.close();await rm(dir,{recursive:true,force:true})})
  const add=(trade,rest={})=>trades.change({action:'trade_add',trade,...rest})
  return {dir,trades,sent,add}
}
const bought={date:'20261203',stock:'宁德时代',side:'buy',price:380,shares:200}

test('a trade is added, changed and taken out, and the record says what is held and what is closed',async t=>{
  const f=await fixture(t)
  assert.deepEqual(await f.trades.view(),{ok:true,trades:{rows:[],held:[],closed:[],figures:{rows:0,held:0,cost:0,closed:0,gained:0,gain:0},max:5000}})
  // Reading makes no file; the first trade does, for its owner alone.
  await assert.rejects(stat(join(f.dir,'trades.sqlite')))
  const first=await f.add({...bought,fees:5,note:' 三季报预增 '})
  assert.equal(first.added,1)
  assert.deepEqual(first.trades.rows,[{id:1,date:'20261203',code:'300750.SZ',name:'宁德时代',side:'buy',price:380,shares:200,fees:5,note:'三季报预增',source:'typed'}])
  assert.deepEqual(first.trades.held,[{code:'300750.SZ',name:'宁德时代',shares:200,cost:76005,each:380.025,since:'20261203'}])
  if(process.platform!=='win32')assert.equal((await stat(join(f.dir,'trades.sqlite'))).mode&0o077,0)
  // By its code, with or without the exchange, the same stock; an empty note and no fees are none.
  const sold=await f.add({date:'20261210',stock:'300750',side:'sell',price:400,shares:200,fees:0,note:'  '})
  assert.deepEqual(sold.trades.rows[1],{id:2,date:'20261210',code:'300750.SZ',name:'宁德时代',side:'sell',price:400,shares:200,source:'typed'})
  assert.deepEqual(sold.trades.closed.map(c=>[c.bought,c.sold,c.shares,c.days,c.gain]),[['20261203','20261210',200,7,3995]])
  assert.deepEqual(sold.trades.figures,{rows:2,held:0,cost:0,closed:1,gained:1,gain:3995})
  // Changed: where it came from stays, and so does its place.
  const changed=await f.trades.change({action:'trade_edit',id:2,trade:{date:'20261211',stock:'300750.SZ',side:'sell',price:390,shares:100,note:'减半'}})
  assert.deepEqual(changed.trades.rows[1],{id:2,date:'20261211',code:'300750.SZ',name:'宁德时代',side:'sell',price:390,shares:100,note:'减半',source:'typed'})
  assert.deepEqual(changed.trades.held.map(h=>h.shares),[100])
  const gone=await f.trades.change({action:'trade_delete',id:1})
  assert.deepEqual(gone.trades.rows.map(r=>r.id),[2])
  assert.deepEqual(gone.trades.rows[0].problems,[{kind:'SHORT',shares:100,before:'20261211'}])
  // An id is not given twice: what another window still shows is never a different row.
  assert.equal((await f.add(bought)).added,3)
  for(const input of [{action:'trade_delete',id:1},{action:'trade_edit',id:1,trade:bought}])assert.deepEqual(await f.trades.change(input),{ok:false,code:'TRADE_NOT_FOUND'})
})

test('a name or a code means one stock, or the trade is refused with the stocks it may mean',async t=>{
  const f=await fixture(t)
  assert.deepEqual(await f.add({...bought,stock:'平安'}),{ok:false,code:'TRADE_AMBIGUOUS',matches:[{symbol:'601318.SH',name:'中国平安'},{symbol:'000001.SZ',name:'平安银行'}]})
  assert.deepEqual(await f.add({...bought,stock:'不存在的公司'}),{ok:false,code:'TRADE_UNKNOWN_STOCK'})
  for(const stock of ['',' ',undefined,7,'x'.repeat(81)])assert.deepEqual(await f.add({...bought,stock}),{ok:false,code:'TRADE_UNKNOWN_STOCK'})
  // A name that may be an everyday word is the stock when nothing else fits.
  assert.equal((await f.add({...bought,stock:'农产品'})).trades.rows[0].code,'000061.SZ')
  assert.equal((await f.add({...bought,stock:'中国平安'})).trades.rows[1].name,'中国平安')
  // A code nothing here knows by name is kept under itself, and keeps the name it has when it is changed by its code.
  const bare=await f.add({...bought,stock:'600036.SH'})
  assert.deepEqual([bare.trades.rows[2].code,bare.trades.rows[2].name],['600036.SH','600036.SH'])
  const named=await f.trades.change({action:'trade_edit',id:2,trade:{...bought,stock:'601318.SH',shares:300}})
  assert.deepEqual([named.trades.rows[1].name,named.trades.rows[1].shares],['中国平安',300])
  assert.equal((await f.trades.view()).trades.rows.length,3)
  // A resolver that fails names nothing.
  const down=await fixture(t,{resolve:async()=>{throw Error('down')}})
  assert.deepEqual(await down.add(bought),{ok:false,code:'TRADE_UNKNOWN_STOCK'})
})

test('what is wrong with a trade is said before it is kept, and nothing of it is kept',async t=>{
  const f=await fixture(t)
  for(const [change,problems] of [[{price:0},['PRICE']],[{shares:150},['LOT']],[{shares:-100},['SHARES']],[{date:'20270104'},['FUTURE']],[{date:'20261205'},['WEEKEND']],[{date:'12月3日'},['DATE']],
    [{side:'hold'},['SIDE']],[{fees:-3},['FEES']],[{note:'x'.repeat(301)},['NOTE']],[{price:-1,shares:0},['PRICE','SHARES']]])
    assert.deepEqual(await f.add({...bought,...change}),{ok:false,code:'TRADE_INVALID',problems},JSON.stringify(change))
  for(const input of [{action:'trade_add'},{action:'trade_add',trade:{...bought,account:'A123'}},{action:'trade_add',trade:bought,again:false},{action:'trade_add',trade:bought,source:'said'},
    {action:'trade_edit',id:'1',trade:bought},{action:'trade_delete'},{action:'trade_delete',id:1,trade:bought},{action:'trade_review',trades:[]},{action:'trade_clear'}])
    assert.deepEqual(await f.trades.change(input),{ok:false,code:'INVALID_INPUT'},JSON.stringify(input))
  assert.equal((await f.trades.view()).trades.rows.length,0)
  await assert.rejects(stat(join(f.dir,'trades.sqlite')))
  assert.deepEqual(await createTrades({}).view(),{ok:false,code:'DATA_NOT_CONFIGURED'})
  assert.deepEqual(await createTrades({directory:'relative'}).change({action:'trade_add',trade:bought}),{ok:false,code:'DATA_NOT_CONFIGURED'})
})

test('the same row entered twice is refused until it is said to be a second trade, and then both are flagged',async t=>{
  const f=await fixture(t)
  await f.add({...bought,note:'第一笔'})
  // The note and the fees are not what makes a trade the same.
  assert.deepEqual(await f.add({...bought,fees:5}),{ok:false,code:'TRADE_DUPLICATE',same:[1]})
  assert.equal((await f.trades.view()).trades.rows.length,1)
  const twice=await f.add(bought,{again:true})
  assert.deepEqual(twice.trades.rows.map(r=>r.problems),[[{kind:'DUPLICATE',same:[2]}],[{kind:'DUPLICATE',same:[1]}]])
  assert.deepEqual(twice.trades.held.map(h=>h.shares),[400])
  // One of them taken out, the other is as any row.
  assert.deepEqual((await f.trades.change({action:'trade_delete',id:1})).trades.rows.map(r=>r.problems),[undefined])
})

test('what a trade would be is weighed without keeping it, with what the record would say of it',async t=>{
  const f=await fixture(t)
  assert.deepEqual(await f.trades.weigh({...bought,note:'看好'}),{ok:true,row:{date:'20261203',code:'300750.SZ',name:'宁德时代',side:'buy',price:380,shares:200,note:'看好',source:'said'}})
  assert.equal((await f.trades.view()).trades.rows.length,0)
  await f.add(bought)
  assert.deepEqual((await f.trades.weigh(bought)).same,[1])
  assert.deepEqual((await f.trades.weigh({date:'20261210',stock:'宁德时代',side:'sell',price:400,shares:500})).short,[{kind:'SHORT',shares:300,after:'20261203',before:'20261210',name:'宁德时代'}])
  // A purchase put in before a sale already there leaves nothing short.
  await f.add({date:'20261210',stock:'宁德时代',side:'sell',price:400,shares:500})
  assert.equal((await f.trades.weigh({...bought,date:'20261204',shares:300})).short,undefined)
  assert.deepEqual(await f.trades.weigh({...bought,shares:50}),{ok:false,code:'TRADE_INVALID',problems:['LOT']})
  assert.deepEqual(await f.trades.weigh({...bought,stock:'平安'}),{ok:false,code:'TRADE_AMBIGUOUS',matches:[{symbol:'601318.SH',name:'中国平安'},{symbol:'000001.SZ',name:'平安银行'}]})
  assert.equal((await f.trades.view()).trades.rows.length,2)
})

test('two plugins at one record: each sees what the other kept, and a row said twice at once is kept once',async t=>{
  const f=await fixture(t)
  const other=createTrades({directory:f.dir,resolve,clock:()=>Date.parse('2026-12-31T04:00:00Z')})
  t.after(()=>other.close())
  const both=await Promise.all([f.add(bought),other.change({action:'trade_add',trade:bought})])
  assert.deepEqual(both.map(one=>one.ok).sort(),[false,true])
  assert.equal(both.find(one=>!one.ok).code,'TRADE_DUPLICATE')
  await other.change({action:'trade_add',trade:{...bought,date:'20261204'}})
  assert.deepEqual((await f.trades.view()).trades.rows.map(r=>r.date),['20261203','20261204'])
  // A file others may read, or one that is a link, is not opened.
  const store=tradeStore(f.dir)
  assert.equal(store.all().length,2)
  store.close()
  assert.throws(()=>store.all(),/closed/)
})

test('the review is asked for only when asked, with the day, code, side, price and shares of each trade and nothing else',async t=>{
  const f=await fixture(t)
  assert.deepEqual(await f.trades.change({action:'trade_review'}),{ok:false,code:'REVIEW_NO_TRADES'})
  await f.add({...bought,fees:5,note:'只有我自己知道的理由'})
  await f.add({date:'20261210',stock:'宁德时代',side:'sell',price:400,shares:500},{})
  await f.trades.view()
  assert.deepEqual(f.sent,[])
  // The route is not there yet: that is an answer, not a failure.
  assert.deepEqual(await f.trades.change({action:'trade_review'}),{ok:true,open:false})
  assert.deepEqual(f.sent,[{trades:[{date:'20261203',code:'300750.SZ',side:'buy',price:380,shares:200},{date:'20261210',code:'300750.SZ',side:'sell',price:400,shares:500}]}])
  assert.doesNotMatch(JSON.stringify(f.sent),/宁德|理由|fees|note|name|source|"id"/)
})

test('the review client: every refusal is not open yet, an unreachable service is said, an answer is handed on as it came',async()=>{
  const rows=[{id:9,date:'20261203',code:'300750.SZ',name:'宁德时代',side:'buy',price:380,shares:200,fees:5,note:'x',source:'said',addedAt:'2026-12-03T00:00:00Z'}]
  assert.equal(reviewPath,'/v1/review')
  assert.deepEqual(reviewBody(rows),{trades:[{date:'20261203',code:'300750.SZ',side:'buy',price:380,shares:200}]})
  const asked=[]
  for(const code of ['CLOUD_NOT_OFFERED','CLOUD_NOT_CONFIGURED','CLOUD_AUTH_FAILED','CLOUD_PLAN_REQUIRED','CLOUD_QUOTA_EXHAUSTED','CLOUD_BLOCKED',undefined])
    assert.deepEqual(await reviewClient(async body=>{asked.push(body);throw Object.assign(Error('x'),{code})})(rows),{ok:true,open:false},String(code))
  assert.deepEqual(asked[0],reviewBody(rows))
  assert.deepEqual(await reviewClient(async()=>{throw Object.assign(Error('x'),{code:'CLOUD_UNAVAILABLE'})})(rows),{ok:false,code:'REVIEW_UNAVAILABLE'})
  assert.deepEqual(await reviewClient(async()=>undefined)(rows),{ok:true,open:false})
  assert.deepEqual(await reviewClient(async()=>({closed:[]}))(rows),{ok:true,open:true,review:{closed:[]}})
  // With nothing to send, nothing is asked.
  assert.deepEqual(await reviewClient(async()=>{throw Error('asked')})([]),{ok:false,code:'REVIEW_NO_TRADES'})
})

test('the service is asked at its review route with that body alone, and a route that is not there is not open, whatever it answers',async()=>{
  const calls=[]
  let reply
  const json=(status,body)=>({ok:status>=200&&status<300,status,headers:new Headers(),json:async()=>body})
  const client=cloudClient({url:'https://cloud.example',statsAllowed:false,fetch:async(url,options)=>{calls.push([url,options.method,options.headers,JSON.parse(options.body)]);if(!reply)throw Error('offline');return reply}})
  const review=reviewClient((body,signal)=>client.review(body,signal))
  const rows=[{id:1,date:'20261203',code:'300750.SZ',name:'宁德时代',side:'buy',price:380,shares:200,note:'x',source:'typed'}]
  for(const [status,answer] of [[404,{detail:'Not Found'}],[404,{code:'NOT_ENABLED'}],[405,null],[400,{code:'BAD_REQUEST'}],[403,{code:'PLAN_REQUIRED'}],[401,{code:'UNAUTHORIZED'}],[429,{code:'QUOTA_EXHAUSTED'}]]){
    reply=json(status,answer)
    assert.deepEqual(await review(rows),{ok:true,open:false},status+JSON.stringify(answer))
  }
  const [url,method,headers,body]=calls[0]
  assert.deepEqual([url,method,body,Object.keys(headers).sort()],['https://cloud.example/v1/review','POST',{trades:[{date:'20261203',code:'300750.SZ',side:'buy',price:380,shares:200}]},['Accept','Content-Type','X-TA-Device','X-TA-Stats']])
  // None of it says anything of the data service, and a refusal here is not rested after.
  assert.equal(client.status().state,'unused')
  assert.equal(calls.length,7)
  // Only a service that cannot be reached, or fails, is told apart.
  for(const down of [undefined,json(503,null)]){
    reply=down
    assert.deepEqual(await review(rows),{ok:false,code:'REVIEW_UNAVAILABLE'})
  }
  reply=json(200,{code:0,data:{closed:[{code:'300750.SZ'}]}})
  assert.deepEqual(await review(rows),{ok:true,open:true,review:{closed:[{code:'300750.SZ'}]}})
})

test('the data route keeps the trades for every installation, and asks the service only for the review',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'trade-route-'))
  let route
  const ctx={webServer:{register(r){if(r.path.endsWith('/data'))route=r}}}
  const asked=[]
  const cloud={configured:()=>true,status:()=>({state:'ok'}),async review(body){asked.push(body);throw Object.assign(Error('Not offered'),{code:'CLOUD_NOT_OFFERED'})}}
  const stop=mountResearchRoute(ctx,{receiptDirectory:dir},undefined,undefined,undefined,cloud)
  t.after(async()=>{stop();await rm(dir,{recursive:true,force:true})})
  async function call(method,query,input,principal={kind:'owner'}){
    const res={writeHead(status){this.status=status},end(str){this.body=JSON.parse(str)}}
    const req={method,url:'/api/tradingagents/data'+query,headers:input?{'content-type':'application/json'}:{},async *[Symbol.asyncIterator](){if(input)yield Buffer.from(JSON.stringify(input))}}
    await route.handler(req,res,{principal})
    return [res.status,res.body]
  }
  assert.deepEqual(await call('GET','?trades=1'),[200,{ok:true,trades:{rows:[],held:[],closed:[],figures:{rows:0,held:0,cost:0,closed:0,gained:0,gain:0},max:5000}}])
  assert.deepEqual(await call('GET','?trades=1',undefined,{kind:'guest'}),[403,{ok:false,code:'OWNER_REQUIRED'}])
  const [status,added]=await call('POST','',{action:'trade_add',trade:{date:'20261203',stock:'300750',side:'buy',price:380,shares:200,note:'看好'}})
  assert.deepEqual([status,added.added,added.trades.rows[0].code,added.trades.rows[0].source],[200,1,'300750.SZ','typed'])
  assert.deepEqual(await call('POST','',{action:'trade_add',trade:{date:'20261203',stock:'300750',side:'buy',price:380,shares:200}}),[422,{ok:false,code:'TRADE_DUPLICATE',same:[1]}])
  assert.deepEqual(await call('POST','',{action:'trade_add',trade:{date:'20261203',stock:'300750',side:'buy',price:380,shares:50}}),[422,{ok:false,code:'TRADE_INVALID',problems:['LOT']}])
  assert.equal((await call('GET','?trades=1'))[1].trades.rows.length,1)
  assert.deepEqual(asked,[])
  // Not open is an answer of its own, no error of this Host.
  assert.deepEqual(await call('POST','',{action:'trade_review'}),[200,{ok:true,open:false}])
  assert.deepEqual(asked,[{trades:[{date:'20261203',code:'300750.SZ',side:'buy',price:380,shares:200}]}])
  assert.deepEqual((await call('POST','',{action:'trade_delete',id:1}))[1].trades.rows,[])
})
