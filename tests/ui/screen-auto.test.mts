import assert from 'node:assert/strict'
import test from 'node:test'
import {createScreenAutoClient,newsText,parseScreenAuto,runText,screenAlert,screenNotification,type ScreenNews} from '../../src/ui/screen-auto.ts'
import {noticeText,noticeTimes,parseScreens} from '../../src/ui/screen-api.ts'

const at='2026-12-30T08:16:00.000Z'
const row=(more:Partial<ScreenNews>={}):ScreenNews=>({id:'a',name:'华为回调',at,session:'2026-12-30',total:6,entered:2,left:1,...more})
const news=(...rules:ScreenNews[])=>({runs:[],news:{at:rules.at(-1)!.at,rules}})

test('the news states the session and the counts, and nothing made of them',()=>{
  assert.deepEqual(screenNotification(news(row()),''),{at,title:'策略「华为回调」 · 12 月 30 日收盘',body:'选出 6 只，新进 2 只，离开 1 只'})
  assert.deepEqual([newsText(row({total:0,entered:0,left:3})),newsText(row({entered:undefined,left:undefined}))],['没有选出股票，新进 0 只，离开 3 只','选出 6 只'])
  assert.equal(newsText(row({total:300,entered:undefined,left:undefined,cut:true})),'选出 300 只，超过一次能列出的数量，可以收窄条件')
  assert.equal(newsText(row({older:'20 日上龙虎榜天数截至 12-29'})),'选出 6 只，新进 2 只，离开 1 只（20 日上龙虎榜天数截至 12-29）')
  assert.equal(screenNotification(news(row({late:true})),'')!.title,'策略「华为回调」 · 12 月 30 日收盘（补筛）')
})

test('rules run together are one notification, told once, and what was told before is not told again',()=>{
  const both=news(row({id:'x',name:'旧',at:'2026-12-29T08:16:00.000Z',session:'2026-12-29'}),row(),row({id:'b',name:'低换手',total:9}))
  assert.deepEqual(screenNotification(both,'2026-12-29T08:16:00.000Z'),{at,title:'2 条策略 · 12 月 30 日收盘',body:'华为回调：选出 6 只，新进 2 只，离开 1 只\n低换手：选出 9 只，新进 2 只，离开 1 只'})
  assert.equal(screenNotification(both,at),null)
  assert.equal(screenNotification(both,'')!.title,'3 条策略')
  assert.deepEqual([screenAlert(both),screenAlert(news(row())),screenAlert({runs:[]})],
    [{at,text:'3 条策略有新结果：旧、华为回调、低换手'},{at,name:'华为回调',text:'选出 6 只，新进 2 只，离开 1 只'},null])
})

test('beside the switch stands when it last ran, or why it did not',()=>{
  const now=Date.parse('2026-12-30T12:00:00Z'), run={id:'a',at,session:'2026-12-30'}
  assert.deepEqual([runText(undefined),runText(run,now),runText({...run,late:true},now)],[null,{text:'今天 16:16 已筛 12-30 收盘'},{text:'今天 16:16 补筛 12-30 收盘'}])
  assert.deepEqual(runText({id:'a',at,code:'SCREEN_NO_CLOSE'},now),{text:'今天 16:16 没等到收盘数据，没有筛',trouble:true})
  assert.deepEqual(runText({id:'a',at,session:'2026-12-29',code:'SCREEN_NO_FIGURES'},now),{text:'12-29 没有收盘数据，没有筛'})
  assert.match(runText({id:'a',at,code:'SCREEN_NO_WATCHLIST'},now)!.text,/没能筛选：自选股里没有/)
})

test('the Host\'s state is strictly read, and a run without a session or a code says nothing false',async()=>{
  const got=parseScreenAuto({auto:{runs:[{id:'a',at,session:'2026-12-30',total:6},{id:'b',at,code:'SCREEN_NO_CLOSE'},{id:'c',at},{id:7}],news:{at,rules:[row({older:'甲截至 12-29'}),{id:'x'}]}}})!
  assert.deepEqual([got.runs.map(run=>run.id),got.news!.rules],[['a','b'],[row({older:'甲截至 12-29'})]])
  assert.equal(parseScreenAuto({auto:{}}),null)
  assert.equal(parseScreenAuto({auto:{runs:[],news:{at,rules:[]}}})!.news,undefined)
  const sent:unknown[]=[], client=createScreenAutoClient(async(url,options)=>{sent.push([url,options?.body]);return new Response(JSON.stringify({ok:true,auto:{runs:[]}}))})
  await client.read();await client.seen(at)
  assert.deepEqual(sent,[['/api/tradingagents/data?screenAuto=1',undefined],['/api/tradingagents/data',JSON.stringify({action:'screen_auto_seen',at})]])
})

test('a saved rule is read with its plan and its switch, and the times offered hold the one it has',()=>{
  const rule={scope:{},where:[{field:'pb',max:1}]}
  const items=parseScreens({screens:{max:30,items:[{id:'a',name:'甲',rule,plan:{why:'跌够了'},auto:{time:'20:30',daily:true,since:at}},{id:'b',name:'乙',rule,plan:{why:7},auto:{time:'14:30'}}]}})!.items
  assert.deepEqual([items[0].plan,items[0].auto,items[1].plan,items[1].auto],[{why:'跌够了'},{time:'20:30',daily:true},undefined,undefined])
  assert.deepEqual([noticeTimes().length,noticeTimes('21:00').length,noticeTimes('20:30').at(-1)],[10,10,'20:30'])
  assert.deepEqual(['close','21:00','08:30'].map(noticeText),['收盘后','21:00','次日 08:30'])
})
