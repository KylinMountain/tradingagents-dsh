import assert from 'node:assert/strict'
import test from 'node:test'
import {autoAlert,autoCost,autoNotification,autoTrouble,checkedAt,createAutoClient,parseWatchAuto,type WatchAuto} from '../../src/ui/watch-auto.ts'

const fresh=[{symbol:'600519.SH',name:'贵州茅台',count:2},{symbol:'000858.SZ',name:'五粮液',count:1}]
const run={day:'2026-12-29',at:'2026-12-29T08:16:40.000Z',done:true,total:8,checked:8}
const news={at:'2026-12-29T08:16:30.000Z',stocks:fresh}
const auto=(more:object={},of:object={}):WatchAuto=>parseWatchAuto({ok:true,auto:{enabled:true,stocks:8,running:false,run:{...run,...of},news,...more}})!
const now=Date.parse('2026-12-29T20:00:00+08:00')

test('the Host\'s state is read as far as it is well formed',()=>{
  assert.deepEqual(auto(),{enabled:true,stocks:8,running:false,run,news})
  assert.deepEqual(parseWatchAuto({auto:{enabled:false}}),{enabled:false,stocks:0,running:false})
  assert.deepEqual(auto({news:{...news,stocks:[fresh[0],{symbol:'x',name:'y'},null]}}).news!.stocks,[fresh[0]])
  for(const none of [{...news,stocks:[]},{...news,at:'x'},null])assert.equal(auto({news:none}).news,undefined)
  for(const raw of [null,{},{auto:{}},{auto:{enabled:'yes'}}])assert.equal(parseWatchAuto(raw),null)
  assert.equal(auto({run:{day:'x'}}).run,undefined)
})

test('news raises one line, for as long as the Host says it is unseen',()=>{
  assert.equal(autoAlert(auto()),'自选股有 2 只出了新资料')
  assert.equal(autoAlert(auto({news:undefined})),null)
  assert.equal(autoAlert(undefined),null)
})

test('the system is told once for a check that found something, with names and counts',()=>{
  assert.deepEqual(autoNotification(auto(),''),{at:news.at,title:'自选股有 2 只出了新资料',body:'贵州茅台 2 条、五粮液 1 条'})
  // The next day's check found nothing more: the line stays, and the system is not told again.
  assert.equal(autoNotification(auto({},{day:'2026-12-30'}),news.at),null)
  assert.ok(autoNotification(auto({news:{...news,at:'2026-12-30T08:16:30.000Z'}}),news.at))
  assert.equal(autoNotification(auto({},{done:false}),''),null,'a check with stocks still to come waits')
  const many=Array.from({length:5},(_,i)=>({symbol:'60000'+i+'.SH',name:'名'+i,count:1}))
  assert.equal(autoNotification(auto({news:{...news,stocks:many}}),'')!.body,'名0 1 条、名1 1 条、名2 1 条等 5 只')
})

test('the switch says when it checks and what that takes; a check that stopped short says why',()=>{
  assert.equal(autoCost(8),'每个交易日 16:15，占 8 个研究额度')
  assert.equal(autoCost(0),'每个交易日 16:15，每只研究过的股票占一个研究额度')
  assert.equal(autoTrouble(auto(),now),null)
  assert.equal(autoTrouble(auto({},{checked:2,code:'CLOUD_QUOTA_EXHAUSTED'}),now),'今天 16:16 自动检查了 2 / 8 只，研究额度用完了')
  assert.equal(autoTrouble(auto({},{checked:0,total:0,code:'CLOUD_UNAVAILABLE'}),now+86_400_000),'12-29 16:16 没能自动检查，数据服务暂时不可用')
  assert.equal(autoTrouble(auto({},{day:'2026-12-29',checked:0,total:0,code:'WATCH_NO_CLOSE'}),now),'12-29 没有收盘数据，没有自动检查')
  assert.equal(autoTrouble(auto({},{checked:0,total:0,code:'WATCH_NO_SESSION'}),now),null,'a holiday is no trouble')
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
  await client.seen(news.at)
  assert.deepEqual(calls.map(([url,options])=>[url,options?.method,options?.body]),[['/api/tradingagents/data?watchAuto=1',undefined,undefined],
    ['/api/tradingagents/data','POST','{"action":"watch_auto","enabled":false}'],
    ['/api/tradingagents/data','POST','{"action":"watch_auto_seen","at":"'+news.at+'"}']])
  reply={ok:false,code:'DATA_NOT_CONFIGURED'};status=422
  await assert.rejects(client.read())
  reply={};status=200
  await assert.rejects(client.turn(true),/未确认/)
})
