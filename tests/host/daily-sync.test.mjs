import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { createDataStore } from '../../src/host/research-host.mjs'
import { dailyRule, dueToday, nextDue, shiftDay } from '../../src/host/daily-sync.mjs'

const schedule={action:'schedule',time:'19:30',enabled:true,days:'daily',timezone:'Asia/Shanghai',scope:'market',source:'directory'}
const epoch=value=>Date.parse(value)
const date='2026-01-09'
test('Shanghai window skips restart after due and a sleep beyond the narrow window',()=>{
  const rule=dailyRule(schedule)
  const due=epoch('2026-01-12T11:30:00Z')
  const params={now:due+1000,startedAt:due-1000,savedAt:due-1000,lastDay:null}
  assert.equal(dueToday(rule,params),'2026-01-12')
  assert.equal(dueToday(rule,{...params,startedAt:due+10}),null)
  assert.equal(dueToday(rule,{...params,now:due+60_000}),null)
  assert.equal(dueToday(rule,{...params,lastDay:'2026-01-12'}),null)
  assert.equal(nextDue(rule,due+1,'2026-01-12'),'2026-01-13T11:30:00.000Z')
  assert.equal(shiftDay('2026-01-01',-1),'2025-12-31')
})
test('daily directory sync uses the most recent eligible file, awaits durable claim and never retries after a cold interruption',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'ta-schedule-test-'))
  t.after(()=>rm(dir,{recursive:true,force:true}))
  let now=epoch('2026-01-12T11:29:00Z'), calls=[], nextMode='success', clock=()=>now
  const signal=new AbortController(),catalog=join(dir,'catalog.json')
  const market={configured:()=>true,choices:async()=>['approved'],view:async()=>({latest:null}),
    list:async()=>[{asOf:'2026-01-16'},{asOf:date},{asOf:'2026-01-08'}],
    async sync(input){
      const pending=JSON.parse(await readFile(catalog,'utf8')).scheduleLastRun
      assert.equal(pending.status,'claimed')
      calls.push(input)
      if(nextMode==='abort')signal.abort()
      return {ok:true,same:nextMode==='same'}
    }}
  const store=createDataStore({dataDirectory:dir},undefined,market,{clock})
  assert.equal((await store.view()).schedule.enabled,false)
  await store.change({action:'set_directory',selection:'approved'})
  assert.equal((await store.change(schedule)).schedule.nextRun,'2026-01-12T11:30:00.000Z')
  now=epoch('2026-01-12T11:30:01Z')
  await store.tick(signal.signal);await store.tick(signal.signal)
  assert.deepEqual(calls,[{asOf:date,scope:'all',selection:'approved',symbol:undefined}])
  assert.equal((await store.view()).schedule.lastRun.status,'completed')
  assert.equal((await store.view()).schedule.lastRun.scope,'market')
  nextMode='same';now=epoch('2026-01-13T11:30:01Z')
  await store.tick(signal.signal)
  assert.equal((await store.view()).schedule.lastRun.status,'no_new_data')
  await store.change({...schedule,scope:'symbol',symbol:'600000.SH'})
  nextMode='abort';now=epoch('2026-01-14T11:30:01Z')
  await store.tick(signal.signal)
  const cold=createDataStore({dataDirectory:dir},undefined,market,{clock})
  assert.equal((await cold.view()).schedule.lastRun.status,'interrupted')
  assert.equal((await cold.view()).schedule.lastRun.symbol,'600000.SH')
  await cold.tick(new AbortController().signal)
  assert.equal(calls.length,3)
  await cold.change({...schedule,enabled:false})
  now=epoch('2026-01-15T11:30:05Z');await cold.tick(new AbortController().signal)
  assert.equal(calls.length,3)
  assert.equal((await cold.view()).schedule.nextRun,null)
  assert.equal((await cold.view()).schedule.scope,'market')
  assert.equal((await cold.view()).schedule.lastRun.scope,'symbol')
  assert.equal((await cold.view()).schedule.lastRun.symbol,'600000.SH')
})

test('market bars remain exact and readable across a new store; no per-stock research packet is generated',async t=>{
  const {mkdir}=await import('node:fs/promises')
  const {marketDirectoryPort}=await import('../../src/host/market-directory.mjs')
  const d=await mkdtemp(join(tmpdir(),'ta-scheduled-market-'))
  t.after(()=>rm(d,{recursive:true,force:true}))
  const root=join(d,'sources'),approved=join(root,'approved'),receiptDirectory=join(d,'receipts')
  await mkdir(approved,{recursive:true})
  const config={receiptDirectory}
  const makeMarket=()=>marketDirectoryPort({marketSourceDirectory:root,receiptDirectory})
  const first={date:'2026-01-08',open:10,high:12,low:9,close:11,volume:100}
  const other={...first,open:21,high:22,low:19,close:20}
  const items=[['600000.SH',first],['000001.SZ',other]].map(([symbol,bar])=>({
    symbol,chart:{symbol,asOf:date,source:'Fixture authorized directory',adjustment:'unadjusted',bars:[bar]},
  }))
  await writeFile(join(approved,'market-'+date+'.json'),JSON.stringify({asOf:date,items}))
  const store=createDataStore(config,undefined,makeMarket())
  assert.deepEqual((await store.view()).dataDirectory.choices,['approved'])
  await store.change({action:'set_directory',selection:'approved'})
  const result=await store.change({action:'sync_market',asOf:date,scope:'all'})
  assert.equal(result.marketSnapshot.coverage.symbols,2)
  assert.equal(result.snapshots.length,0)
  const cold=createDataStore(config,undefined,makeMarket())
  const chart=await cold.chart({asOf:date,symbol:'000001.SZ'})
  assert.deepEqual(chart.bars,[other])
  assert.equal(await cold.chart({asOf:'2026-01-08',symbol:'000001.SZ'}),null)
  assert.equal(await cold.packet({asOf:date,symbol:'000001.SZ'}),undefined)
  const single=await cold.change({action:'sync_market',asOf:date,scope:'single',symbol:'600000.SH'})
  assert.equal(single.marketSnapshot.coverage.symbols,1)
})

test('one-click bulk sync checks the selected directory and date, never grants evidence or widens a timer',async t=>{
  const {mkdir}=await import('node:fs/promises')
  const {marketDirectoryPort}=await import('../../src/host/market-directory.mjs')
  const receiptDirectory=await mkdtemp(join(tmpdir(),'ta-market-bulk-'))
  t.after(()=>rm(receiptDirectory,{recursive:true,force:true}))
  const source=join(receiptDirectory,'sources'),folder=join(source,'connected')
  await mkdir(folder,{recursive:true})
  const config={receiptDirectory}
  const market=marketDirectoryPort({marketSourceDirectory:source,receiptDirectory})
  const store=createDataStore(config,undefined,market,{clock:()=>epoch('2026-01-12T11:30:00Z')})
  const click={action:'sync_market',scope:'all',asOf:'latest',selection:'connected'}
  assert.equal((await store.change(click)).code,'MARKET_SELECTION_CHANGED')
  assert.equal((await store.change({action:'set_directory',selection:'connected'})).dataDirectory.latestFileDate,null)
  assert.equal((await store.change(click)).code,'MARKET_NO_DATA')
  const legacy={...schedule,scope:'symbol',symbol:'600000.SH'}
  await store.change(legacy)
  const file=(day,stocks)=>writeFile(join(folder,'market-'+day+'.json'),JSON.stringify({
    asOf:day,items:stocks.map(symbol=>({symbol,chart:{symbol,asOf:day,source:'Fixture',adjustment:'unadjusted',
      bars:[{date:day,open:10,high:12,low:9,close:11,volume:100}]}})),
  }))
  await file('2026-01-08',['000001.SZ'])
  await file(date,['000001.SZ','600000.SH'])
  await file('2026-01-15',['600000.SH'])
  assert.equal((await store.view()).dataDirectory.latestFileDate,date)
  for(const invalid of [{...click,symbol:'600000.SH'},{...click,scope:'single'},{...click,selection:'../x'},
    {action:'sync_market',asOf:'latest',scope:'all'}]){
    assert.equal((await store.change(invalid)).ok,false)
  }
  const updated=await store.change(click)
  assert.equal(updated.marketSnapshot.scope,'all')
  assert.equal(updated.marketSnapshot.asOf,date)
  assert.equal(updated.lastAttempt.marketSymbols,2)
  assert.equal(updated.lastAttempt.marketScope,'all')
  assert.equal(updated.snapshots.length,0)
  assert.equal(updated.schedule.scope,'symbol')
  assert.equal(updated.schedule.symbol,'600000.SH')
  assert.equal(updated.schedule.enabled,true)
  const unchanged=await store.change(click)
  assert.equal(unchanged.lastAttempt.status,'unchanged')
  assert.deepEqual(unchanged.marketSnapshot,updated.marketSnapshot)
  await writeFile(join(folder,'market-2026-01-12.json'),'not a valid packet')
  assert.equal((await store.change(click)).code,'MARKET_INVALID_PACKET')
  assert.deepEqual((await store.view()).marketSnapshot,updated.marketSnapshot)
  assert.equal((await store.view()).lastAttempt.status,'failed')
  await store.change({action:'set_directory',selection:null})
  assert.equal((await store.change(click)).code,'MARKET_SELECTION_CHANGED')
  assert.equal((await store.view()).marketSnapshot,null)
  assert.equal((await store.change({...click,selection:null})).code,'MARKET_NO_DATA')
})

test('evidence-only installation refuses a bulk sync, without fetching individual symbols',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'ta-market-no-source-'))
  t.after(()=>rm(dir,{recursive:true,force:true}))
  let fetched=0
  const data=createDataStore({receiptDirectory:dir,evidenceFile:join(dir,'evidence.json')},
    {configured:()=>true,fetch:async()=>{fetched++}})
  const before=await data.view()
  assert.equal(before.marketSourceConfigured,false)
  assert.equal(before.dataDirectory.latestFileDate,null)
  const result=await data.change({action:'sync_market',asOf:'latest',scope:'all',selection:null})
  assert.equal(result.code,'MARKET_NOT_CONFIGURED')
  assert.equal(fetched,0)
  assert.equal((await data.view()).latest,null)
})
