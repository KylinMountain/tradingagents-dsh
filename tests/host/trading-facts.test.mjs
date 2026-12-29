import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { autoEvidence, evidenceFor, shelfKindOf, shelve } from '../../src/host/auto-evidence.mjs'
import { cloudClient, cloudEvidence, cloudSource, tableRows } from '../../src/host/cloud.mjs'
import { stockLines } from '../../src/host/conversation-reads.mjs'
import { createResearchService } from '../../src/host/research-host.mjs'
import { tradingFactItems, tradingFactsRow } from '../../src/host/trading-facts.mjs'
import { appearances, balances, block, listed, listOnly, tradingFields, tradingTable, unread, window, windows } from './trading-facts-fixture.mjs'

const symbol='600519.SH', asOf='2026-12-18', table=items=>({code:0,msg:'',data:{fields:tradingFields,items}}), rows=items=>tableRows(table(items))
const itemsOf=(items,day=asOf)=>tradingFactItems(tradingFactsRow(rows(items),symbol,day),cloudSource)
async function service(t,handler,{waitMs}={}) {
  const seen=[], server=createServer(async(req,res)=>{
    const url=new URL(req.url,'http://x');seen.push({path:url.pathname,params:Object.fromEntries(url.searchParams)})
    const [status,body]=await handler(url.pathname);res.writeHead(status,{'content-type':'application/json'});res.end(JSON.stringify(body))
  })
  await new Promise(done=>server.listen(0,'127.0.0.1',done));t.after(()=>new Promise(done=>{server.close(done);server.closeAllConnections()}))
  const dir=await mkdtemp(join(tmpdir(),'ta-trading-'));t.after(()=>rm(dir,{recursive:true,force:true}))
  const client=cloudClient({url:'http://127.0.0.1:'+server.address().port,directory:dir})
  return {seen,dir,client,source:cloudEvidence(client,{waitMs})}
}
const chart={source:cloudSource,adjustment:'qfq',bars:['2026-12-17','2026-12-18'].map(date=>({date,open:1,high:1,low:1,close:1,volume:1}))}
const ask={symbol,asOf,chart}
const flow=[200,{code:0,data:{fields:['ts_code','trade_date','buy_lg_amount','sell_lg_amount','buy_elg_amount','sell_elg_amount'],items:[[symbol,'20261218',900,500,800,100],[symbol,'20261217',100,300,200,100]]}}]
const none=[404,{code:'NO_DATA'}]

test('the items state the listings, the block trades and the margin balance with their days',()=>{
  const items=itemsOf(tradingTable), [list,seats,blocks,margin]=items.map(item=>item.summary)
  assert.deepEqual(items.map(item=>[item.id,item.publishedOn]),[['flow-list-2026-12-16','2026-12-16'],['flow-seats-2026-12-16','2026-12-16'],['flow-block-2026-12-10','2026-12-10'],['flow-margin-2026-12-17','2026-12-17']])
  assert.match(list,/^龙虎榜（2026-11-23 至 2026-12-18，20 个交易日，TradingAgents-AShare Cloud）：上榜 2 天；2026-12-16 「日涨幅偏离值达到7%的前5只证券」，收盘 1452\.30（\+8\.12%），席位合计买入 5\.85 亿元、卖出 3\.19 亿元，净额 \+2\.66 亿元（占成交额 \+6\.65%），买入前五中机构专用 2 席、卖出前五中机构专用 1 席；2026-12-16 「连续三个交易日内/)
  assert.match(seats,/^龙虎榜席位（2026-12-16，「日涨幅偏离值达到7%的前5只证券」，[^）]+）：买方第 1 机构专用，买入 1\.86 亿元，卖出 1200 万元；/)
  assert.match(seats,/卖方第 5 招商证券杭州丙营业部，买入 90\.00 万元，卖出 3600 万元。$/)
  assert.match(blocks,/：共 5 笔，合计 8731 万元；折价 3 笔、溢价 1 笔、与收盘持平 1 笔；2026-12-10 成交价 1361\.05，当日收盘 1432\.68，折价 5\.00%，成交 2722 万元（2\.00 万股），买方 机构专用，卖方 中信证券上海分公司；/)
  assert.match(blocks,/2026-11-10 成交价 1401\.20，当日收盘 1380\.10，溢价 1\.53%.+；其余 1 笔略。$/)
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

test('a price a cent from the close is under or over it, though the percentage rounds to nothing',()=>{
  const near=(price,premium)=>itemsOf([windows[0],windows[1],block('20261210',price,1432.68,premium,1000)])[1].summary
  assert.match(near(1432.65,0),/；折价 1 笔；2026-12-10 成交价 1432\.65，当日收盘 1432\.68，折价不足 0\.01%，/)
  assert.match(near(1432.71,0),/；溢价 1 笔；.+，溢价不足 0\.01%，/)
  assert.match(near(1432.68,0),/；与收盘持平 1 笔；.+，与收盘持平，/)
})

test('a busy stock keeps to its room: whole trades and seats go, both sides alike, and what went is counted',()=>{
  const many=Array.from({length:40},(_,i)=>block('20261210',100+i,110,-9.09,10000,'长'.repeat(30),'名'.repeat(30)))
  const [,item]=itemsOf([windows[0],windows[1],...many])
  assert.match(item.summary,/共 40 笔/)
  assert.match(item.summary,/卖方 名+；其余 \d+ 笔略。$/)
  const long=appearances.slice(0,11).map(row=>row.map(cell=>typeof cell==='string'&&/营业部|分公司/.test(cell)?'某某证券股份有限公司'+cell+'长'.repeat(20):cell))
  const busy=itemsOf([...windows,...Array.from({length:12},(_,i)=>listed('202612'+String(18-i).padStart(2,'0'),'连续三个交易日内，涨幅偏离值累计达到20%的证券'+i)),...long,...many,...balances])
  assert.equal(busy.length,4)
  for(const {summary} of busy)assert.ok(summary.length<=600,summary.length+' '+summary)
  assert.ok(busy.reduce((sum,one)=>sum+Buffer.byteLength(one.summary),0)<=5_500)
  const seats=busy[1].summary, sides=['买方第','卖方第'].map(side=>seats.split(side).length-1)
  assert.match(seats,/买卖双方各前 [1-4] 名/)
  assert.ok(sides[0]>0&&sides[0]===sides[1],sides.join())
  // What an item is put together with cannot come in from a name or a reason.
  const [list]=itemsOf([window('list','20261123','20261218',20),...appearances.slice(0,1).map(row=>row.map(cell=>typeof cell==='string'&&cell.includes('偏离')?'甲；乙：「丙」':cell))])
  assert.match(list.summary,/2026-12-16 「甲 乙 丙」，/)
  const [,cut]=itemsOf([windows[0],windows[1],block('20261210',100,110,-9.09,10000,'长'.repeat(55)+'（上海自由贸易试验区）')])
  assert.match(cut.summary,/买方 长{55}，卖方/)
})

test('what the service does not hold is left out, and a stock taken off margin trading is said to be',()=>{
  assert.equal(tradingFactsRow(rows(['list','block','margin'].map(unread)),symbol,asOf),null)
  const part=itemsOf([unread('list'),window('block','20261201','20261218',14),unread('margin'),block('20261210',100,110,-9.09,10000)])
  assert.deepEqual(part.map(item=>item.id),['flow-block-2026-12-10'])
  assert.match(part[0].summary,/^大宗交易（2026-12-01 至 2026-12-18，14 个交易日/)
  const off=itemsOf([windows[0],windows[1],window('margin','20260928','20261217',59,0),...balances.slice(9)]).at(-1).summary
  assert.match(off,/：截至 2026-12-17 已不是融资融券标的，以下为此前最后的余额；融资余额 [\d.]+ 亿元（2026-12-04）；/)
  assert.doesNotMatch(off,/较 \d+ 个交易日前/)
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
    ['龙虎榜（2026-11-23 至 2026-12-18，20 个交易日，TradingAgents-AShare Cloud）','龙虎榜席位（2026-12-16，「日涨幅偏离值达到7%的前5只证券」，买卖双方各前 5 名，TradingAgents-AShare Cloud）'])
  for(const role of ['smart_money_analyst','volume_price_analyst','bull_researcher'])assert.ok(evidenceFor(role,got.items).some(item=>item.id==='flow-margin-2026-12-17'),role)
  assert.deepEqual(stockLines(got.items).map(line=>line.id).filter(id=>id.startsWith('flow-')),ids.filter(id=>!id.startsWith('flow-days-')))
})

const oldKinds=['valuation','moneyflow','chips','context','fundamentals','announcements','news']
/** Evidence of a past date kept at a time, as the seven kinds and what is given for this one. */
async function keep(dir,at,trading){
  const file=join(dir,'evidence',symbol,asOf+'.json')
  await mkdir(join(file,'..'),{recursive:true})
  await writeFile(file,JSON.stringify({version:1,symbol,asOf,fetchedAt:new Date(at).toISOString(),
    kinds:{...Object.fromEntries(oldKinds.map(kind=>[kind,{ok:true,rows:kind==='valuation'?[{date:asOf,pb:7.1}]:[],source:cloudSource}])),...(trading?{trading}:{})}}))
  return {file,text:await readFile(file,'utf8')}
}
const failed={ok:false,rows:[],code:'CLOUD_UNAVAILABLE'}, spentAnswer=[429,{code:'QUOTA_EXHAUSTED',reset_at:'2026-12-29T00:00:00+08:00'}]
/** A study admitted on the evidence of a service, as the Host does it. */
const study=(f,evidence,requestId)=>createResearchService({},{},{data:{packet:async()=>null,cloudStatus:()=>f.client.status(),
  autoEvidence:(input,signal,onItems)=>evidence.collect({...input,chart},signal,onItems)}}).pin({requestId,symbol,asOf,question:'怎么看？'})

test('a service from before them has none and nothing is said; evidence kept from before them stands as it is',async t=>{
  const old=await service(t,path=>path==='/v1/trading_facts'?[404,{code:'NOT_FOUND'}]:path==='/v1/moneyflow'?flow:none)
  let now=Date.parse('2026-12-28T02:00:00Z')
  const evidence=autoEvidence({directory:old.dir,source:old.source,clock:()=>now}), before=await evidence.collect(ask)
  assert.equal(Object.hasOwn(before.coverage,'trading'),false)
  assert.equal(before.collection.some(step=>step.kind==='trading'),false)
  assert.doesNotMatch(before.items.map(item=>item.summary).join(),/龙虎榜|融资/)
  assert.equal(old.client.status().state,'ok')
  const asked=old.seen.length
  now+=26*3_600_000
  await evidence.collect(ask)
  assert.equal(old.seen.length,asked)

  const f=await service(t,path=>path==='/v1/trading_facts'?[200,table(tradingTable)]:none), {file,text}=await keep(f.dir,now-5*3_600_000)
  const kept=await autoEvidence({directory:f.dir,source:f.source,clock:()=>now}).collect(ask)
  assert.equal(Object.hasOwn(kept.coverage,'trading'),false)
  assert.deepEqual([f.seen.length,await readFile(file,'utf8')],[0,text])
})

test('a stock with none of the three is no gap: nothing is said of them, to the seats or on the page',async t=>{
  for(const answer of [none,[200,table(['list','block','margin'].map(unread))]]){
    const f=await service(t,path=>path==='/v1/trading_facts'?answer:path==='/v1/moneyflow'?flow:none), told=[]
    const got=await autoEvidence({directory:f.dir,source:f.source}).collect(ask,undefined,(kind,items)=>told.push([kind,items.length]))
    assert.ok(f.seen.some(s=>s.path==='/v1/trading_facts'))
    assert.equal(Object.hasOwn(got.coverage,'trading'),false)
    assert.equal(got.collection.some(step=>step.kind==='trading'),false)
    assert.match(got.items.at(-1).summary,/^自动取证说明：本次没有/)
    assert.doesNotMatch(got.items.map(item=>item.summary).join(),/龙虎榜|大宗|两融|融资/)
    assert.ok(told.every(([kind,count])=>kind!=='trading'||!count))
  }
})

test('a failure of theirs costs the other kinds nothing: they stand, whatever is left of the allowance',async t=>{
  const now=Date.parse('2026-12-28T02:00:00Z')
  for(const answer of [spentAnswer,none]){
    // Kept the day before: with the allowance used up or not, the service is asked for nothing.
    const f=await service(t,()=>answer), {file,text}=await keep(f.dir,now-26*3_600_000,failed)
    const evidence=autoEvidence({directory:f.dir,source:f.source,clock:()=>now}), got=await evidence.collect(ask)
    assert.deepEqual([got.refused,got.coverage.valuation,got.coverage.trading],[undefined,'available','missing'])
    assert.equal((await study(f,evidence,'trading-kept-0001')).ok,true)
    assert.deepEqual([f.seen.length,await readFile(file,'utf8')],[0,text])
  }
  // Kept earlier the same day, they alone are asked for again, and a refusal then is not the study's.
  const f=await service(t,()=>spentAnswer), {file,text}=await keep(f.dir,now-3_600_000,failed)
  const evidence=autoEvidence({directory:f.dir,source:f.source,clock:()=>now})
  assert.equal((await study(f,evidence,'trading-kept-0002')).ok,true)
  assert.deepEqual([f.seen.map(s=>s.path),f.client.status().state,await readFile(file,'utf8')],[['/v1/trading_facts'],'unused',text])
  // Not at every reading.
  assert.equal((await evidence.collect(ask)).refused,undefined)
  assert.equal(f.seen.length,1)
})

test('what could not be read is asked for alone later that day, and joins the rest',async t=>{
  let now=Date.parse('2026-12-28T02:00:00Z'), up=false
  const f=await service(t,path=>path==='/v1/trading_facts'?up?[200,table(tradingTable)]:[503,{code:'UNAVAILABLE'}]:path==='/v1/moneyflow'?flow:none)
  const evidence=autoEvidence({directory:f.dir,source:f.source,clock:()=>now}), first=await evidence.collect(ask)
  assert.deepEqual([first.refused,first.coverage.trading,first.coverage.moneyflow,f.client.status().state],[undefined,'missing','available','ok'])
  assert.match(first.items.at(-1).summary,/龙虎榜、大宗交易和两融（来源暂时取不到）/)
  const file=join(f.dir,'evidence',symbol,asOf+'.json'), before=JSON.parse(await readFile(file,'utf8')), asked=f.seen.length
  up=true
  await evidence.collect(ask)
  assert.equal(f.seen.length,asked,'not at once')
  now+=3*60_000
  const later=await evidence.collect(ask)
  assert.deepEqual([later.coverage.trading,f.seen.slice(asked).map(s=>s.path)],['available',['/v1/trading_facts']])
  const {kinds:{trading,...others},...rest}=JSON.parse(await readFile(file,'utf8')), {kinds:{trading:_,...same},...top}=before
  assert.deepEqual([others,rest,trading.ok],[same,top,true])
  now+=5*3_600_000
  await evidence.collect(ask)
  assert.equal(f.seen.length,asked+1)
})

test('a slow answer is not waited for, and is no word on the service',async t=>{
  let release
  const held=new Promise(done=>{release=done})
  t.after(()=>release())
  const f=await service(t,path=>path==='/v1/trading_facts'?held.then(()=>none):path==='/v1/moneyflow'?flow:none,{waitMs:300})
  const from=Date.now(), got=await autoEvidence({directory:f.dir,source:f.source}).collect(ask)
  assert.ok(Date.now()-from<5_000)
  assert.deepEqual([got.coverage.trading,got.coverage.moneyflow,got.refused,f.client.status().state],['missing','available',undefined,'ok'])
  // It was asked for beside the others and not in their way.
  const order=f.seen.map(s=>s.path)
  assert.ok(order.indexOf('/v1/trading_facts')<order.indexOf('/v1/news'),order.join())
})

test('a used-up allowance refuses them as it does the rest, and they are not asked for while it stands',async t=>{
  const f=await service(t,()=>spentAnswer)
  assert.equal((await autoEvidence({directory:f.dir,source:f.source}).collect(ask)).refused,'CLOUD_QUOTA_EXHAUSTED')
  await assert.rejects(f.source.tradingFacts(ask),{code:'CLOUD_QUOTA_EXHAUSTED'})
  assert.equal(f.seen.some(s=>s.path==='/v1/trading_facts'),false)
})

test('the boards and the news keep their room beside a busy stock\'s trading facts',async t=>{
  const many=Array.from({length:40},()=>block('20261210',100,110,-9.09,10000,'长'.repeat(30),'名'.repeat(30)))
  const boards=Array.from({length:24},(_,i)=>({name:'概念'+i,count:90,total:95,upPct:55,medianPct:.4,upBig:3,median5:1.2,median20:8-i,rank5:9,rank20:i+1,mainNet5:51000,mainRank:8,mainTotal:300,mainUp:40,mainCount:90,mainTop:21000,
    peMedian:31.2,peCount:80,pbMedian:3.1,pbCount:88,rank20In:12,rankCount:90,peers5:1.1,peers20:4.4,peRank:30,pbRank:41}))
  const news=Array.from({length:8},(_,i)=>({id:'n'+i,date:asOf,title:'标题'+i,text:'文'.repeat(460),url:'https://example.com/'+'a'.repeat(150)+i}))
  const bars=Array.from({length:160},(_,i)=>({date:new Date(Date.UTC(2026,6,12+i)).toISOString().slice(0,10),open:1400.11,high:1410.22,low:1390.33,close:1405.44,volume:23456789}))
  const source=facts=>({source:cloudSource,configured:()=>true,async valuation(){return []},async moneyflow(){return []},async results(){return []},async notices(){return []},async news(){return news},
    async context(){return [{date:asOf,sessions:20,kind:'concept',asOf,market:{count:5200,upPct:54},stock:{ret5:1,ret20:2,pe:20,pb:3},boards}]},...(facts?{async tradingFacts(){return [facts]}}:{})})
  const count=async facts=>{
    const dir=await mkdtemp(join(tmpdir(),'ta-room-'));t.after(()=>rm(dir,{recursive:true,force:true}))
    const {items}=await autoEvidence({directory:dir,source:source(facts)}).collect({symbol,asOf,chart:{...chart,bars}})
    const lines=stockLines(items), of=(list,kind)=>list.filter(item=>item.id.startsWith(kind)).length
    return {boards:of(items,'brd-'),news:of(items,'news-'),read:of(lines,'news-'),bytes:Buffer.byteLength(JSON.stringify({chart:{...chart,bars},items})),facts:items.filter(item=>/^flow-/.test(item.id)).length}
  }
  const busy=tradingFactsRow(rows([...windows,...Array.from({length:12},(_,i)=>listed('202612'+String(18-i).padStart(2,'0'),'连续三个交易日内，涨幅偏离值累计达到20%的证券'+i)),...appearances.slice(0,11),...many,...balances]),symbol,asOf)
  const without=await count(), beside=await count(busy)
  assert.deepEqual([without.facts,beside.facts,without.news,beside.news],[0,4,8,8])
  assert.ok(beside.boards>=without.boards-4,without.boards+' boards without, '+beside.boards+' beside')
  assert.ok(beside.read>=without.read,without.read+' news lines read without, '+beside.read+' beside')
  assert.ok(beside.bytes<=48_000,String(beside.bytes))
})
