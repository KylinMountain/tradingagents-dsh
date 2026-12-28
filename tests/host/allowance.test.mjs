import assert from 'node:assert/strict'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { blockedText, refusalDetail, refusalSentence, usedUp, wayOn } from '../../src/host/allowance.mjs'
import { barCache } from '../../src/host/bar-cache.mjs'
import { autoEvidence } from '../../src/host/auto-evidence.mjs'
import { cloudClient, cloudEvidence } from '../../src/host/cloud.mjs'
import { conversationReads } from '../../src/host/conversation-reads.mjs'
import { conversationDesk, createDataStore, createResearchService } from '../../src/host/research-host.mjs'
import { createWatchlist } from '../../src/host/watchlist.mjs'

const now=Date.parse('2026-12-28T10:00:00+08:00')
const body=(over={})=>({code:'QUOTA_EXHAUSTED',reset_at:'2026-12-29T00:00:00+08:00',period:'day',scope:'device',limit:2,sign_in_raises:true,sign_in:{day:3,month:20},plan_raises:true,purchasable:false,...over})
const month={period:'month',reset_at:'2027-01-01T00:00:00+08:00'}, signedIn={scope:'account',sign_in_raises:false,sign_in:undefined}
const say=over=>{const d=usedUp(refusalDetail(body(over)),{now});return [d.what,d.back,d.way]}

test('a used-up allowance is told by the day or the month, with the one way on that helps',()=>{
  assert.deepEqual(say(),['今天的研究额度用完了','明天恢复','登录后每月研究 20 只、每天最多 3 只，不收费'])
  assert.deepEqual(say(month),['这个月的研究额度用完了','1 月 1 日恢复','登录后每月研究 20 只、每天最多 3 只，不收费'])
  assert.deepEqual(say({scope:'network'})[0],'这个网络今天的研究额度用完了')
  assert.deepEqual(say({scope:'network',sign_in:undefined})[2],'登录后可以继续，不收费')
  // Signed in without a plan: the day comes back tomorrow; the month needs a plan, bought or asked for.
  assert.deepEqual(say(signedIn),['今天的研究额度用完了','明天恢复',undefined])
  assert.deepEqual(say({...signedIn,...month})[2],'想继续用，可以加 QQ 群 895962111 找群主开通套餐')
  assert.deepEqual(say({...signedIn,...month,purchasable:true})[2],'开通套餐可以马上继续')
  // On the largest plan there is nothing to offer.
  assert.deepEqual(say({...signedIn,...month,plan_raises:false}),['这个月的研究额度用完了','1 月 1 日恢复',undefined])
  assert.equal(wayOn(refusalDetail({})),undefined)
  // Beijing's day, wherever the computer is: the 1st begins at 16:00 UTC.
  assert.equal(usedUp({period:'month',resetAt:'2026-12-31T16:00:00Z'},{now}).back,'1 月 1 日恢复')
})

test('the conversation says it with what did not happen; an older service leaves the older sentence',()=>{
  const status=(over={},code='CLOUD_QUOTA_EXHAUSTED')=>({state:'error',code,...refusalDetail(body(over))})
  assert.equal(refusalSentence(status(month),'这次没有开始研究',now),'这个月的研究额度用完了，这次没有开始研究。1 月 1 日恢复。登录后每月研究 20 只、每天最多 3 只，不收费，到右上角“设置 → 数据服务”登录。')
  assert.equal(refusalSentence(status({...signedIn,...month}),'这次没有开始研究',now),'这个月的研究额度用完了，这次没有开始研究。1 月 1 日恢复。想继续用，可以加 QQ 群 895962111 找群主开通套餐，入群二维码在“设置”最下面。')
  assert.equal(refusalSentence({state:'error',code:'CLOUD_QUOTA_EXHAUSTED',resetAt:'2026-12-29T00:00:00+08:00'},'x',now),undefined)
  assert.equal(refusalSentence({state:'error',code:'CLOUD_UNAVAILABLE'},'x',now),undefined)
  assert.equal(refusalSentence({code:'CLOUD_BLOCKED',scope:'device',resetAt:'2027-01-04T10:00:00+08:00',signIn:false},'这次没有开始研究',now),
    '这次没有开始研究。这台电脑的数据服务暂停了，1 月 4 日恢复。有疑问可以加 QQ 群 895962111 找群主。')
  assert.equal(blockedText({scope:'account'}),'这个账户的数据服务暂停了。有疑问可以加 QQ 群 895962111 找群主。')
})

async function service(t,answer) {
  const seen=[]
  const server=createServer((req,res)=>{
    const url=new URL(req.url,'http://x');seen.push(url.pathname)
    const [status,out,headers={}]=answer(url)
    res.writeHead(status,{'content-type':'application/json',...headers});res.end(JSON.stringify(out))
  })
  await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>new Promise(r=>server.close(r)))
  const dir=await mkdtemp(join(tmpdir(),'ta-allowance-'));t.after(()=>rm(dir,{recursive:true,force:true}))
  let time=now
  return {seen,pass:ms=>{time+=ms},cloud:cloudClient({url:'http://127.0.0.1:'+server.address().port,directory:dir,clock:()=>time}),dir}
}

test('the client keeps what a refusal says, and asks again within a minute',async t=>{
  let answer=[429,body(month)]
  const f=await service(t,()=>answer)
  await assert.rejects(f.cloud.get('/v1/daily',{}),{code:'CLOUD_QUOTA_EXHAUSTED'})
  assert.deepEqual({...f.cloud.status(),at:0},{state:'error',code:'CLOUD_QUOTA_EXHAUSTED',at:0,period:'month',scope:'device',resetAt:'2027-01-01T00:00:00+08:00',signIn:true,signInLimits:{day:3,month:20},planRaises:true,purchasable:false})
  // A plan turned on by hand is there at the next question.
  f.pass(61_000);answer=[200,{code:0,data:{fields:['a'],items:[[1]]}}]
  assert.equal((await f.cloud.get('/v1/daily',{})).length,1)
  assert.equal(f.cloud.status().state,'ok')
  answer=[403,{code:'BLOCKED',scope:'account',until:'2027-01-04T10:00:00+08:00',sign_in_raises:false}]
  await assert.rejects(f.cloud.get('/v1/daily',{}),{code:'CLOUD_BLOCKED'})
  assert.deepEqual([f.cloud.status().scope,f.cloud.status().resetAt],['account','2027-01-04T10:00:00+08:00'])
  f.pass(61_000);answer=[429,{code:'RATE_LIMITED',scope:'network',reset_at:'2026-12-29T00:00:00+08:00',sign_in_raises:true}]
  await assert.rejects(f.cloud.get('/v1/boards',{}),{code:'CLOUD_QUOTA_EXHAUSTED'})
  assert.deepEqual([f.cloud.status().scope,f.cloud.status().period],['network','day'])
  // A minute's budget is no day's allowance.
  f.pass(61_000);answer=[429,{code:'RATE_LIMITED',scope:'network'}]
  await assert.rejects(f.cloud.get('/v1/boards',{}),{code:'CLOUD_UNAVAILABLE'})
  answer=[429,{code:'CODE_LIMIT',new_accounts:true}]
  await assert.rejects(f.cloud.login('me@example.com','123456'),{code:'CLOUD_NEW_ACCOUNTS'})
  answer=[400,{code:'BAD_EMAIL',mailbox_taken:true,used:'m*@example.com'}]
  await assert.rejects(f.cloud.login('me+2@example.com','123456'),{code:'CLOUD_MAILBOX_TAKEN'})
  answer=[429,{code:'CODE_LIMIT'}]
  await assert.rejects(f.cloud.login('me@example.com','123456'),{code:'CLOUD_CODE_LIMIT'})
})

test('the account has the day and the month, and signing in is asked about with its numbers',async t=>{
  const pool=(limit,remaining,at)=>({limit,remaining,reset_at:at})
  const f=await service(t,()=>[200,{code:0,data:{plan:'free',plan_name:'免费',...pool(5,0,'2027-01-01T00:00:00+08:00'),period:'month',scope:'device',sign_in_raises:true,sign_in:{day:3,month:20},
    day:pool(2,2,'2026-12-29T00:00:00+08:00'),month:pool(5,0,'2027-01-01T00:00:00+08:00'),plan_raises:true,purchasable:false}}])
  const a=await f.cloud.refreshAccount()
  assert.deepEqual([a.limit,a.remaining,a.day,a.month,a.period,a.signInLimits,a.purchasable],
    [5,0,{limit:2,remaining:2,resetAt:'2026-12-29T00:00:00+08:00'},{limit:5,remaining:0,resetAt:'2027-01-01T00:00:00+08:00'},'month',{day:3,month:20},false])
})

test('stocks the day has no live price left for are counted, not failed; the close kept here is shown instead',async t=>{
  const at='2026-12-28T09:59:55+08:00'
  const f=await service(t,()=>[200,{code:0,data:{fields:['ts_code','name','trade_time','price','pct_chg','amount_yi','open','high','low','volume'],
    items:[['600519.SH','贵州茅台',at,10.1,1,2,10,10.2,9.9,1000]],left_out:2,limit:10,scope:'device',sign_in_raises:true}}])
  const data=createDataStore({},null,{clock:()=>now,cloud:f.cloud})
  const got=await data.spotView('watch','600519.SH,000001.SZ,300750.SZ')
  assert.deepEqual([got.rows.length,got.left],[1,{count:2,signIn:true}])
  assert.equal((await data.spot('watch','600519.SH')).length,1)
  // The conversation is told of them too, by the readers it really has.
  const read=conversationReads(conversationDesk(data,async()=>null)).find(tool=>tool.name==='ta_read_intraday')
  const said=await read.read({scope:'stocks',symbols:['600519.SH','000001.SZ','300750.SZ']},{text:'',turn:'t'})
  assert.deepEqual([said.available,said.quotes.length,said.leftOut],[true,1,{count:2,symbols:['000001.SZ','300750.SZ'],signingInRaises:true}])
  assert.equal(f.cloud.status().state,'unused','an extra says nothing of the service')
  const bars=barCache({directory:f.dir,clock:()=>now,provider:{source:'S',adjustment:'unadjusted',maxDays:100,configured:()=>true,supports:()=>true,
    fetch:async()=>[{date:'2026-12-24',open:1,high:2,low:1,close:1.5,volume:1},{date:'2026-12-25',open:1,high:2,low:1,close:1.8,volume:1}]}})
  assert.equal(await bars.held('000001.SZ'),undefined)
  await bars.read({symbol:'000001.SZ',start:'2026-12-20',end:'2026-12-25'})
  assert.deepEqual(await bars.held('000001.SZ'),{date:'2026-12-25',close:1.8})
})

const table=(fields,...items)=>[200,{code:0,data:{fields,items}}]
const kindsServed=path=>({
  '/v1/daily_basic':table(['ts_code','trade_date','pe_ttm','pb'],['600519.SH','20261225',22.3,7.1]),
  '/v1/moneyflow':table(['ts_code','trade_date','net_mf_amount','buy_lg_amount','sell_lg_amount','buy_elg_amount','sell_elg_amount'],['600519.SH','20261225',10,5,1,5,1]),
  '/v1/fina_indicator':table(['ts_code','ann_date','end_date','eps'],['600519.SH','20261030','20260930',1.2]),
  '/v1/anns':table(['ts_code','ann_date','title'],['600519.SH','20261224','公告一']),
  '/v1/news':table(['datetime','title','content'],['2026-12-24 09:00:00','新闻一','']),
})[path]??[404,{code:'NO_DATA'}]
const ask={symbol:'600519.SH',asOf:'2026-12-28',chart:{source:'S',adjustment:'qfq',bars:[1,2,3].map(i=>({date:'2026-12-2'+(2+i),open:1,high:1,low:1,close:1,volume:1}))}}
const got=out=>Object.fromEntries(out.collection.map(step=>[step.kind,step.status]))

test('what was refused is not kept: after signing in, or a plan turned on by hand, the same stock is asked for again',async t=>{
  let served=false
  const f=await service(t,url=>url.pathname==='/v1/login/verify'?[200,{code:0,data:{plan:'free',key:'ta_live_0123456789abcdef'}}]:served?kindsServed(url.pathname):[429,body()])
  const clock=()=>now, evidence=autoEvidence({directory:f.dir,source:cloudEvidence(f.cloud),clock})
  const refused=await evidence.collect(ask)
  assert.deepEqual([refused.refused,got(refused).valuation,got(refused).fundamentals],['CLOUD_QUOTA_EXHAUSTED','unavailable','unavailable'])
  // Asked again at once the refusal stands and is said again, although the client asks nothing within the minute.
  const before=f.seen.length
  assert.deepEqual([(await evidence.collect(ask)).refused,f.seen.length],['CLOUD_QUOTA_EXHAUSTED',before])
  served=true
  await f.cloud.login('me@example.com','123456')
  const whole=got(await evidence.collect(ask))
  assert.deepEqual([whole.valuation,whole.moneyflow,whole.fundamentals,whole.announcements,whole.news],['ok','ok','ok','ok','ok'])
  // Evidence that came whole is kept: nothing is asked again, spent allowance or not.
  served=false
  const after=f.seen.length, kept=await evidence.collect(ask)
  assert.deepEqual([kept.refused,got(kept).valuation,f.seen.length],[undefined,'ok',after])
  // The plan turned on by hand: no sign-in tells of it, a minute does.
  const other={...ask,symbol:'000858.SZ'}
  assert.equal((await evidence.collect(other)).refused,'CLOUD_QUOTA_EXHAUSTED')
  served=true;f.pass(61_000)
  assert.equal(got(await evidence.collect(other)).fundamentals,'ok')
})

test('a refusal an earlier version kept is not used again',async t=>{
  for(const code of ['CLOUD_QUOTA_EXHAUSTED','CLOUD_BLOCKED','CLOUD_AUTH_FAILED','CLOUD_DEVICE_LIMIT']){
    const f=await service(t,url=>kindsServed(url.pathname))
    const kinds=Object.fromEntries(['valuation','moneyflow','chips','context','fundamentals','announcements','news'].map(kind=>[kind,{ok:false,rows:[],code}]))
    await mkdir(join(f.dir,'evidence',ask.symbol),{recursive:true})
    await writeFile(join(f.dir,'evidence',ask.symbol,ask.asOf+'.json'),JSON.stringify({version:1,symbol:ask.symbol,asOf:ask.asOf,fetchedAt:new Date(now-60_000).toISOString(),kinds}))
    const out=await autoEvidence({directory:f.dir,source:cloudEvidence(f.cloud),clock:()=>now}).collect(ask)
    assert.deepEqual([out.refused,got(out).fundamentals],[undefined,'ok'],code)
  }
})

test('a study and a check stop at a refusal that still stands, though the service was not asked again',async t=>{
  // The status is from before this gathering: the client was resting.
  const standing={state:'error',code:'CLOUD_QUOTA_EXHAUSTED',at:'2026-01-01T00:00:00.000Z',...refusalDetail(body())}
  const partial={symbol:'600519.SH',version:'auto-'+'1'.repeat(32),items:[{id:'market-2026-12-25',summary:'日线'}],coverage:{},collection:[{kind:'news',status:'unavailable',count:0}],refused:'CLOUD_QUOTA_EXHAUSTED'}
  for(const auto of [partial,undefined]){
    const data={packet:async()=>null,autoEvidence:async()=>auto,cloudStatus:()=>standing}
    const pinned=await createResearchService({},{},{data}).pin({requestId:'test-standing-0001',symbol:'600519.SH',asOf:'2026-01-05',question:'怎么看？'})
    assert.deepEqual([pinned.ok,pinned.code,pinned.refusal?.period],[false,'CLOUD_QUOTA_EXHAUSTED','day'])
    const dir=await mkdtemp(join(tmpdir(),'ta-standing-'));t.after(()=>rm(dir,{recursive:true,force:true}))
    const list=createWatchlist({directory:dir,clock:()=>now,history:async()=>[],evidence:async()=>auto,cloudStatus:()=>standing})
    await list.change({action:'watch',symbol:'600519.SH'})
    assert.equal((await list.change({action:'watch_check',symbol:'600519.SH'})).watchlist.items[0].check.code,'CLOUD_QUOTA_EXHAUSTED')
  }
  // Evidence that is whole goes on, whatever was refused elsewhere before.
  const {refused:_,...whole}=partial
  const data={packet:async()=>null,autoEvidence:async()=>whole,cloudStatus:()=>standing}
  assert.equal((await createResearchService({},{},{data}).pin({requestId:'test-standing-0002',symbol:'600519.SH',asOf:'2026-01-05',question:'怎么看？'})).ok,true)
})

test('a stock gathered whole today is not refused because another one just was',async t=>{
  let served=true, time=now
  const f=await service(t,url=>served&&url.pathname!=='/v1/anns'?kindsServed(url.pathname):served?[404,{code:'NOT_ENABLED'}]:[429,body()])
  const evidence=autoEvidence({directory:f.dir,source:cloudEvidence(f.cloud),clock:()=>time})
  const whole=await evidence.collect(ask)
  assert.equal(whole.refused,undefined)
  time+=61*60_000;f.pass(61*60_000);served=false
  assert.equal((await evidence.collect({...ask,symbol:'000858.SZ'})).refused,'CLOUD_QUOTA_EXHAUSTED')
  // Over an hour old it is fetched again, and the client is resting: the service is never asked, and would have served it.
  const asked=f.seen.length, again=await evidence.collect(ask)
  assert.deepEqual([again.refused,again.version,f.seen.length],[undefined,whole.version,asked])
})

test('the conversation says that the allowance ended beside the bars it still has',async()=>{
  const status={state:'error',code:'CLOUD_QUOTA_EXHAUSTED',at:'2026-01-01T00:00:00.000Z',...refusalDetail(body(month))}
  const items=[{id:'market-2026-12-25',summary:'日线'},{id:'gap-2026-12-28',summary:'本次没有估值（来源暂时取不到）'}]
  const read=(refused,cloudStatus)=>conversationReads(conversationDesk({recentChart:async()=>null,autoEvidence:async()=>({items,...(refused?{refused}:{})}),cloudStatus:()=>cloudStatus},async()=>null))
    .find(tool=>tool.name==='ta_read_stock').read({symbol:'600519.SH'},{text:'茅台',turn:'t'})
  const said=await read('CLOUD_QUOTA_EXHAUSTED',status)
  assert.deepEqual([said.available,said.code,said.evidence.map(line=>line.id)],[true,'CLOUD_QUOTA_EXHAUSTED',['market-2026-12-25']])
  assert.match(said.say,/^这个月的研究额度用完了，只读到这台电脑上已有的资料。1 月 1 日恢复。登录后每月研究 20 只/)
  assert.match(said.note,/pass on say as it is/)
  assert.match((await read('CLOUD_AUTH_FAILED',{state:'ok'})).say,/登录已失效/)
  const plain=await read(undefined,status)
  assert.deepEqual([plain.say,plain.evidence.length],[undefined,2],'whole evidence carries no refusal, whatever was refused elsewhere')
})
