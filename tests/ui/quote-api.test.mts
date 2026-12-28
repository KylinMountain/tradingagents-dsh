import assert from 'node:assert/strict'
import test from 'node:test'
import {createQuoteClient,exRightsNote,newestLive,parseQuote,quotable,quotePrice,quoteRefusalText,settleDue,triedAgain} from '../../src/ui/quote-api.ts'
import {parseCloud,withoutPlan} from '../../src/ui/data-api.ts'

const symbol='600519.SH'
const bar=(date:string,close:number)=>({date,open:10,high:12,low:9,close,volume:100})
const quote={symbol,name:'贵州茅台',date:'2026-12-25',pct:1,source:'TradingAgents-AShare Cloud',adjustment:'unadjusted',bars:[bar('2026-12-24',10),bar('2026-12-25',11)],
  moves:[{sessions:5,pct:2.5}],high:{price:12,date:'2026-12-24'},low:{price:9,date:'2026-12-24'},exRights:['2026-12-24'],
  latest:{at:'2026-12-28T10:31:05+08:00',price:11.5,pct:4.55,open:11,high:11.6,low:10.9,volume:900,amount:1.2},
  allowance:{limit:10,remaining:9,resetAt:'2026-12-29T00:00:00+08:00'}}
const spot=(clock:string,price:number,day='2026-12-28')=>({trade_time:day+'T'+clock+'+08:00',ts_code:symbol,name:'贵州茅台',price,pct_chg:3,open:11,high:12,low:10,volume:1,amount_yi:1})

test('a quote is read whole or not at all',()=>{
  const read=parseQuote({ok:true,quote},symbol)!
  assert.equal(read.bars.length,2);assert.equal(read.latest!.price,11.5);assert.equal(read.latest!.trade_time,quote.latest.at)
  assert.deepEqual([read.moves,read.exRights,read.allowance],[quote.moves,quote.exRights,quote.allowance])
  assert.equal(parseQuote({ok:true,quote:null},symbol),null,'nothing of the stock is an answer')
  for(const bad of [null,{ok:true},{ok:false,quote},{ok:true,quote:{...quote,symbol:'000001.SZ'}},{ok:true,quote:{...quote,bars:[]}},{ok:true,quote:{...quote,bars:[{...bar('2026-12-25',1),close:'1'}]}},{ok:true,quote:{...quote,high:null}}])
    assert.equal(parseQuote(bad,symbol),undefined)
  assert.equal(parseQuote({ok:true,quote:{...quote,latest:{...quote.latest,price:null}}},symbol)!.latest,undefined)
  assert.deepEqual([symbol,'830799.BJ','600519'].map(quotable),[true,false,false])
})

test('the price is today\'s while the day has no closed bar, whichever source is later; else the last close',()=>{
  const read=parseQuote({ok:true,quote},symbol)!
  assert.deepEqual([quotePrice(read).price,quotePrice(read,spot('10:32:00',11.7)).price,quotePrice(read,spot('10:30:00',11.2)).price],[11.5,11.7,11.5])
  const closed={...read,latest:undefined}
  assert.deepEqual(quotePrice(closed),{price:11,pct:1})
  assert.deepEqual(quotePrice(closed,spot('15:00:00',99,'2026-12-25')),{price:11,pct:1},'a snapshot of a day that has its bar says nothing more')
})

test('a refusal is one plain sentence, with the time it ends and signing in only where that helps',()=>{
  const at='2026-12-29T00:00:00+08:00'
  assert.equal(quoteRefusalText('CLOUD_QUOTES_USED_UP',{resetAt:at,signIn:true}),'今天能看的个股行情用完了，12-29 00:00 恢复；登录后每天能看更多股票。')
  assert.equal(quoteRefusalText('CLOUD_QUOTES_USED_UP',{resetAt:at}),'今天能看的个股行情用完了，12-29 00:00 恢复。')
  assert.equal(quoteRefusalText('CLOUD_QUOTES_USED_UP'),'今天能看的个股行情用完了。')
  // From a service with months: which of the two ended, and the way on.
  const month={period:'month',resetAt:'2027-01-01T00:00:00+08:00'} as const
  assert.equal(quoteRefusalText('CLOUD_QUOTES_USED_UP',{...month,scope:'device',signIn:true,signInLimits:{day:10,month:60}}),
    '这个月能看的个股行情用完了，1 月 1 日恢复。登录后每月看 60 只、每天最多 10 只，不收费。')
  assert.equal(quoteRefusalText('CLOUD_QUOTES_USED_UP',{...month,scope:'account',signIn:false,planRaises:true,purchasable:false}),
    '这个月能看的个股行情用完了，1 月 1 日恢复。想继续用，可以加 QQ 群 895962111 找群主开通套餐。')
  assert.equal(quoteRefusalText('CLOUD_QUOTES_USED_UP',{...month,signIn:false,planRaises:true,purchasable:true}),
    '这个月能看的个股行情用完了，1 月 1 日恢复。开通套餐可以马上继续，在“设置 → 数据服务”里开通。')
  assert.equal(quoteRefusalText('CLOUD_BLOCKED',{scope:'network',signIn:true}),'这个网络不登录时用不了数据服务，登录后可以继续。')
  assert.equal(quoteRefusalText('CLOUD_NOT_OFFERED'),'数据服务暂时没有提供个股行情。')
  assert.equal(quoteRefusalText('CLOUD_AUTH_FAILED'),'登录已失效，请重新登录。')
  assert.equal(exRightsNote([]),'')
  assert.equal(exRightsNote(['2026-06-12']),'06-12 除权除息，涨跌幅已按除权后的昨收计算。')
  assert.match(exRightsNote(['2026-06-12','2026-07-01','2026-08-01','2026-09-01']),/^07-01、08-01、09-01 等 4 天除权除息/)
})

test('the client asks the Host for one stock and keeps what a refusal says',async()=>{
  const asked:string[]=[]
  const client=(status:number,body:unknown)=>createQuoteClient((async(url:string)=>{asked.push(url);return new Response(JSON.stringify(body),{status})}) as unknown as typeof fetch)
  assert.equal((await client(200,{ok:true,quote}).quote(symbol))!.name,'贵州茅台')
  assert.deepEqual(asked,['/api/tradingagents/data?quote=600519.SH'])
  await assert.rejects(client(200,{ok:false,code:'CLOUD_QUOTES_USED_UP',resetAt:'2026-12-29T00:00:00+08:00',signIn:true}).quote(symbol),{code:'CLOUD_QUOTES_USED_UP',way:'sign-in',passing:false})
  await assert.rejects(client(503,{ok:false,code:'CLOUD_UNAVAILABLE'}).quote(symbol),{code:'CLOUD_UNAVAILABLE',passing:true})
  await assert.rejects(client(200,'?').quote(symbol),{code:'CLOUD_UNAVAILABLE'})
  await assert.rejects(client(403,{}).quote(symbol),{code:'FORBIDDEN'})
})

test('an account signed in without a plan is told from one that has one',()=>{
  const cloud=(plan:string,ownKey=true)=>parseCloud({enabled:true,keyed:ownKey,ownKey,state:'ok',account:{plan}})
  assert.deepEqual([cloud('free'),cloud('promo'),cloud('pro'),cloud('free',false)].map(withoutPlan),[true,true,false,false])
})

test('an open panel never goes back to an older price: not when a poll fails, nor when the session ends',()=>{
  const read=parseQuote({ok:true,quote},symbol)!, newest=newestLive()
  const shown=(live?:ReturnType<typeof spot>)=>{const p=quotePrice(read,newest(live));return [p.price,p.live?.trade_time.slice(11,16)]}
  assert.deepEqual(shown(),[11.5,'10:31'],'what the quote came with, until there is a live price')
  assert.deepEqual(shown(spot('10:45:00',11.8)),[11.8,'10:45'])
  assert.deepEqual(shown(),[11.8,'10:45'],'a failed poll brings none')
  assert.deepEqual(shown(spot('10:44:00',11.7)),[11.8,'10:45'],'nor does a late answer take it back')
  assert.deepEqual(shown(spot('15:00:00',12.1)),[12.1,'15:00'])
  assert.deepEqual(shown(),[12.1,'15:00'],'after 16:00 there are no live rows')
  // The day's bar is in the quote read again: it is the word on the day, whatever was held.
  const settled={...read,date:'2026-12-28',pct:10.5,bars:[...read.bars,bar('2026-12-28',12.15)],latest:undefined}
  assert.deepEqual(quotePrice(settled,newest()),{price:12.15,pct:10.5})
  assert.equal(newest(spot('09:31:00',12.3,'2026-12-29'))!.price,12.3,'the next session begins')
})

test('after the close the quote is read again until the day\'s bar is in it',()=>{
  const at=(clock:string,day='2026-12-28')=>Date.parse(day+'T'+clock+':00+08:00'), never={times:0,at:0}
  const read=parseQuote({ok:true,quote},symbol)!, live=spot('15:00:00',12.1)
  assert.equal(settleDue(read,live,at('15:59'),never),false)
  assert.equal(settleDue(read,live,at('16:05'),never),true)
  assert.equal(settleDue(read,live,at('16:06'),{times:1,at:at('16:05')}),false)
  assert.equal(settleDue(read,live,at('16:15'),{times:1,at:at('16:05')}),true,'the bar was not in yet')
  assert.equal(settleDue(read,live,at('20:00'),{times:18,at:at('19:00')}),false)
  assert.equal(settleDue({...read,date:'2026-12-28',latest:undefined},live,at('16:15'),never),false,'settled')
  // A weekday on which nothing traded is asked about once, a weekend not at all.
  const quiet={...read,latest:undefined}
  assert.deepEqual([settleDue(quiet,undefined,at('16:05'),never),settleDue(quiet,undefined,at('16:30'),{times:1,at:at('16:05')}),settleDue(quiet,undefined,at('16:05','2026-12-27'),never)],[true,false,false])
})

test('a panel that slept through the evening settles when it wakes, whatever the hour or the weekday',()=>{
  const at=(clock:string,day:string)=>Date.parse(day+'T'+clock+':00+08:00'), never={times:0,at:0}
  const friday={...parseQuote({ok:true,quote},symbol)!,date:'2026-12-24',latest:undefined}, seen=spot('14:50:00',11.4,'2026-12-25')
  assert.deepEqual([settleDue(friday,seen,at('10:00','2026-12-26'),never),settleDue(friday,seen,at('09:00','2026-12-28'),never)],[true,true],'Saturday, and Monday before the open')
  assert.equal(settleDue({...friday,latest:seen},undefined,at('10:00','2026-12-26'),never),true,'the price it was opened with counts too')
  assert.equal(settleDue({...friday,date:'2026-12-25'},seen,at('10:00','2026-12-26'),never),false,'settled')
  // The tries of one day do not use up the next one's, and stay ten minutes apart.
  let tried=never
  for(let i=0;i<18;i++)tried=triedAgain(tried,at('10:00','2026-12-26')+i*600_000)
  assert.equal(tried.times,18)
  assert.equal(settleDue(friday,seen,at('20:00','2026-12-26'),tried),false)
  assert.equal(settleDue(friday,seen,at('09:00','2026-12-27'),tried),true)
  assert.equal(triedAgain(tried,at('09:00','2026-12-27')).times,1)
})
