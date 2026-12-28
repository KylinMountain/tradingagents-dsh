import assert from 'node:assert/strict'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { autoEvidence, evidenceFor, shelfKindOf, shelve } from '../../src/host/auto-evidence.mjs'
import { cloudClient, cloudEvidence, cloudSource, tableRows } from '../../src/host/cloud.mjs'
import { stockLines } from '../../src/host/conversation-reads.mjs'
import { tradingFactItems, tradingFactsRow } from '../../src/host/trading-facts.mjs'
import { appearances, balances, block, listOnly, tradingFields, tradingTable, window, windows } from './trading-facts-fixture.mjs'

const symbol='600519.SH', asOf='2026-12-18', table=items=>({code:0,msg:'',data:{fields:tradingFields,items}}), rows=items=>tableRows(table(items))
const itemsOf=(items,day=asOf)=>tradingFactItems(tradingFactsRow(rows(items),symbol,day),cloudSource)
async function service(t,handler) {
  const seen=[], server=createServer((req,res)=>{
    const url=new URL(req.url,'http://x');seen.push({path:url.pathname,params:Object.fromEntries(url.searchParams)})
    const [status,body]=handler(url.pathname);res.writeHead(status,{'content-type':'application/json'});res.end(JSON.stringify(body))
  })
  await new Promise(done=>server.listen(0,'127.0.0.1',done));t.after(()=>new Promise(done=>server.close(done)))
  const dir=await mkdtemp(join(tmpdir(),'ta-trading-'));t.after(()=>rm(dir,{recursive:true,force:true}))
  const client=cloudClient({url:'http://127.0.0.1:'+server.address().port,directory:dir})
  return {seen,dir,client,source:cloudEvidence(client)}
}
const chart={source:cloudSource,adjustment:'unadjusted',bars:['2026-12-17','2026-12-18'].map(date=>({date,open:1,high:1,low:1,close:1,volume:1}))}
const ask={symbol,asOf,chart}
const flow=[200,{code:0,data:{fields:['ts_code','trade_date','buy_lg_amount','sell_lg_amount','buy_elg_amount','sell_elg_amount'],items:[[symbol,'20261218',900,500,800,100],[symbol,'20261217',100,300,200,100]]}}]
const none=[404,{code:'NO_DATA'}]

test('the items state the listings, the block trades and the margin balance with their days',()=>{
  const items=itemsOf(tradingTable), [list,seats,blocks,margin]=items.map(item=>item.summary)
  assert.deepEqual(items.map(item=>[item.id,item.publishedOn]),[['flow-list-2026-12-16','2026-12-16'],['flow-seats-2026-12-16','2026-12-16'],['flow-block-2026-12-10','2026-12-10'],['flow-margin-2026-12-17','2026-12-17']])
  assert.match(list,/^龙虎榜（2026-11-23 至 2026-12-18，20 个交易日，TradingAgents-AShare Cloud）：上榜 2 天；2026-12-16 「日涨幅偏离值达到7%的前5只证券」，收盘 1452\.30（\+8\.12%），上榜席位合计买入 5\.85 亿元、卖出 3\.19 亿元，净额 \+2\.66 亿元（占成交额 \+6\.65%），买入前五中机构专用 2 席、卖出前五中机构专用 1 席；2026-12-16 「连续三个交易日内/)
  assert.match(seats,/^龙虎榜席位（2026-12-16，「日涨幅偏离值达到7%的前5只证券」，[^）]+）：买方第 1 机构专用，买入 1\.86 亿元，卖出 1200 万元，净额 \+1\.74 亿元；/)
  assert.match(seats,/卖方第 5 招商证券杭州丙营业部，买入 90\.00 万元，卖出 3600 万元，净额 -3510 万元。$/)
  assert.match(blocks,/：共 5 笔，合计 8731 万元；折价 3 笔、溢价 1 笔、与收盘持平 1 笔；2026-12-10 成交价 1361\.05，当日收盘 1432\.68，折价 5\.00%，成交 2722 万元（2\.00 万股），买方 机构专用，卖方 中信证券上海分公司；/)
  assert.match(blocks,/2026-11-10 成交价 1401\.20，当日收盘 1380\.10，溢价 1\.53%/)
  assert.match(margin,/^融资融券（2026-09-28 至 2026-12-17，59 个交易日，[^）]+）：融资余额 160\.20 亿元（2026-12-17），较 5 个交易日前 -1\.23 亿元（-0\.76%），较 20 个交易日前 \+2\.66 亿元（\+1\.69%）；当日融资买入 6\.12 亿元、偿还 5\.87 亿元；融券余额 5430 万元，融资融券余额合计 160\.74 亿元；每隔 5 个交易日的融资余额由远到近为 .+、2026-12-17 160\.20 亿元。$/)
  for(const text of [list,seats,blocks,margin])assert.doesNotMatch(text,/游资|抢筹|出货|吸筹|接力|利好|利空|信号|看好|看空|undefined|null|NaN/)
})

test('nothing dated after the research date is taken, and what there was none of is said',()=>{
  // Should a service send later rows than it was asked for, they are not taken.
  const upTo=[window('list','20261112','20261209',20),window('block','20260917','20261209',60),window('margin','20260917','20261209',60,1)]
  const early=itemsOf([...upTo,...tradingTable.slice(3)],'2026-12-09')
  assert.deepEqual(early.map(item=>item.id),['flow-list-2026-12-08','flow-seats-2026-12-08','flow-block-2026-11-10','flow-margin-2026-12-09'])
  assert.doesNotMatch(early.map(item=>item.summary).join(),/2026-12-1\d/)
  assert.equal(tradingFactsRow(rows(tradingTable),'000001.SZ',asOf),null)
  assert.equal(tradingFactsRow(rows(windows),symbol,asOf),null)
  assert.deepEqual(tradingFactItems(null),[])
  const one=itemsOf(listOnly)
  assert.deepEqual(one.map(item=>item.id),['flow-list-2026-12-08','flow-seats-2026-12-08','flow-block-2026-12-18','flow-margin-2026-12-17'])
  assert.match(one[2].summary,/：没有大宗交易。$/)
  assert.match(one[3].summary,/：不是融资融券标的，没有余额。$/)
  assert.match(itemsOf([windows[0],...windows.slice(1),...balances])[0].summary,/：没有上榜。$/)
  // Balances that the service could not look at are not a stock that has none.
  assert.equal(itemsOf([windows[0],...appearances]).some(item=>/融资/.test(item.summary)),false)
})

test('a long list stays within an item, whole trades going and being counted',()=>{
  const many=Array.from({length:40},(_,i)=>block('20261210',100+i,110,-9.09,10000,'长'.repeat(30),'名'.repeat(30)))
  const [,item]=itemsOf([windows[0],windows[1],...many])
  assert.ok(item.summary.length<=1200)
  assert.match(item.summary,/共 40 笔/)
  assert.match(item.summary,/卖方 名+；更早的 \d+ 笔略。$/)
  // What an item is put together with cannot come in from a name or a reason.
  const [list]=itemsOf([window('list','20261123','20261218',20),...appearances.slice(0,1).map(row=>row.map(cell=>typeof cell==='string'&&cell.includes('偏离')?'甲；乙：「丙」':cell))])
  assert.match(list.summary,/2026-12-16 「甲 乙 丙」，/)
  const [,cut]=itemsOf([windows[0],windows[1],block('20261210',100,110,-9.09,10000,'长'.repeat(55)+'（上海自由贸易试验区）')])
  assert.match(cut.summary,/买方 长{55}，卖方/)
})

test('a study gathers them with the money flow, on the shelf, for the seats that read it and for the conversation',async t=>{
  const f=await service(t,path=>path==='/v1/trading_facts'?[200,table(tradingTable)]:path==='/v1/moneyflow'?flow:none)
  const got=await autoEvidence({directory:f.dir,source:f.source}).collect(ask)
  assert.deepEqual(f.seen.find(s=>s.path==='/v1/trading_facts').params,{ts_code:symbol,end_date:'20261218'})
  const ids=got.items.filter(item=>shelfKindOf(item.id)==='flow').map(item=>item.id)
  assert.deepEqual(ids,['flow-2026-12-18','flow-days-2026-12-18','flow-list-2026-12-16','flow-seats-2026-12-16','flow-block-2026-12-10','flow-margin-2026-12-17'])
  assert.equal(got.coverage.trading,'available')
  assert.deepEqual(got.collection.find(step=>step.kind==='trading'),{kind:'trading',status:'ok',count:4,source:cloudSource})
  assert.deepEqual(shelve(got.items).shelf.find(group=>group.kind==='flow').items.slice(2,4).map(item=>item.title),
    ['龙虎榜（2026-11-23 至 2026-12-18，20 个交易日，TradingAgents-AShare Cloud）','龙虎榜席位（2026-12-16，「日涨幅偏离值达到7%的前5只证券」，TradingAgents-AShare Cloud）'])
  for(const role of ['smart_money_analyst','volume_price_analyst','bull_researcher'])assert.ok(evidenceFor(role,got.items).some(item=>item.id==='flow-margin-2026-12-17'),role)
  assert.deepEqual(stockLines(got.items).map(line=>line.id).filter(id=>id.startsWith('flow-')),ids.filter(id=>!id.startsWith('flow-days-')))
})

test('a service from before them has none, silently; a stock with none is a gap; a refusal is one like the others',async t=>{
  const old=await service(t,path=>path==='/v1/trading_facts'?[404,{code:'NOT_FOUND'}]:path==='/v1/moneyflow'?flow:none)
  let now=Date.parse('2026-12-28T02:00:00Z')
  const evidence=autoEvidence({directory:old.dir,source:old.source,clock:()=>now}), before=await evidence.collect(ask)
  assert.equal(Object.hasOwn(before.coverage,'trading'),false)
  assert.equal(before.collection.some(step=>step.kind==='trading'),false)
  assert.doesNotMatch(before.items.map(item=>item.summary).join(),/龙虎榜|融资/)
  assert.equal(old.client.status().state,'ok')
  // A past day's evidence that is whole but for them is not gathered again.
  const asked=old.seen.filter(s=>s.path==='/v1/moneyflow').length
  now+=26*3_600_000
  await evidence.collect(ask)
  assert.equal(old.seen.filter(s=>s.path==='/v1/moneyflow').length,asked)

  // Nor is evidence kept from before the kind itself, whatever the service has by now: that would spend a second day's unit.
  const kept=await service(t,path=>path==='/v1/trading_facts'?[200,table(tradingTable)]:none), dir=join(kept.dir,'evidence',symbol)
  await mkdir(dir,{recursive:true})
  await writeFile(join(dir,asOf+'.json'),JSON.stringify({version:1,symbol,asOf,fetchedAt:new Date(now-5*3_600_000).toISOString(),
    kinds:Object.fromEntries(['valuation','moneyflow','chips','context','fundamentals','announcements','news'].map(kind=>[kind,{ok:true,rows:kind==='valuation'?[{date:asOf,pb:7.1}]:[],source:cloudSource}]))}))
  const old2=await autoEvidence({directory:kept.dir,source:kept.source,clock:()=>now}).collect(ask)
  assert.equal(Object.hasOwn(old2.coverage,'trading'),false)
  assert.equal(kept.seen.some(s=>s.path==='/v1/trading_facts'),false)

  const bare=await service(t,path=>path==='/v1/moneyflow'?flow:none)
  assert.match((await autoEvidence({directory:bare.dir,source:bare.source}).collect(ask)).items.at(-1).summary,/龙虎榜、大宗交易和两融（这段时间没有）/)

  const spent=await service(t,path=>path==='/v1/trading_facts'?[429,{code:'QUOTA_EXHAUSTED',reset_at:'2026-12-29T00:00:00+08:00'}]:path==='/v1/moneyflow'?flow:none)
  const got=await autoEvidence({directory:spent.dir,source:spent.source}).collect(ask)
  assert.deepEqual([got.refused,got.coverage.trading],['CLOUD_QUOTA_EXHAUSTED','missing'])
  // It counts a stock, so while the refusal stands it is not asked again.
  const calls=spent.seen.length
  await assert.rejects(spent.source.tradingFacts(ask),{code:'CLOUD_QUOTA_EXHAUSTED'})
  assert.equal(spent.seen.length,calls)
})
