import assert from 'node:assert/strict'
import test from 'node:test'
import {autoAlert,autoCost,autoNotification,autoTrouble,checkedAt,createAutoClient,parseWatchAuto,type WatchAuto} from '../../src/ui/watch-auto.ts'

const fresh=[{symbol:'600519.SH',name:'贵州茅台',count:2},{symbol:'000858.SZ',name:'五粮液',count:1}]
const run={day:'2026-12-29',at:'2026-12-29T08:16:40.000Z',done:true,total:8,checked:8,fresh}
const auto=(more:object={},of:object={}):WatchAuto=>parseWatchAuto({ok:true,auto:{enabled:true,stocks:8,running:false,run:{...run,...of},...more}})!
const now=Date.parse('2026-12-29T20:00:00+08:00')

test('the Host\'s state is read as far as it is well formed',()=>{
  assert.deepEqual(auto(),{enabled:true,stocks:8,running:false,run})
  assert.deepEqual(parseWatchAuto({auto:{enabled:false}}),{enabled:false,stocks:0,running:false})
  assert.deepEqual(auto({},{fresh:[fresh[0],{symbol:'x',name:'y'},null]}).run!.fresh,[fresh[0]])
  for(const raw of [null,{},{auto:{}},{auto:{enabled:'yes'}}])assert.equal(parseWatchAuto(raw),null)
  assert.equal(auto({run:{day:'x'}}).run,undefined)
})

test('news raises one line, until it is put away; more of it raises the line again',()=>{
  const alert=autoAlert(auto(),'')!
  assert.equal(alert.text,'自选股有 2 只出了新资料')
  assert.equal(autoAlert(auto(),alert.mark),null)
  assert.ok(autoAlert(auto({},{fresh:[...fresh,{symbol:'300750.SZ',name:'宁德时代',count:1}]}),alert.mark))
  assert.ok(autoAlert(auto({},{day:'2026-12-30'}),alert.mark))
  // Nothing new, a check still going on, and no check at all say nothing.
  assert.equal(autoAlert(auto({},{fresh:[]}),''),null)
  assert.equal(autoAlert(auto({running:true}),''),null)
  assert.equal(autoAlert(undefined,''),null)
})

test('the system is told once for a day\'s check, with names and counts',()=>{
  assert.deepEqual(autoNotification(auto(),'',''),{day:'2026-12-29',title:'自选股有 2 只出了新资料',body:'贵州茅台 2 条、五粮液 1 条'})
  assert.equal(autoNotification(auto(),'','2026-12-29'),null)
  assert.ok(autoNotification(auto(),'','2026-12-28'))
  assert.equal(autoNotification(auto({},{done:false}),'',''),null,'a check with stocks still to come waits')
  assert.equal(autoNotification(auto(),autoAlert(auto(),'')!.mark,''),null,'what the owner has seen is no news')
  const many=Array.from({length:5},(_,i)=>({symbol:'60000'+i+'.SH',name:'名'+i,count:1}))
  assert.equal(autoNotification(auto({},{fresh:many}),'','')!.body,'名0 1 条、名1 1 条、名2 1 条等 5 只')
})

test('the switch says when it checks and what that takes; a check that stopped short says why',()=>{
  assert.equal(autoCost(8),'每个交易日 16:15，占 8 个研究额度')
  assert.equal(autoCost(0),'每个交易日 16:15，每只研究过的股票占一个研究额度')
  assert.equal(autoTrouble(auto(),now),null)
  assert.equal(autoTrouble(auto({},{checked:2,code:'CLOUD_QUOTA_EXHAUSTED'}),now),'今天 16:16 自动检查了 2 / 8 只，研究额度用完了')
  assert.equal(autoTrouble(auto({},{checked:0,total:0,code:'CLOUD_UNAVAILABLE'}),now+86_400_000),'12-29 16:16 没能自动检查，数据服务暂时不可用')
  assert.equal(autoTrouble(auto({},{done:false,code:'CLOUD_UNAVAILABLE'}),now),null)
  assert.equal(autoTrouble(auto({enabled:false},{code:'CLOUD_QUOTA_EXHAUSTED'}),now),null)
  // Beijing's day, wherever the computer is.
  assert.equal(checkedAt('2026-12-28T16:30:00.000Z',now),'今天 00:30')
  assert.equal(checkedAt('2026-12-28T15:30:00.000Z',now),'12-28 23:30')
})

test('the panel reads the state and turns the check on; a refusal is an error',async()=>{
  const calls:[string,RequestInit|undefined][]=[]
  let reply:object={ok:true,auto:{enabled:true,stocks:1,running:false}}, status=200
  const client=createAutoClient((async(url:string,options?:RequestInit)=>{calls.push([url,options]);return new Response(JSON.stringify(reply),{status})}) as typeof fetch)
  assert.equal((await client.read()).enabled,true)
  await client.turn(false)
  assert.deepEqual(calls.map(([url,options])=>[url,options?.method,options?.body]),[['/api/tradingagents/data?watchAuto=1',undefined,undefined],
    ['/api/tradingagents/data','POST','{"action":"watch_auto","enabled":false}']])
  reply={ok:false,code:'DATA_NOT_CONFIGURED'};status=422
  await assert.rejects(client.read())
  reply={};status=200
  await assert.rejects(client.turn(true),/未确认/)
})
