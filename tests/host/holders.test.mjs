import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { autoEvidence, evidenceFor, holderItems, shelfKindOf, shelve } from '../../src/host/auto-evidence.mjs'
import { barCache } from '../../src/host/bar-cache.mjs'
import { cloudBarProvider, cloudClient, cloudEvidence, cloudSource, holderRow, tableRows } from '../../src/host/cloud.mjs'
import { stockLines } from '../../src/host/conversation-reads.mjs'
import { createDataStore, createResearchService } from '../../src/host/research-host.mjs'
import { evidenceParts } from '../../src/ui/report-view.ts'
import { counts, halfYearTable, holderFields, holderList, holderTable } from './holders-fixture.mjs'

const symbol='600519.SH', table=items=>({code:0,msg:'',data:{fields:holderFields,items}}), rows=items=>tableRows(table(items))
async function service(t,handler) {
  const seen=[], server=createServer((req,res)=>{
    const url=new URL(req.url,'http://x');seen.push({path:url.pathname,params:Object.fromEntries(url.searchParams)})
    const answer=handler(url.pathname)
    if(!answer)return // never answered: the caller's own time runs out
    const [status,body]=answer;res.writeHead(status,{'content-type':'application/json'});res.end(JSON.stringify(body))
  })
  await new Promise(done=>server.listen(0,'127.0.0.1',done));t.after(()=>new Promise(done=>{server.close(done);server.closeAllConnections()}))
  const dir=await mkdtemp(join(tmpdir(),'ta-holders-'));t.after(()=>rm(dir,{recursive:true,force:true}))
  const client=cloudClient({url:'http://127.0.0.1:'+server.address().port,directory:dir})
  return {seen,dir,url:'http://127.0.0.1:'+server.address().port,client,source:cloudEvidence(client)}
}
const chart={source:cloudSource,adjustment:'unadjusted',bars:['2026-12-17','2026-12-18'].map(date=>({date,open:1,high:1,low:1,close:1,volume:1}))}
const ask={symbol,asOf:'2026-12-18',chart}
const others={'/v1/daily_basic':[200,{code:0,data:{fields:['ts_code','trade_date','pb'],items:[[symbol,'20261218',7.1]]}}]}
const none=[404,{code:'NO_DATA'}]

test('the holders are read from the day they were announced, never from the period they are about',()=>{
  const row=holderRow(rows(holderTable),symbol,'2026-12-18')
  assert.deepEqual([row.date,row.float.end,row.float.published,row.float.ratio,row.float.ratioChange,row.float.holders.length],['2026-10-28','2026-09-30','2026-10-28',75.14,.17,10])
  assert.deepEqual(row.float.holders[1],{name:'香港中央结算有限公司',amount:105600000,ratio:11.7333,change:3200000,status:'raised'})
  assert.deepEqual(row.float.before,{end:'2026-06-30',ratio:74.97,gone:[{name:'某保险股份有限公司－传统－普通保险产品',amount:11000000,ratio:1.2222}]})
  assert.deepEqual([row.all.largest.name,row.all.largest.ratio,row.all.ratio],['甲子控股集团有限公司',41.2,67.63])
  assert.deepEqual([row.counts.length,row.counts[0]],[4,{end:'2026-09-30',published:'2026-10-28',num:166100,change:-6300,changePct:-3.65}])
  // The quarter had ended by mid October and was not announced yet: should a service send it, it is not taken.
  const early=holderRow(rows(holderTable),symbol,'2026-10-27')
  assert.deepEqual([early.date,early.float.end,early.counts[0].end],['2026-08-28','2026-06-30','2026-06-30'])
  assert.doesNotMatch(JSON.stringify(early),/2026-09-30|2026-10-28|新能源/)
  assert.equal(holderRow(rows(holderTable),symbol,'2026-04-01'),null)
  assert.equal(holderRow(rows(holderTable),'000001.SZ','2026-12-18'),null)
  assert.equal(holderRow([],symbol,'2026-12-18'),null)
})

test('the holder items state the two disclosures as facts, each figure with its period and its day',()=>{
  const [item,list,...more]=holderItems(holderRow(rows(holderTable),symbol,'2026-12-18'),cloudSource)
  assert.equal(more.length,0)
  assert.deepEqual([item.id,item.publishedOn,list.id,list.publishedOn],['hold-2026-09-30','2026-10-28','hold-list-2026-09-30','2026-10-28'])
  assert.equal(item.summary,'股东结构（截至 2026-09-30，2026-10-28 公告，上期为 2026-06-30，TradingAgents-AShare Cloud）：'
    +'前十大流通股东合计占流通股 75.14%，上期 74.97%，变动 +0.17 个百分点；与上期相比新进 1 名、持股增加 2 名、减少 2 名、不变 5 名；'
    +'退出前十的有 某保险股份有限公司－传统－普通保险产品（上期持 1100.00 万股，占 1.22%）；'
    +'按全部股份计，第一大股东为 甲子控股集团有限公司，占总股本 41.20%，前十大股东合计占 67.63%；'
    +'股东户数 166100 户（截至 2026-09-30，2026-10-28 公告），较上期 -6300 户（-3.65%）；此前各期股东户数由近到远为 2026-06-30 172400 户、2026-03-31 178700 户、2025-12-31 185000 户。')
  assert.match(list.summary,/^前十大流通股东（截至 2026-09-30，2026-10-28 公告，上期为 2026-06-30，TradingAgents-AShare Cloud）：1 甲子控股集团有限公司，持 4\.12 亿股，占流通股 45\.78%，持股不变；2 香港中央结算有限公司，持 1\.06 亿股，占流通股 11\.73%，较上期 \+320\.00 万股；3 .+较上期 -250\.00 万股；/)
  assert.match(list.summary,/8 某银行股份有限公司－新能源混合型证券投资基金，持 1080\.00 万股，占流通股 1\.20%，新进前十；/)
  // Facts, with no word for what they mean.
  for(const {summary} of [item,list])assert.doesNotMatch(summary,/看好|看空|吸筹|集中利好|利好|利空|信号|抢筹|出货/)
})

test('what was not disclosed is left out, and a bonus issue between the two periods is named',()=>{
  const one=holderItems(holderRow(rows(halfYearTable),symbol,'2026-10-27'))
  assert.match(one[0].summary,/^股东结构（截至 2026-06-30，2026-08-28 公告）：前十大流通股东合计占流通股 74\.97%；股东户数 172400 户/)
  assert.doesNotMatch(one.map(item=>item.summary).join(),/上期为|新进|退出|不变|undefined|null|NaN/)
  const split=holderItems(holderRow(rows([...holderList('float','20260930','20261028',[['甲',1400,10,0,'unchanged']],10,0,1.4),...holderList('float','20260630','20260828',[['甲',1000,10]],10)]),symbol,'2026-12-18'))
  assert.match(split[0].summary,/两期之间有送转股，持股变动已按 1 股变 1\.4 股折算/)
  const only=holderItems(holderRow(rows(holderTable.filter(row=>row[1]==='count')),symbol,'2026-12-18'))
  assert.deepEqual([only.length,only[0].id],[1,'hold-2026-09-30'])
  assert.match(only[0].summary,/^股东结构（截至 2026-09-30，2026-10-28 公告）：股东户数 166100 户/)
  assert.deepEqual(holderItems(null),[])
})

test('ten long names stay within an item\'s length, and no figure is cut to fit',()=>{
  const long=Array.from({length:10},(_,i)=>['某银行股份有限公司－'+'长'.repeat(47)+i,1e8+i,1.5,1e6,'raised'])
  const items=holderItems(holderRow(rows([...holderList('float','20260930','20261028',long,15,.1),...holderList('float','20260630','20260828',long.map(([name,...rest],i)=>[name+'旧',rest[0],1.5,null,'gone']),15),...holderList('all','20260930','20261028',long,15),...counts]),symbol,'2026-12-18'),cloudSource)
  assert.ok(items.every(item=>item.summary.length<=1200))
  assert.deepEqual(items.map(item=>item.id),['hold-2026-09-30','hold-list-2026-09-30'])
  // Those who left are named while there is room, and counted; the figures after them are whole.
  assert.match(items[0].summary,/退出前十的有 .+ 等 10 名；按全部股份计，.+；股东户数 166100 户（截至 2026-09-30，2026-10-28 公告），较上期 -6300 户（-3\.65%）[；。]/)
  assert.match(items[0].summary,/。$/)
})

test('a study gathers the holders for its date, on the shelf and for those who read them',async t=>{
  const f=await service(t,path=>path==='/v1/holders'?[200,table(holderTable)]:others[path]??none)
  const seen=[], got=await autoEvidence({directory:f.dir,source:f.source}).collect(ask,undefined,(kind,items)=>seen.push([kind,items.length]))
  assert.deepEqual(f.seen.find(s=>s.path==='/v1/holders').params,{ts_code:symbol,end_date:'20261218'})
  assert.deepEqual(got.items.filter(item=>shelfKindOf(item.id)==='hold').map(item=>item.id),['hold-2026-09-30','hold-list-2026-09-30'])
  assert.equal(got.coverage.holders,'available')
  assert.deepEqual(got.collection.find(step=>step.kind==='holders'),{kind:'holders',status:'ok',count:10,source:cloudSource})
  assert.ok(seen.some(([kind,count])=>kind==='holders'&&count===2))
  const shelf=shelve(got.items).shelf.find(group=>group.kind==='hold')
  assert.deepEqual([shelf.name,shelf.items.map(item=>item.title)],['股东结构',
    ['股东结构','前十大流通股东'].map(name=>name+'（截至 2026-09-30，2026-10-28 公告，上期为 2026-06-30，TradingAgents-AShare Cloud）')])
  for(const role of ['fundamentals_analyst','smart_money_analyst','bull_researcher'])assert.ok(evidenceFor(role,got.items).some(item=>item.id==='hold-2026-09-30'),role)
  // A question of fact in the conversation is answered from both.
  assert.match(stockLines(got.items).map(line=>line.text).join('\n'),/前十大流通股东（[^\n]*1 甲子控股集团有限公司/)
  // Nothing was disclosed by then: a gap like any other kind's.
  const bare=await service(t,path=>others[path]??none)
  assert.match((await autoEvidence({directory:bare.dir,source:bare.source}).collect(ask)).items.at(-1).summary,/股东结构（这段时间没有）/)
})

test('a service from before the holders has none, and nothing is said to be missing',async t=>{
  let known=false
  const f=await service(t,path=>path==='/v1/holders'?known?[200,table(holderTable)]:[404,{code:'NOT_FOUND'}]:others[path]??none)
  let now=Date.parse('2026-12-28T02:00:00Z')
  const evidence=autoEvidence({directory:f.dir,source:f.source,clock:()=>now}), got=await evidence.collect(ask)
  assert.equal(Object.hasOwn(got.coverage,'holders'),false)
  assert.equal(got.collection.some(step=>step.kind==='holders'),false)
  assert.doesNotMatch(got.items.map(item=>item.summary).join(),/股东/)
  assert.equal(f.client.status().state,'ok')
  // A past day's evidence that is whole but for them is kept as it is, and no second day's allowance goes on it.
  const kindsAsked=()=>f.seen.filter(s=>['/v1/holders','/v1/daily_basic','/v1/moneyflow','/v1/news'].includes(s.path)).length
  const asked=kindsAsked();now+=26*3_600_000;known=true
  assert.equal((await evidence.collect(ask)).version,got.version)
  assert.equal(kindsAsked(),asked)
})

/**
 * A past date's evidence as the version before the holders kept it whole, with its bars, and a study of that date asked
 * for now. `after` is what the service answers by then: a reply, or null for one that never comes.
 */
async function keptBefore(t,after) {
  let old=true
  const daily=[200,{code:0,data:{fields:['ts_code','trade_date','open','high','low','close','vol','pre_close'],
    items:['20261215','20261216','20261217','20261218'].map(day=>[symbol,day,10,11,9,10,100,10])}}]
  const f=await service(t,path=>old?path==='/v1/daily'?daily:others[path]??none:after)
  const parts=clock=>{
    const client=cloudClient({url:f.url,directory:f.dir,clock,timeoutMs:300}), source=cloudEvidence(client)
    return {client,source,bars:barCache({directory:join(f.dir,'bars'),provider:cloudBarProvider(client),clock})}
  }
  const pin=async({client,source,bars},clock)=>createResearchService({},{},{data:createDataStore({},bars,{evidence:autoEvidence({directory:f.dir,source,clock}),cloud:client})})
    .pin({requestId:'test-kept-holders-0001',symbol,asOf:ask.asOf,question:'怎么看？'})
  // Two days ago, by a source that knows of no holders: what that version asked for and kept.
  const then=()=>Date.now()-48*3_600_000, before=parts(then)
  delete before.source.holders
  const first=await pin(before,then), path=join(f.dir,'evidence',symbol,ask.asOf+'.json'), kept=await readFile(path,'utf8')
  assert.equal(first.ok,true)
  assert.equal(Object.hasOwn(JSON.parse(kept).kinds,'holders'),false)
  old=false
  const asked=f.seen.length, study=await pin(parts(Date.now),Date.now)
  return {first,study,requests:f.seen.slice(asked).map(call=>call.path),untouched:await readFile(path,'utf8')===kept}
}
const evidenceOf=pinned=>pinned.pinnedEvidence.items

test('a study of a past date whose evidence was kept whole before the holders asks the service for nothing',async t=>{
  const got=await keptBefore(t,[200,table(holderTable)])
  assert.deepEqual([got.study.ok,got.requests,got.untouched],[true,[],true])
  assert.deepEqual(evidenceOf(got.study),evidenceOf(got.first))
  assert.ok(evidenceOf(got.study).some(item=>item.id==='val-2026-12-18'))
  assert.doesNotMatch(evidenceOf(got.study).map(item=>item.summary).join(),/股东/)
})

test('that study is the same with the service down or silent, and what was kept stays on disk',async t=>{
  for(const after of [[503,{code:'UNAVAILABLE'}],null]){
    const got=await keptBefore(t,after)
    assert.deepEqual([got.study.ok,got.requests,got.untouched],[true,[],true])
    assert.deepEqual(evidenceOf(got.study),evidenceOf(got.first))
  }
})

test('that study is not refused for a used-up allowance it does not need',async t=>{
  const got=await keptBefore(t,[429,{code:'QUOTA_EXHAUSTED',reset_at:'2026-12-30T00:00:00+08:00'}])
  assert.deepEqual([got.study.ok,got.study.code,got.requests,got.untouched],[true,undefined,[],true])
  assert.deepEqual(evidenceOf(got.study),evidenceOf(got.first))
})

test('a long name is not cut inside a bracket, so the list after it still reads as one holder a row',()=>{
  const long='某'.repeat(50)+'资产管理（有限合伙企业名称很长的一个）', cut=holderRow(rows(holderList('float','20260930','20261028',[[long,2e8,20,0,'unchanged'],['乙（有限合伙）',1e8,10,0,'unchanged'],['丙',9e7,9,0,'unchanged']],39)),symbol,'2026-12-18')
  assert.ok(long.length>60)
  assert.deepEqual(cut.float.holders.map(holder=>holder.name),['某'.repeat(50)+'资产管理','乙（有限合伙）','丙'])
  const list=holderItems(cut).find(item=>item.id.startsWith('hold-list-'))
  assert.deepEqual(evidenceParts(list.summary).facts.length,3)
  // A pair closed before the cut is kept, whatever comes after it.
  const paired='某（有限合伙）'+'某'.repeat(60)
  assert.equal(holderRow(rows(holderList('float','20260930','20261028',[[paired,2e8,20]],20)),symbol,'2026-12-18').float.holders[0].name,paired.slice(0,60))
})

test('a used-up allowance refuses the holders as it does the other kinds',async t=>{
  const f=await service(t,path=>path==='/v1/holders'?[429,{code:'QUOTA_EXHAUSTED',reset_at:'2026-12-29T00:00:00+08:00'}]:others[path]??none)
  const got=await autoEvidence({directory:f.dir,source:f.source}).collect(ask)
  assert.deepEqual([got.refused,got.coverage.holders],['CLOUD_QUOTA_EXHAUSTED','missing'])
  // It counts a stock, so while the refusal stands it is not asked again.
  const asked=f.seen.length
  await assert.rejects(f.source.holders(ask),{code:'CLOUD_QUOTA_EXHAUSTED'})
  assert.equal(f.seen.length,asked)
})
