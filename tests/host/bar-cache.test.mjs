import assert from 'node:assert/strict'
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { barCache, closedThrough, missingRanges, validBars } from '../../src/host/bar-cache.mjs'

const bar=(date,close=10)=>({date,open:close,high:close+1,low:close-1,close,volume:100})
async function fixture(t,{now='2026-03-10T02:00:00Z',days,extra={}}={}) {
  const dir=await mkdtemp(join(tmpdir(),'ta-bars-'))
  t.after(()=>rm(dir,{recursive:true,force:true}))
  const calls=[]
  const state={days:days??['2026-01-05','2026-01-06','2026-03-06','2026-03-09'],fail:false,configured:true}
  const provider={source:'Fixture',adjustment:'unadjusted',maxDays:30,configured:()=>state.configured,
    supports:symbol=>symbol!=='830799.BJ',
    async fetch({symbol,start,end},signal){
      calls.push([symbol,start,end])
      if(state.fail)throw Error('down')
      const rows=state.days.filter(day=>day>=start&&day<=end).map(day=>bar(day))
      return rows.length?rows:null
    },...extra}
  let clock=Date.parse(now)
  const cache=barCache({directory:dir,provider,clock:()=>clock})
  return {dir,calls,state,cache,setNow:value=>{clock=Date.parse(value)}}
}

test('only closed days are requested, split into provider-sized chunks, and reused',async t=>{
  const f=await fixture(t)
  assert.equal(closedThrough(Date.parse('2026-03-10T02:00:00Z')),'2026-03-09')
  const first=await f.cache.read({symbol:'600000.SH',start:'2026-01-01',end:'2026-03-31'})
  assert.deepEqual(first.bars.map(b=>b.date),['2026-01-05','2026-01-06','2026-03-06','2026-03-09'])
  assert.equal(first.complete,true)
  assert.ok(f.calls.every(([,a,b])=>(Date.parse(b)-Date.parse(a))/86_400_000<30))
  assert.equal(f.calls.at(-1)[2],'2026-03-09')
  const count=f.calls.length
  f.state.fail=true
  const again=await f.cache.read({symbol:'600000.SH',start:'2026-01-03',end:'2026-03-09'})
  assert.deepEqual(again.bars.map(b=>b.date),['2026-01-05','2026-01-06','2026-03-06','2026-03-09'])
  assert.equal(f.calls.length,count)
  assert.deepEqual(await readdir(join(f.dir,'fixture')),['600000.SH.json'])
})

test('a later range fetches only the missing days; a recent day without a bar is retried',async t=>{
  const f=await fixture(t,{days:['2026-03-05','2026-03-06']})
  await f.cache.read({symbol:'600000.SH',start:'2026-03-01',end:'2026-03-09'})
  // 2026-03-09 had no bar yet: it stays uncovered.
  f.calls.length=0
  f.state.days.push('2026-03-09')
  const next=await f.cache.read({symbol:'600000.SH',start:'2026-03-01',end:'2026-03-09'})
  assert.deepEqual(f.calls,[['600000.SH','2026-03-07','2026-03-09']])
  assert.equal(next.bars.at(-1).date,'2026-03-09')
  f.calls.length=0
  f.setNow('2026-03-12T02:00:00Z')
  await f.cache.read({symbol:'600000.SH',start:'2026-03-01',end:'2026-03-11'})
  assert.deepEqual(f.calls,[['600000.SH','2026-03-10','2026-03-11']])
})

test('failures, bad rows and unsupported symbols never become cached coverage',async t=>{
  const f=await fixture(t)
  f.state.fail=true
  const down=await f.cache.read({symbol:'600000.SH',start:'2026-01-01',end:'2026-01-10'})
  assert.deepEqual(down.bars,[])
  assert.equal(down.complete,false)
  f.state.fail=false
  const up=await f.cache.read({symbol:'600000.SH',start:'2026-01-01',end:'2026-01-10'})
  assert.equal(up.bars.length,2)
  assert.deepEqual(await f.cache.read({symbol:'830799.BJ',start:'2026-01-01',end:'2026-01-10'}),
    {source:'Fixture',adjustment:'unadjusted',fetched:0,bars:[],complete:false})
  assert.equal(f.calls.filter(([symbol])=>symbol==='830799.BJ').length,0)
  assert.equal(validBars([bar('2026-01-02'),bar('2026-01-02')],{start:'2026-01-01',end:'2026-01-05'}),false)
  assert.equal(validBars([{...bar('2026-01-02'),volume:1.5}],{start:'2026-01-01',end:'2026-01-05'}),false)
  assert.equal(validBars([{...bar('2026-01-02'),low:12}],{start:'2026-01-01',end:'2026-01-05'}),false)
  assert.equal(validBars([bar('2026-01-06')],{start:'2026-01-01',end:'2026-01-05'}),false)
  // A future or same-day request is clamped to yesterday.
  f.calls.length=0
  const today=await f.cache.read({symbol:'600001.SH',start:'2026-03-10',end:'2026-03-10'})
  assert.deepEqual(today,{source:'Fixture',adjustment:'unadjusted',fetched:0,bars:[],complete:true})
  assert.deepEqual(f.calls,[])
})

test('a damaged or foreign cache file is ignored and replaced',async t=>{
  const f=await fixture(t)
  await f.cache.read({symbol:'600000.SH',start:'2026-01-01',end:'2026-01-10'})
  const file=join(f.dir,'fixture','600000.SH.json')
  const saved=JSON.parse(await readFile(file,'utf8'))
  assert.equal(saved.source,'Fixture')
  assert.equal(saved.adjustment,'unadjusted')
  await writeFile(file,JSON.stringify({...saved,source:'Other',bars:[bar('2026-01-05',999)]}))
  f.calls.length=0
  const read=await f.cache.read({symbol:'600000.SH',start:'2026-01-01',end:'2026-01-10'})
  assert.equal(read.bars[0].close,10)
  assert.equal(f.calls.length,1)
})

test('bars kept under the label a source had before stay in use',async t=>{
  const f=await fixture(t)
  const range={symbol:'600000.SH',start:'2026-01-01',end:'2026-01-10'}
  await f.cache.read(range)
  f.calls.length=0
  const renamed=barCache({directory:f.dir,clock:()=>Date.parse('2026-03-10T02:00:00Z'),provider:{source:'New Name',formerSource:'Fixture',
    adjustment:'unadjusted',maxDays:30,configured:()=>true,supports:()=>true,fetch:async({symbol,start,end})=>{f.calls.push([symbol,start,end]);return null}}})
  const read=await renamed.read(range)
  assert.equal(read.source,'New Name')
  assert.equal(read.bars.length,2)
  assert.equal(f.calls.length,0)
})

test('missing ranges subtract merged coverage',()=>{
  assert.deepEqual(missingRanges([],'2026-01-01','2026-01-10'),[['2026-01-01','2026-01-10']])
  assert.deepEqual(missingRanges([['2026-01-03','2026-01-04'],['2026-01-05','2026-01-06']],'2026-01-01','2026-01-10'),
    [['2026-01-01','2026-01-02'],['2026-01-07','2026-01-10']])
  assert.deepEqual(missingRanges([['2025-12-01','2026-02-01']],'2026-01-01','2026-01-10'),[])
})

test('a sameDay provider may cache today only after 16:00 Shanghai',async t=>{
  assert.equal(closedThrough(Date.parse('2026-03-10T07:30:00Z'),{sameDay:true}),'2026-03-09')
  assert.equal(closedThrough(Date.parse('2026-03-10T08:00:00Z'),{sameDay:true}),'2026-03-10')
  assert.equal(closedThrough(Date.parse('2026-03-10T08:00:00Z')),'2026-03-09')
  const f=await fixture(t,{now:'2026-03-10T08:05:00Z',days:['2026-03-09','2026-03-10'],extra:{sameDay:true}})
  const read=await f.cache.read({symbol:'600000.SH',start:'2026-03-09',end:'2026-03-10'})
  assert.deepEqual(read.bars.map(b=>b.date),['2026-03-09','2026-03-10'])
  assert.equal(read.fetched,2)
})

