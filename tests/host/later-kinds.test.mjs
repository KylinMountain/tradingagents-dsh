import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { autoEvidence } from '../../src/host/auto-evidence.mjs'
import { cloudClient, cloudEvidence, cloudSource, holderRow, tableRows } from '../../src/host/cloud.mjs'
import { stockLines } from '../../src/host/conversation-reads.mjs'
import { tradingFactsRow } from '../../src/host/trading-facts.mjs'
import { counts, holderFields, holderList, holderTable } from './holders-fixture.mjs'
import { appearances, balances, block, listed, tradingFields, tradingTable, windows } from './trading-facts-fixture.mjs'

// The holders and the trading facts came after the other kinds, and a study may have both: what each promises on its own holds beside the other.
const symbol='600519.SH', asOf='2026-12-18', dayBefore=Date.parse('2026-12-27T02:00:00Z'), today=Date.parse('2026-12-28T02:00:00Z')
const table=(fields,items)=>[200,{code:0,msg:'',data:{fields,items}}], none=[404,{code:'NO_DATA'}], down=[503,{code:'UNAVAILABLE'}], old=[404,{code:'NOT_FOUND'}]
const holders=table(holderFields,holderTable), trading=table(tradingFields,tradingTable), spent=[429,{code:'QUOTA_EXHAUSTED',reset_at:'2026-12-29T00:00:00+08:00'}]
const chart={source:cloudSource,adjustment:'qfq',bars:['2026-12-17','2026-12-18'].map(date=>({date,open:1,high:1,low:1,close:1,volume:1}))}, ask={symbol,asOf,chart}
async function service(t,answers) {
  const seen=[], server=createServer((req,res)=>{
    const path=new URL(req.url,'http://x').pathname;seen.push(path)
    const [status,body]=answers[path]??none;res.writeHead(status,{'content-type':'application/json'});res.end(JSON.stringify(body))
  })
  await new Promise(done=>server.listen(0,'127.0.0.1',done));t.after(()=>new Promise(done=>{server.close(done);server.closeAllConnections()}))
  const dir=await mkdtemp(join(tmpdir(),'ta-later-'));t.after(()=>rm(dir,{recursive:true,force:true}))
  const client=cloudClient({url:'http://127.0.0.1:'+server.address().port,directory:dir})
  return {seen,dir,client,source:cloudEvidence(client),file:join(dir,'evidence',symbol,asOf+'.json')}
}
const failed={ok:false,rows:[],code:'CLOUD_UNAVAILABLE'}
/** Evidence kept at a time, whole in the seven kinds there were before, with what is given for the later two. */
async function keep(f,at,later={}) {
  await mkdir(join(f.file,'..'),{recursive:true})
  await writeFile(f.file,JSON.stringify({version:1,symbol,asOf,fetchedAt:new Date(at).toISOString(),
    kinds:{...Object.fromEntries(['valuation','moneyflow','chips','context','fundamentals','announcements','news'].map(kind=>[kind,{ok:true,rows:kind==='valuation'?[{date:asOf,pb:7.1}]:[],source:cloudSource}])),...later}}))
  return readFile(f.file,'utf8')
}
const at=(f,now)=>autoEvidence({directory:f.dir,source:f.source,clock:()=>now})
const named=got=>got.items.map(item=>item.summary).join('\n')

test('evidence kept from before both kinds is asked nothing for, and stays as it is',async t=>{
  for(const when of [today-5*3_600_000,dayBefore]){
    const f=await service(t,{'/v1/holders':holders,'/v1/trading_facts':trading}), kept=await keep(f,when), got=await at(f,today).collect(ask)
    assert.deepEqual([f.seen,await readFile(f.file,'utf8'),got.refused,got.coverage.valuation],[[],kept,undefined,'available'])
    assert.deepEqual([got.coverage.holders,got.coverage.trading],[undefined,undefined])
    assert.doesNotMatch(named(got),/股东|龙虎榜|融资/)
  }
})

test('one of them failing costs neither the other nor the rest, and it alone is asked for again that day',async t=>{
  const both=['/v1/holders','/v1/trading_facts'], kinds={'/v1/holders':'holders','/v1/trading_facts':'trading'}, good={'/v1/holders':holders,'/v1/trading_facts':trading}
  for(const broken of both){
    const whole=both.find(path=>path!==broken), answers={...good,[broken]:down}, f=await service(t,answers)
    let now=today
    const evidence=autoEvidence({directory:f.dir,source:f.source,clock:()=>now}), first=await evidence.collect(ask), asked=f.seen.length
    assert.deepEqual([first.refused,first.coverage[kinds[broken]],first.coverage[kinds[whole]]],[undefined,'missing','available'])
    now+=60_000
    await evidence.collect(ask)
    assert.equal(f.seen.length,asked,'not at once')
    // Still down, then used up: neither is the study's trouble, nor said of the service.
    for(const answer of [down,spent]){
      now+=3*60_000;answers[broken]=answer
      const again=await evidence.collect(ask)
      assert.deepEqual([again.refused,again.coverage[kinds[whole]],f.client.status().state],[undefined,'available','ok'])
    }
    now+=3*60_000;answers[broken]=good[broken]
    const later=await evidence.collect(ask)
    assert.deepEqual([later.coverage[kinds[broken]],f.seen.slice(asked)],['available',[broken,broken,broken]])
  }
})

test('both having failed the day before, nothing is asked for and no second day is paid',async t=>{
  const f=await service(t,{'/v1/holders':spent,'/v1/trading_facts':spent}), kept=await keep(f,dayBefore,{holders:failed,trading:failed}), got=await at(f,today).collect(ask)
  assert.deepEqual([f.seen,await readFile(f.file,'utf8'),got.refused,got.coverage.valuation],[[],kept,undefined,'available'])
  // Kept the same day, both alone are asked for and join what is there.
  const g=await service(t,{'/v1/holders':holders,'/v1/trading_facts':trading})
  await keep(g,today-5*3_600_000,{holders:failed,trading:failed})
  // An hour is past, and the day of the evidence too: only these two are read.
  const joined=await at(g,today).collect(ask)
  assert.deepEqual([g.seen.toSorted(),joined.coverage.holders,joined.coverage.trading],[['/v1/holders','/v1/trading_facts'],'available','available'])
})

test('another kind cut off is asked for at the next reading, and these two when their time has come',async t=>{
  const f=await service(t,{'/v1/holders':down,'/v1/trading_facts':down,'/v1/news':down})
  let now=today
  const evidence=autoEvidence({directory:f.dir,source:f.source,clock:()=>now}), first=await evidence.collect(ask)
  assert.deepEqual(first.cutOff.toSorted(),['holders','news','trading'])
  const since=()=>f.seen.splice(0).toSorted()
  since();now+=60_000
  await evidence.collect(ask)
  assert.deepEqual(since(),['/v1/news'])
  now+=2*60_000
  await evidence.collect(ask)
  assert.deepEqual(since(),['/v1/holders','/v1/news','/v1/trading_facts'])
})

test('a service from before both is silent on both; a stock without any is silent on the trading facts alone',async t=>{
  const before=await service(t,{'/v1/holders':old,'/v1/trading_facts':old}), got=await at(before,today).collect(ask)
  assert.doesNotMatch(named(got),/股东|龙虎榜|两融/)
  assert.equal(before.client.status().state,'ok')
  const bare=named(await at(await service(t,{}),today).collect(ask))
  assert.match(bare,/股东结构（这段时间没有）/)
  assert.doesNotMatch(bare,/龙虎榜|两融/)
})

test('with both at their fullest the packet keeps to its size, and beside both the boards and the news keep a place',async t=>{
  const rows=(fields,items)=>tableRows({code:0,data:{fields,items}})
  const long=(mark,i)=>['某银行股份有限公司－'+mark.repeat(47)+i,1e8+i,1.5,1e6,'raised']
  const held=holderRow(rows(holderFields,[...holderList('float','20260930','20261028',Array.from({length:10},(_,i)=>long('长',i)),15,.1),
    ...holderList('float','20260630','20260828',Array.from({length:10},(_,i)=>[long('旧',i)[0],1e8,1.5,null,'gone']),15),...holderList('all','20260930','20261028',Array.from({length:10},(_,i)=>long('长',i)),15),...counts]),symbol,asOf)
  const traded=tradingFactsRow(rows(tradingFields,[...windows,...Array.from({length:12},(_,i)=>listed('202612'+String(18-i).padStart(2,'0'),'连续三个交易日内，涨幅偏离值累计达到20%的证券'+i)),
    ...appearances.slice(0,11),...Array.from({length:40},()=>block('20261210',100,110,-9.09,10000,'长'.repeat(30),'名'.repeat(30))),...balances]),symbol,asOf)
  const boards=Array.from({length:24},(_,i)=>({name:'概念'+i,count:90,total:95,upPct:55,medianPct:.4,upBig:3,median5:1.2,median20:8-i,rank5:9,rank20:i+1,mainNet5:51000,mainRank:8,mainTotal:300,mainUp:40,mainCount:90,mainTop:21000,
    peMedian:31.2,peCount:80,pbMedian:3.1,pbCount:88,rank20In:12,rankCount:90,peers5:1.1,peers20:4.4,peRank:30,pbRank:41}))
  const days=Array.from({length:160},(_,i)=>new Date(Date.UTC(2026,6,12+i)).toISOString().slice(0,10))
  const bars=days.map(date=>({date,open:1400.11,high:1410.22,low:1390.33,close:1405.44,volume:23456789}))
  const full={source:cloudSource,configured:()=>true,
    async valuation(){return days.slice(-60).reverse().map(date=>({date,pe:21.35,pb:7.42,cap:1.8e12,turnover:.31}))},
    async moneyflow(){return days.slice(-20).reverse().map(date=>({date,small:-1234.5,medium:-2345.6,large:3456.7,extraLarge:4567.8,net:4444.4}))},
    async results(){return ['2026-09-30','2026-06-30','2026-03-31','2025-12-31'].map(period=>({period,published:'2026-10-28',type:'x',revenue:1.3e11,revenueGrowth:6.3,netProfit:6.4e10,netProfitGrowth:6.2,eps:51.4,roe:24.6,grossMargin:91.3}))},
    async notices(){return Array.from({length:10},(_,i)=>({id:'a'+i,date:asOf,title:'关于某事项的公告'.repeat(6)+i,kind:'公告'}))},
    async news(){return Array.from({length:8},(_,i)=>({id:'n'+i,date:asOf,title:'标题'+i,text:'文'.repeat(460),url:'https://example.com/'+'a'.repeat(150)+i}))},
    async context(){return [{date:asOf,sessions:20,kind:'concept',asOf,market:{count:5200,upPct:54},stock:{ret5:1,ret20:2,pe:20,pb:3},boards}]}}
  const measure=async extra=>{
    const dir=await mkdtemp(join(tmpdir(),'ta-together-'));t.after(()=>rm(dir,{recursive:true,force:true}))
    const {items}=await autoEvidence({directory:dir,source:{...full,...extra}}).collect({symbol,asOf,chart:{...chart,bars}})
    const of=(list,kind)=>list.filter(item=>item.id.startsWith(kind)).length, lines=stockLines(items)
    return {items:items.length,boards:of(items,'brd-'),news:of(items,'news-'),hold:of(items,'hold-'),traded:items.filter(item=>/^flow-(?:list|seats|block|margin)-/.test(item.id)).length,
      bytes:Buffer.byteLength(JSON.stringify({chart:{...chart,bars},items})),read:of(lines,'news-')+'/'+of(lines,'brd-'),lineBytes:lines.reduce((sum,line)=>sum+Buffer.byteLength(line.text),0)}
  }
  const with2=(h,f)=>({async holders(){return [h]},async tradingFacts(){return [f]}})
  const without=await measure({}), both=await measure(with2(held,traded)), plain=await measure(with2(holderRow(rows(holderFields,holderTable),symbol,asOf),tradingFactsRow(rows(tradingFields,tradingTable),symbol,asOf)))
  assert.deepEqual([both.hold,both.traded,both.news,plain.hold,plain.traded,plain.news,without.news],[2,4,8,2,4,8,8])
  for(const one of [without,both,plain])assert.ok(one.bytes<=48_000&&one.items<=50&&one.boards>0,JSON.stringify(one))
  // Beside the longest news there is: the lines that name every board, and the strongest few in detail; what the conversation reads of them is no less.
  assert.ok(plain.boards>=3,JSON.stringify(plain))
  assert.equal(plain.read,without.read)
})
