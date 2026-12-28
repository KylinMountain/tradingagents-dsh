import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { createWatchAuto, dueDay, retryMinutes } from '../../src/host/watch-auto.mjs'
import { createWatchlist } from '../../src/host/watchlist.mjs'

const at=text=>Date.parse(text.replace(' ','T')+':00+08:00')
const symbols=['600519.SH','000858.SZ','300750.SZ']
const names={'600519.SH':'贵州茅台','000858.SZ':'五粮液','300750.SZ':'宁德时代'}
const notice=(id,publishedOn='2026-03-06')=>({id:'notice-'+id,publishedOn,summary:'公告（'+publishedOn+'）：'+id})

// 2026-03-02 is a Monday. The service has a close from 16:05 of each session.
async function fixture(t,{watched=symbols,studied=symbols,holidays=[],on='2026-03-02 09:00'}={}) {
  const dir=await mkdtemp(join(tmpdir(),'watch-auto-'))
  t.after(()=>rm(dir,{recursive:true,force:true}))
  const f={dir,now:at(on),asked:[],sessions:0,items:{},cloud:undefined,down:false,market:undefined}
  const clock=()=>f.now
  const sessionBy=now=>{
    for(let ms=now;;ms-=86_400_000){
      const day=new Date(ms+8*3_600_000).toISOString().slice(0,10), weekday=new Date(day+'T00:00:00Z').getUTCDay()
      if(![0,6].includes(weekday)&&!holidays.includes(day)&&now>=at(day+' 16:05'))return day
    }
  }
  f.make=()=>{
    const watchlist=createWatchlist({directory:dir,clock,resolve:async()=>[],
      history:async()=>studied.map(symbol=>({runId:'ta-'+symbol,symbol,status:'completed'})),
      read:async()=>({asOf:'2026-02-27',evidence:[]}),
      chart:async()=>null,
      evidence:async({symbol},signal)=>{
        f.asked.push(symbol)
        await f.during?.(symbol,signal)
        if(f.refuseFrom&&f.asked.length>=f.refuseFrom){f.cloud={state:'error',code:'CLOUD_QUOTA_EXHAUSTED',at:new Date(f.now).toISOString()};return undefined}
        if(f.down){f.cloud={state:'error',code:'CLOUD_UNAVAILABLE',at:new Date(f.now).toISOString()};return undefined}
        f.cloud={state:'ok'}
        return {items:[{id:'market-x',summary:'日线'},...(f.items[symbol]??[])]}
      },cloudStatus:()=>f.cloud})
    const auto=createWatchAuto({directory:dir,clock,watchlist,lastSession:async signal=>{f.sessions++;return f.market?f.market(signal):sessionBy(f.now)}})
    return {watchlist,auto}
  }
  Object.assign(f,f.make())
  await writeFile(join(dir,'watchlist.json'),JSON.stringify({version:1,items:watched.map(symbol=>({symbol,name:names[symbol],addedAt:'2026-01-01T00:00:00.000Z'}))}))
  f.restart=()=>Object.assign(f,f.make())
  f.at=async(text,signal)=>{f.now=at(text);await f.auto.tick(signal)}
  f.turn=enabled=>f.auto.change({action:'watch_auto',enabled})
  f.run=async()=>(await f.auto.view()).auto.run
  return f
}

test('the day due is the newest weekday whose check time has passed',()=>{
  for(const [now,day] of [['2026-03-02 16:14','2026-02-27'],['2026-03-02 16:15','2026-03-02'],['2026-03-03 09:00','2026-03-02'],['2026-03-07 12:00','2026-03-06'],['2026-03-08 23:00','2026-03-06'],['2026-03-09 10:00','2026-03-06']])
    assert.equal(dueDay(at(now)),day,now)
})

test('it is off until the owner turns it on, and then begins with the next close',async t=>{
  const f=await fixture(t)
  assert.deepEqual(await f.auto.view(),{ok:true,auto:{enabled:false,stocks:3,running:false}})
  await f.at('2026-03-02 16:20')
  assert.deepEqual([f.asked,f.sessions],[[],0],'off, it asks nothing at all')
  // Turned on in the evening, it does not spend the evening's allowance on a close that is past.
  assert.equal((await f.turn(true)).auto.enabled,true)
  await f.at('2026-03-02 20:00')
  assert.deepEqual([f.asked,f.sessions],[[],0])
  await f.at('2026-03-03 16:20')
  assert.deepEqual(f.asked,symbols)
  // Turned off, it stays off, over a restart too.
  await f.turn(false);f.restart()
  await f.at('2026-03-04 16:20')
  assert.equal(f.asked.length,3)
  assert.equal((await f.auto.view()).auto.enabled,false)
  for(const bad of [{action:'watch_auto'},{action:'watch_auto',enabled:1},{action:'watch_auto',enabled:true,stock:'x'},null])
    assert.deepEqual(await f.auto.change(bad),{ok:false,code:'INVALID_INPUT'})
  // A damaged file is off, not on.
  await writeFile(join(f.dir,'watch-auto.json'),'{not json')
  assert.equal((await f.auto.view()).auto.enabled,false)
  assert.deepEqual(await createWatchAuto({}).view(),{ok:false,code:'DATA_NOT_CONFIGURED'})
})

test('a trading day is checked once after 16:15, and never twice, over a restart too',async t=>{
  const f=await fixture(t)
  await f.turn(true)
  await f.at('2026-03-02 16:14')
  assert.deepEqual([f.asked,f.sessions],[[],0])
  await f.at('2026-03-02 16:15')
  assert.deepEqual(f.asked,symbols)
  assert.deepEqual(await f.run(),{day:'2026-03-02',at:'2026-03-02T08:15:00.000Z',done:true,total:3,checked:3,fresh:[]})
  await f.at('2026-03-02 16:16');f.restart();await f.at('2026-03-02 22:00');await f.at('2026-03-03 16:14')
  assert.equal(f.asked.length,3)
  await f.at('2026-03-03 16:15')
  assert.equal(f.asked.length,6)
})

test('only studied stocks are checked: the others have nothing to be compared with',async t=>{
  const f=await fixture(t,{studied:['000858.SZ']})
  await f.turn(true)
  assert.equal((await f.auto.view()).auto.stocks,1)
  await f.at('2026-03-02 16:15')
  assert.deepEqual(f.asked,['000858.SZ'])
})

test('a weekend and a holiday are not checked',async t=>{
  const f=await fixture(t,{on:'2026-03-06 09:00',holidays:['2026-03-09']})
  await f.turn(true)
  await f.at('2026-03-06 16:15')
  assert.equal(f.asked.length,3)
  for(const time of ['2026-03-07 16:15','2026-03-08 16:15'])await f.at(time)
  assert.deepEqual([f.asked.length,f.sessions],[3,1],'nothing is even asked at a weekend')
  // A weekday without a session looks like a close that is late: it is waited for, then let go.
  for(let minute=0;minute<8*60;minute+=5)await f.at('2026-03-09 '+new Date(at('2026-03-09 16:15')+minute*60_000+8*3_600_000).toISOString().slice(11,16))
  assert.equal(f.asked.length,3)
  assert.equal(f.sessions,1+retryMinutes.length+1)
  assert.equal((await f.run()).day,'2026-03-06','the last check stands')
  await f.at('2026-03-10 16:15')
  assert.equal(f.asked.length,6)
})

test('a close that comes in late is checked the same day',async t=>{
  const f=await fixture(t)
  await f.turn(true)
  f.market=()=>'2026-02-27'
  await f.at('2026-03-02 16:15');await f.at('2026-03-02 16:24')
  assert.deepEqual([f.asked.length,f.sessions],[0,1])
  f.market=undefined
  await f.at('2026-03-02 16:25')
  assert.equal(f.asked.length,3)
})

test('a missed check is made up for once at the next start, for the latest session only',async t=>{
  const f=await fixture(t)
  await f.turn(true)
  // The computer was off from Monday to Saturday.
  f.restart()
  await f.at('2026-03-07 11:00')
  assert.equal(f.asked.length,3)
  assert.equal((await f.run()).day,'2026-03-06')
  await f.at('2026-03-07 11:01');f.restart();await f.at('2026-03-08 20:00');await f.at('2026-03-09 09:00')
  assert.equal(f.asked.length,3)
  // A start between today's close and 16:15 leaves yesterday alone: today's check is minutes away.
  const g=await fixture(t)
  await g.turn(true)
  await g.at('2026-03-03 16:10')
  assert.equal(g.asked.length,0)
  await g.at('2026-03-03 16:15')
  assert.equal((await g.run()).day,'2026-03-03')
  assert.equal(g.asked.length,3)
  // After a holiday the session before it is the latest.
  const h=await fixture(t,{holidays:['2026-03-03']})
  await h.turn(true)
  await h.at('2026-03-04 09:00')
  assert.equal((await h.run()).day,'2026-03-02')
  await h.at('2026-03-04 09:01')
  assert.equal(h.asked.length,3)
})

test('a refusal for the allowance ends the day: it is recorded, and nothing more is asked',async t=>{
  const f=await fixture(t)
  await f.turn(true)
  f.items={'600519.SH':[notice('A')]}
  f.refuseFrom=2
  await f.at('2026-03-02 16:15')
  assert.deepEqual(f.asked,symbols.slice(0,2),'the third stock is not tried')
  assert.deepEqual(await f.run(),{day:'2026-03-02',at:'2026-03-02T08:15:00.000Z',done:true,total:3,checked:1,
    fresh:[{symbol:'600519.SH',name:'贵州茅台',count:1}],code:'CLOUD_QUOTA_EXHAUSTED'})
  // The stock's own row says it as after a check by hand.
  assert.equal((await f.watchlist.view()).watchlist.items[1].check.code,'CLOUD_QUOTA_EXHAUSTED')
  f.refuseFrom=undefined
  await f.at('2026-03-02 16:30');f.restart();await f.at('2026-03-02 23:00');await f.at('2026-03-03 09:00')
  assert.equal(f.asked.length,2)
  await f.at('2026-03-03 16:15')
  assert.equal(f.asked.length,5)
  assert.equal((await f.run()).code,undefined)
})

test('a run broken off goes on with the stocks not yet checked',async t=>{
  const f=await fixture(t)
  await f.turn(true)
  f.items={'600519.SH':[notice('A')],'300750.SZ':[notice('B')]}
  const stop=new AbortController()
  f.during=symbol=>{if(symbol==='000858.SZ')stop.abort()}
  await f.at('2026-03-02 16:15',stop.signal)
  assert.deepEqual(f.asked,symbols.slice(0,2))
  const half=await f.run()
  assert.deepEqual([half.done,half.checked],[false,1])
  assert.equal((await f.watchlist.view()).watchlist.items[1].check,null,'a check broken off says nothing of the stock')
  f.during=undefined;f.restart()
  await f.at('2026-03-02 16:40')
  assert.deepEqual(f.asked,[symbols[0],symbols[1],symbols[1],symbols[2]])
  const run=await f.run()
  assert.deepEqual([run.done,run.checked,run.fresh.map(row=>row.name)],[true,3,['贵州茅台','宁德时代']])
})

test('turned off while it runs, it stops after the stock in hand',async t=>{
  const f=await fixture(t)
  await f.turn(true)
  f.during=async symbol=>{if(symbol===symbols[0])await f.turn(false)}
  await f.at('2026-03-02 16:15')
  assert.deepEqual(f.asked,[symbols[0]])
  assert.equal((await f.auto.view()).auto.enabled,false)
})

test('a service out of reach is tried again later the same day, so many times',async t=>{
  const f=await fixture(t)
  await f.turn(true)
  f.down=true
  await f.at('2026-03-02 16:15')
  assert.equal(f.asked.length,2,'two failures in a row are enough to know')
  await f.at('2026-03-02 16:16')
  assert.equal(f.asked.length,2)
  f.down=false
  await f.at('2026-03-02 16:25')
  assert.equal(f.asked.length,5)
  assert.deepEqual(f.asked.slice(2),['300750.SZ','600519.SH','000858.SZ'],'those that failed go last')
  assert.equal((await f.run()).done,true)
  // Never back: the day is let go, and says so.
  f.down=true
  for(let minute=0;minute<8*60;minute+=5)await f.at('2026-03-03 '+new Date(at('2026-03-03 16:15')+minute*60_000+8*3_600_000).toISOString().slice(11,16))
  assert.equal(f.asked.length,5+2*(retryMinutes.length+1))
  const run=await f.run()
  assert.deepEqual([run.day,run.done,run.code],['2026-03-03',true,'CLOUD_UNAVAILABLE'])
  // The same when it cannot even say which session is the newest; a block it names ends the day at once.
  f.market=()=>{throw Object.assign(Error(),{code:'CLOUD_BLOCKED'})}
  const before=f.sessions
  await f.at('2026-03-04 16:15');await f.at('2026-03-04 18:00')
  assert.equal(f.sessions,before+1)
  assert.deepEqual([(await f.run()).day,(await f.run()).code],['2026-03-04','CLOUD_BLOCKED'])
})

test('only what no earlier check had is news: a study weeks old does not raise the flag every day',async t=>{
  const f=await fixture(t)
  await f.turn(true)
  f.items={'600519.SH':[notice('A'),notice('B')]}
  await f.at('2026-03-02 16:15')
  assert.deepEqual((await f.run()).fresh,[{symbol:'600519.SH',name:'贵州茅台',count:2}])
  await f.at('2026-03-03 16:15')
  assert.deepEqual((await f.run()).fresh,[])
  assert.equal((await f.watchlist.view()).watchlist.items[0].check.items.length,2,'the row still lists them all')
  f.items['600519.SH'].push(notice('C'))
  // A refusal in between leaves nothing in the row, and is no reason to tell of A and B again.
  f.refuseFrom=f.asked.length+1
  await f.at('2026-03-04 16:15')
  f.refuseFrom=undefined
  await f.at('2026-03-05 16:15')
  assert.deepEqual((await f.run()).fresh,[{symbol:'600519.SH',name:'贵州茅台',count:1}])
  // Found by hand after the close: the owner has seen it, and the stock is not asked about again.
  f.items['600519.SH'].push(notice('D'))
  f.now=at('2026-03-06 16:10')
  await f.watchlist.change({action:'watch_check',symbol:'600519.SH'})
  f.now=at('2026-03-06 16:15')
  await f.watchlist.change({action:'watch_check',symbol:'000858.SZ'})
  const asked=f.asked.length
  await f.auto.tick()
  assert.deepEqual(f.asked.slice(asked),['600519.SH','300750.SZ'])
  assert.deepEqual((await f.run()).fresh,[])
})

test('it is the button\'s own check: the same call, and the same result in the row',async t=>{
  const items={'600519.SH':[notice('A')]}
  const byHand=await fixture(t,{watched:['600519.SH'],on:'2026-03-02 09:00'}), byItself=await fixture(t,{watched:['600519.SH'],on:'2026-03-02 09:00'})
  byHand.items=byItself.items=items
  byHand.now=at('2026-03-02 16:15')
  await byHand.watchlist.change({action:'watch_check',symbol:'600519.SH'})
  await byItself.turn(true);await byItself.at('2026-03-02 16:15')
  const row=async f=>(await f.watchlist.view()).watchlist.items[0]
  assert.ok((await row(byHand)).check.items.length)
  assert.deepEqual(await row(byItself),await row(byHand))
  // It has no other way to a stock than the list's own action.
  const calls=[], view=await byHand.watchlist.view()
  const auto=createWatchAuto({directory:byItself.dir,clock:()=>at('2026-03-03 16:15'),lastSession:async()=>'2026-03-03',
    watchlist:{view:async()=>view,change:async value=>{calls.push(value);return view}}})
  await auto.tick()
  assert.deepEqual(calls,[{action:'watch_check',symbol:'600519.SH'}])
})

test('the list can be read while a check is gathering, and a stock removed meanwhile stays removed',async t=>{
  const f=await fixture(t)
  await f.turn(true)
  let go
  const held=new Promise(resolve=>go=resolve)
  const started=new Promise(resolve=>{f.during=async()=>{f.during=undefined;resolve();await held}})
  f.now=at('2026-03-02 16:15')
  const ticking=f.auto.tick()
  await started
  assert.equal((await f.watchlist.view()).watchlist.items.length,3)
  assert.equal((await f.auto.view()).auto.running,true)
  await f.watchlist.change({action:'unwatch',symbol:'600519.SH'})
  await f.auto.tick()
  assert.equal(f.asked.length,1,'a second look does not run beside the first')
  go();await ticking
  assert.deepEqual((await f.watchlist.view()).watchlist.items.map(item=>item.symbol),symbols.slice(1))
  const {running,run}=(await f.auto.view()).auto
  assert.deepEqual([running,run.done,run.total,run.checked],[false,true,2,2])
  assert.equal(JSON.parse(await readFile(join(f.dir,'watch-auto.json'),'utf8')).settled,'2026-03-02')
})

test('it starts looking only after a while, and its timers end with the plugin',async t=>{
  t.mock.timers.enable({apis:['setTimeout','setInterval']})
  let looks=0
  const f=await fixture(t)
  const auto=createWatchAuto({directory:f.dir,watchlist:f.watchlist,clock:()=>{looks++;return f.now},lastSession:async()=>undefined})
  await f.turn(true)
  const stop=auto.start({first:45_000,every:60_000})
  const settle=async()=>{for(let i=0;i<50;i++)await new Promise(setImmediate)}
  t.mock.timers.tick(44_000);await settle()
  assert.equal(looks,0)
  t.mock.timers.tick(1_000);await settle()
  assert.ok(looks>0)
  stop();looks=0
  t.mock.timers.tick(600_000);await settle()
  assert.equal(looks,0)
})
