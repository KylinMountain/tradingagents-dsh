import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { autoEvidence } from '../../src/host/auto-evidence.mjs'
import { barCache } from '../../src/host/bar-cache.mjs'
import { cloudBarProvider, cloudClient, cloudEvidence } from '../../src/host/cloud.mjs'
import { createDataStore } from '../../src/host/research-host.mjs'
import { createWatchAuto, dueDay, retryMinutes } from '../../src/host/watch-auto.mjs'
import { createWatchlist } from '../../src/host/watchlist.mjs'

const at=text=>Date.parse(text.replace(' ','T')+':00+08:00')
const symbols=['600519.SH','000858.SZ','300750.SZ']
const names={'600519.SH':'贵州茅台','000858.SZ':'五粮液','300750.SZ':'宁德时代'}
const weekday=day=>![0,6].includes(new Date(day+'T00:00:00Z').getUTCDay())
const isoDay=ms=>new Date(ms+8*3_600_000).toISOString().slice(0,10)

// The Host's own modules over a fake network and clock: the client, the evidence and bar caches, the data store and the
// list are the real ones. 2026-03-02 is a Monday. The service has a close from 16:05 of each session.
async function fixture(t,{watched=symbols,studied=symbols,holidays=[],on='2026-03-02 09:00',dir}={}) {
  if(!dir){
    dir=await mkdtemp(join(tmpdir(),'watch-auto-'))
    t.after(()=>rm(dir,{recursive:true,force:true}))
    await writeFile(join(dir,'watchlist.json'),JSON.stringify({version:1,items:watched.map(symbol=>({symbol,name:names[symbol],addedAt:'2026-01-01T00:00:00.000Z'}))}))
  }
  // asked: the stock of each gathering that reached the network; paths: every request that takes a unit.
  const f={dir,now:at(on),asked:[],paths:[],sessions:0,notices:{},down:false,fail:new Set(),absent:new Set(),studied:[...studied]}
  const clock=()=>f.now
  const session=day=>weekday(day)&&!holidays.includes(day)
  const newest=now=>{for(let ms=now;;ms-=86_400_000){const day=isoDay(ms);if(session(day)&&now>=at(day+' 16:05'))return day}}
  let last
  async function network(url,{signal}={}) {
    const {pathname:path,searchParams:query}=new URL(url), symbol=query.get('ts_code')
    const answer=(status,body)=>new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json'}})
    const table=rows=>rows.length?answer(200,{code:0,data:{fields:Object.keys(rows[0]),items:rows.map(Object.values)}}):answer(404,{code:'NO_DATA'})
    // The day's list begins with its session and stays until midnight.
    if(path==='/v1/movers'){
      const day=isoDay(f.now)
      f.moversRead=(f.moversRead??0)+1
      if(f.moversDown?.())return answer(503,{code:'UPSTREAM_DOWN'})
      return session(day)&&f.now>=at(day+' 09:31')?table([{trade_time:day+'T10:03:00+08:00',ts_code:'600001.SH',name:'甲股份',kind:'limit_up',price:10,pct_chg:10}]):answer(404,{code:'NO_DATA'})
    }
    if(!symbol)return answer(404,{code:'NOT_ENABLED'})
    if(last!==symbol+f.now){last=symbol+f.now;f.asked.push(symbol)}
    f.paths.push(symbol+' '+path)
    await f.during?.(symbol,path)
    signal?.throwIfAborted()
    if(f.down)throw TypeError('fetch failed')
    if(f.refuseFrom&&f.asked.length>=f.refuseFrom)return answer(429,{code:'QUOTA_EXHAUSTED',period:'day',scope:'device'})
    if(f.fail.has(path))return answer(503,{code:'UPSTREAM_DOWN'})
    if(f.absent.has(path))return answer(404,{code:'NOT_ENABLED'})
    if(path==='/v1/anns')return table((f.notices[symbol]??[]).filter(row=>f.now>=(row.from??0)).map(({id,date})=>({ts_code:symbol,ann_date:date.replaceAll('-',''),title:'公告'+id,url:'https://example.com/'+id})))
    if(path==='/v1/daily'){
      const end=newest(f.now), rows=[]
      for(let ms=at('2026-02-02 12:00');isoDay(ms)<=end;ms+=86_400_000){const day=isoDay(ms)
        if(session(day)&&day.replaceAll('-','')>=query.get('start_date')&&day.replaceAll('-','')<=query.get('end_date'))
          rows.push({ts_code:symbol,trade_date:day.replaceAll('-',''),open:10,high:10,low:10,close:10,vol:100,pre_close:10})}
      return table(rows)
    }
    return table([])
  }
  f.make=()=>{
    const cloud=cloudClient({url:'http://127.0.0.1:1',directory:dir,fetch:network,clock})
    const data=createDataStore({dataDirectory:dir},barCache({directory:join(dir,'bars'),provider:cloudBarProvider(cloud),clock}),
      {clock,cloud,evidence:autoEvidence({directory:dir,source:cloudEvidence(cloud),clock})})
    const watchlist=createWatchlist({directory:dir,clock,resolve:async()=>[],
      history:async()=>f.studied.map(symbol=>({runId:'ta-'+symbol+(f.again??''),symbol,status:'completed'})),
      read:async()=>({asOf:'2026-02-27',evidence:[]}),
      chart:(input,signal)=>data.recentChart(input,signal),evidence:(input,signal)=>data.autoEvidence(input,signal),cloudStatus:()=>data.cloudStatus()})
    const auto=createWatchAuto({directory:dir,clock,watchlist,lastSession:async signal=>{f.sessions++;return f.market?f.market(signal):newest(f.now)},
      traded:async signal=>(await data.movers(signal)).length>0})
    return {watchlist,auto,evidence:data.autoEvidence}
  }
  Object.assign(f,f.make())
  f.restart=()=>Object.assign(f,f.make())
  f.at=async(text,signal)=>{f.now=at(text);await f.auto.tick(signal)}
  f.evening=async day=>{for(let minute=0;minute<7.5*60;minute+=5){f.now=at(day+' 16:15')+minute*60_000;await f.auto.tick()}}
  f.turn=enabled=>f.auto.change({action:'watch_auto',enabled})
  f.byHand=symbol=>f.watchlist.change({action:'watch_check',symbol})
  f.state=async()=>(await f.auto.view()).auto
  f.run=async()=>(await f.state()).run
  f.news=async()=>((await f.state()).news?.stocks??[]).map(row=>row.name+' '+row.count)
  f.seen=async()=>f.auto.change({action:'watch_auto_seen',at:(await f.state()).news.at})
  f.row=async symbol=>(await f.watchlist.view()).watchlist.items.find(item=>item.symbol===symbol)
  return f
}
const notice=(id,date='2026-03-02',from)=>({id,date,...(from?{from:at(from)}:{})})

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
  assert.deepEqual(await f.run(),{day:'2026-03-02',at:'2026-03-02T08:15:00.000Z',done:true,total:3,checked:3})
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
  await f.evening('2026-03-09')
  assert.equal(f.asked.length,3)
  assert.equal(f.sessions,1+retryMinutes.length+1)
  assert.deepEqual([(await f.run()).day,(await f.run()).code],['2026-03-09','WATCH_NO_SESSION'],'a day with no sign of trading is recorded as one')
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
  f.notices={'600519.SH':[notice('A')]}
  f.refuseFrom=2
  await f.at('2026-03-02 16:15')
  assert.deepEqual(f.asked,symbols.slice(0,2),'the third stock is not tried')
  assert.deepEqual(await f.run(),{day:'2026-03-02',at:'2026-03-02T08:15:00.000Z',done:true,total:3,checked:1,code:'CLOUD_QUOTA_EXHAUSTED'})
  assert.deepEqual(await f.news(),['贵州茅台 1'])
  // The stock's own row says it as after a check by hand.
  assert.equal((await f.row('000858.SZ')).check.code,'CLOUD_QUOTA_EXHAUSTED')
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
  f.notices={'600519.SH':[notice('A')],'300750.SZ':[notice('B')]}
  const stop=new AbortController()
  f.during=symbol=>{if(symbol==='000858.SZ')stop.abort()}
  await f.at('2026-03-02 16:15',stop.signal)
  assert.deepEqual(f.asked,symbols.slice(0,2))
  const half=await f.run()
  assert.deepEqual([half.done,half.checked],[false,1])
  assert.equal((await f.row('000858.SZ')).check,null,'a check broken off says nothing of the stock')
  f.during=undefined;f.restart()
  await f.at('2026-03-02 16:40')
  assert.deepEqual(f.asked,[symbols[0],symbols[1],symbols[1],symbols[2]])
  const run=await f.run()
  assert.deepEqual([run.done,run.checked,await f.news()],[true,3,['贵州茅台 1','宁德时代 1']])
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
  await f.evening('2026-03-03')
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

test('only what no earlier check had is news: a study weeks old does not raise the line every day',async t=>{
  const f=await fixture(t)
  await f.turn(true)
  f.notices={'600519.SH':[notice('A'),notice('B')]}
  await f.at('2026-03-02 16:15')
  assert.deepEqual(await f.news(),['贵州茅台 2'])
  await f.seen()
  await f.at('2026-03-03 16:15')
  assert.deepEqual(await f.news(),[])
  assert.equal((await f.row('600519.SH')).check.items.length,2,'the row still lists them all')
  f.notices['600519.SH'].push(notice('C','2026-03-04'))
  // A refusal in between leaves nothing in the row, and is no reason to tell of A and B again.
  f.refuseFrom=f.asked.length+1
  await f.at('2026-03-04 16:15')
  f.refuseFrom=undefined
  await f.at('2026-03-05 16:15')
  assert.deepEqual(await f.news(),['贵州茅台 1'])
  await f.seen()
  // Found by hand: the owner has read it.
  f.notices['600519.SH'].push(notice('D','2026-03-06'))
  f.now=at('2026-03-06 16:10')
  await f.byHand('600519.SH')
  await f.at('2026-03-06 16:15')
  assert.deepEqual([(await f.run()).checked,await f.news()],[3,[]])
})

test('it is the button\'s own check: the same call, and the same result in the row',async t=>{
  const byHand=await fixture(t,{watched:['600519.SH']}), byItself=await fixture(t,{watched:['600519.SH']})
  byHand.notices=byItself.notices={'600519.SH':[notice('A')]}
  byHand.now=at('2026-03-02 16:15')
  await byHand.byHand('600519.SH')
  await byItself.turn(true);await byItself.at('2026-03-02 16:15')
  const row=await byHand.row('600519.SH'), {check,...rest}=await byItself.row('600519.SH'), {auto,...same}=check
  assert.ok(row.check.items.length)
  assert.equal(auto,true)
  assert.deepEqual({...rest,check:same},row)
  // It has no other way to a stock than the list's own action.
  const calls=[], view=await byHand.watchlist.view()
  const other=createWatchAuto({directory:byItself.dir,clock:()=>at('2026-03-03 16:15'),lastSession:async()=>'2026-03-03',
    watchlist:{view:async()=>view,change:async value=>{calls.push(value);return view}}})
  await other.tick()
  assert.deepEqual(calls,[{action:'watch_check',symbol:'600519.SH'}])
})

test('what failed because the service was away is asked for again, not taken from the cache as an answer',async t=>{
  const f=await fixture(t,{watched:['600519.SH']})
  await f.turn(true)
  f.notices={'600519.SH':[notice('A')]}
  f.down=true
  await f.at('2026-03-02 16:15')
  assert.equal((await f.run()).done,false)
  f.down=false
  await f.at('2026-03-02 16:25')
  assert.deepEqual([(await f.run()).done,(await f.run()).checked,await f.news()],[true,1,['贵州茅台 1']])
  // Announcements alone fail: the rest is kept, they are asked for again, and the stock is not checked until they came.
  const g=await fixture(t,{watched:['600519.SH']})
  await g.turn(true)
  g.notices={'600519.SH':[notice('A')]};g.fail.add('/v1/anns')
  await g.at('2026-03-02 16:15')
  assert.deepEqual([(await g.run()).done,(await g.run()).checked,(await g.row('600519.SH')).check.cutOff],[false,0,['announcements']])
  g.fail.clear();g.paths.length=0
  await g.at('2026-03-02 16:25')
  assert.deepEqual(g.paths,['600519.SH /v1/anns'])
  assert.deepEqual([(await g.run()).done,await g.news()],[true,['贵州茅台 1']])
  // The plugin is reloaded in the middle of a stock: what broke off with it is no answer either.
  const h=await fixture(t,{watched:['600519.SH']}), stop=new AbortController()
  await h.turn(true)
  h.notices={'600519.SH':[notice('A')]}
  h.during=(symbol,path)=>{if(path==='/v1/fina_indicator')stop.abort()}
  await h.at('2026-03-02 16:15',stop.signal)
  h.during=undefined;h.restart()
  await h.at('2026-03-02 16:16')
  assert.deepEqual([(await h.run()).done,await h.news()],[true,['贵州茅台 1']])
})

test('a kind the service does not offer is not waited for; one that stays away ends the day as not checked',async t=>{
  const f=await fixture(t)
  await f.turn(true)
  f.absent=new Set(['/v1/news','/v1/market_context'])
  await f.at('2026-03-02 16:15')
  assert.deepEqual([(await f.run()).done,(await f.run()).checked,(await f.run()).code],[true,3,undefined])
  assert.deepEqual((await f.row('600519.SH')).check.missing,['news'])
  // News is away all evening: every stock is still tried, and what else is new is told.
  f.absent.clear();f.fail.add('/v1/news')
  f.notices={'300750.SZ':[notice('A','2026-03-03')]}
  await f.at('2026-03-03 16:15')
  assert.deepEqual([(await f.run()).done,await f.news()],[false,['宁德时代 1']])
  assert.deepEqual(new Set(f.asked.slice(-3)),new Set(symbols))
  await f.evening('2026-03-03')
  assert.deepEqual([(await f.run()).done,(await f.run()).code],[true,'CLOUD_UNAVAILABLE'])
})

test('a study too asks again for what the service could not give, and keeps what it gave',async t=>{
  const f=await fixture(t), ask={symbol:'600519.SH',asOf:'2026-03-02',chart:null}
  f.notices={'600519.SH':[notice('A','2026-03-02'),notice('B','2026-02-27')]};f.fail.add('/v1/news')
  const first=await f.evidence(ask)
  assert.deepEqual(first.cutOff,['news'])
  f.fail.clear();f.paths.length=0
  assert.equal((await f.evidence(ask)).cutOff,undefined)
  assert.deepEqual(f.paths,['600519.SH /v1/news'])
  await f.evidence(ask)
  assert.equal(f.paths.length,1)
})

test('news the owner has not seen stays through later checks, until it is opened or put away',async t=>{
  const f=await fixture(t)
  await f.turn(true)
  f.notices={'600519.SH':[notice('A')]}
  await f.at('2026-03-02 16:15')
  await f.at('2026-03-03 16:15')
  assert.deepEqual(await f.news(),['贵州茅台 1'],'a check with nothing new does not take it away')
  f.notices['600519.SH'].push(notice('B','2026-03-04'));f.notices['000858.SZ']=[notice('C','2026-03-04')]
  const old=(await f.state()).news.at
  await f.at('2026-03-04 16:15');f.restart()
  assert.deepEqual(await f.news(),['贵州茅台 2','五粮液 1'])
  // The line on screen was the older one: what came after it is still to be told.
  await f.auto.change({action:'watch_auto_seen',at:old})
  assert.deepEqual(await f.news(),['贵州茅台 1','五粮液 1'])
  // Seen in one window is seen in the other, and stays so while a run goes on there.
  const other=await fixture(t,{dir:f.dir})
  await other.seen()
  assert.deepEqual(await f.news(),[])
  await f.at('2026-03-05 16:15')
  assert.deepEqual(await f.news(),[])
  // A time to come puts nothing away in advance.
  f.notices['300750.SZ']=[notice('D','2026-03-06')]
  await f.auto.change({action:'watch_auto_seen',at:'2099-01-01T00:00:00.000Z'})
  await f.at('2026-03-06 16:15')
  assert.deepEqual(await f.news(),['宁德时代 1'])
  // Studied again, the stock has nothing new since its last study.
  f.again='-2'
  assert.deepEqual(await f.news(),[])
  assert.deepEqual(await f.auto.change({action:'watch_auto_seen',at:'soon'}),{ok:false,code:'INVALID_INPUT'})
})

test('turned off in another DSH on the same directory, a run stops and stays off',async t=>{
  const a=await fixture(t), b=await fixture(t,{dir:a.dir})
  await a.turn(true)
  a.during=async()=>{a.during=undefined;await b.turn(false)}
  await a.at('2026-03-02 16:15')
  assert.deepEqual(a.asked,[symbols[0]])
  assert.equal((await b.state()).enabled,false)
  for(const time of ['2026-03-02 16:16','2026-03-03 16:15','2026-03-04 16:15'])await a.at(time)
  assert.equal(a.asked.length,1)
  assert.equal((await a.state()).enabled,false)
})

test('turned off and on again while a stock is gathered, it waits for the next close',async t=>{
  const f=await fixture(t)
  await f.turn(true)
  f.during=async()=>{f.during=undefined;f.now+=1000;await f.turn(false);await f.turn(true)}
  await f.at('2026-03-02 16:15')
  assert.deepEqual([...new Set(f.asked)],[symbols[0]])
  const asked=f.asked.length
  await f.at('2026-03-02 16:20');await f.at('2026-03-02 19:00')
  assert.equal(f.asked.length,asked)
  await f.at('2026-03-03 16:15')
  assert.equal(f.asked.length,asked+3)
})

test('evidence from before the day\'s check time is gathered again, not taken as today\'s',async t=>{
  const f=await fixture(t,{watched:['600519.SH']})
  await f.turn(true)
  f.notices={'600519.SH':[notice('A','2026-03-02','2026-03-02 15:50')]}
  f.now=at('2026-03-02 15:30')
  await f.byHand('600519.SH')
  assert.equal((await f.row('600519.SH')).check.items.length,0)
  await f.at('2026-03-02 16:15')
  assert.deepEqual(await f.news(),['贵州茅台 1'])
  // What was gathered after it is not asked for twice.
  const g=await fixture(t,{watched:['600519.SH']})
  await g.turn(true)
  g.now=at('2026-03-02 16:16')
  await g.byHand('600519.SH')
  g.paths.length=0
  await g.at('2026-03-02 16:20')
  assert.deepEqual([g.paths,(await g.run()).checked],[[],1])
})

test('refused while it gathers a stock again, it says so rather than pass off the earlier evidence',async t=>{
  const f=await fixture(t,{watched:['600519.SH','000858.SZ'],studied:['600519.SH']})
  await f.turn(true)
  f.now=at('2026-03-02 15:30');await f.byHand('600519.SH')
  // Another stock is refused a moment before, so the client is resting and asks nothing for this one.
  f.refuseFrom=1
  f.now=at('2026-03-02 16:15')-20_000;await f.byHand('000858.SZ')
  f.paths.length=0
  await f.at('2026-03-02 16:15')
  assert.deepEqual([f.paths,(await f.run()).checked,(await f.run()).code],[[],0,'CLOUD_QUOTA_EXHAUSTED'])
})

test('a session whose close never came is recorded as not checked',async t=>{
  const f=await fixture(t)
  await f.turn(true)
  await f.at('2026-03-02 16:15')
  f.market=()=>'2026-03-02'
  await f.evening('2026-03-03')
  assert.deepEqual([(await f.run()).day,(await f.run()).done,(await f.run()).code],['2026-03-03',true,'WATCH_NO_CLOSE'])
  assert.equal(f.asked.length,3)
  assert.equal(f.moversRead,1,'a day once known to be a session is not asked about again')
  // The close came in the night after all; the next day is a day like any other.
  f.market=undefined
  await f.at('2026-03-04 16:15')
  assert.deepEqual([(await f.run()).day,(await f.run()).code],['2026-03-04',undefined])
})

test('an app opened in the evening tells a holiday from a session whose close is missing',async t=>{
  const evening=async over=>{
    const f=await fixture(t,over)
    await f.turn(true)
    await f.at('2026-03-02 16:15')
    f.market=()=>'2026-03-02'
    f.restart()
    for(let minute=0;minute<5*60-5;minute+=5){f.now=at('2026-03-03 19:00')+minute*60_000;await f.auto.tick()}
    return f
  }
  const holiday=await evening({holidays:['2026-03-03']})
  assert.deepEqual([(await holiday.run()).day,(await holiday.run()).code,await holiday.news()],['2026-03-03','WATCH_NO_SESSION',[]])
  assert.equal((await (await evening()).run()).code,'WATCH_NO_CLOSE')
})

test('a sign of trading that could not be read once is asked for again; never read, nothing is claimed',async t=>{
  for(const [down,code] of [[reads=>reads<3,'WATCH_NO_CLOSE'],[()=>true,'WATCH_NO_SESSION']]){
    const f=await fixture(t)
    await f.turn(true)
    await f.at('2026-03-02 16:15')
    f.market=()=>'2026-03-02'
    f.moversDown=()=>down(f.moversRead)
    await f.evening('2026-03-03')
    assert.equal((await f.run()).code,code)
  }
})

test('a finding survives the plugin ending between the row and the run being kept',async t=>{
  const f=await fixture(t,{watched:['600519.SH']})
  await f.turn(true)
  f.notices={'600519.SH':[notice('A')]}
  // The run's file as it was before the stock was checked, with the row already written: what a quit at that moment leaves.
  let before
  f.during=async()=>{before??=await readFile(join(f.dir,'watch-auto-run.json'),'utf8')}
  await f.at('2026-03-02 16:15')
  assert.equal((await f.row('600519.SH')).check.items.length,1)
  for(const time of ['2026-03-02 16:16','2026-03-03 16:15']){
    await writeFile(join(f.dir,'watch-auto-run.json'),before);f.restart()
    await f.at(time)
    assert.deepEqual([(await f.run()).done,await f.news()],[true,['贵州茅台 1']],time)
  }
})

test('nothing is remembered of a stock taken off the list',async t=>{
  const f=await fixture(t)
  await f.turn(true)
  f.notices={'600519.SH':[notice('A')],'000858.SZ':[notice('B')]}
  await f.at('2026-03-02 16:15')
  const kept=async()=>JSON.parse(await readFile(join(f.dir,'watch-auto-run.json'),'utf8'))
  assert.ok((await kept()).known['600519.SH'])
  await f.watchlist.change({action:'unwatch',symbol:'600519.SH'})
  assert.deepEqual(await f.news(),['五粮液 1'])
  await f.at('2026-03-03 16:15')
  const {known,news}=await kept()
  assert.deepEqual([Object.keys(known).sort(),news.map(row=>row.symbol)],[symbols.slice(1).sort(),['000858.SZ']])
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
  const {running,run}=await f.state()
  assert.deepEqual([running,run.done,run.total,run.checked],[false,true,2,2])
  assert.equal(JSON.parse(await readFile(join(f.dir,'watch-auto-run.json'),'utf8')).settled,'2026-03-02')
})

test('it starts looking only after a while, and its timers end with the plugin',async t=>{
  t.mock.timers.enable({apis:['setTimeout','setInterval']})
  // The timers alone, seen the moment they fire: nothing here waits for a file.
  const looks=[], stop=createWatchAuto({}).start({look:signal=>{looks.push(signal)}})
  t.mock.timers.tick(44_999)
  assert.equal(looks.length,0)
  t.mock.timers.tick(1)
  assert.equal(looks.length,1)
  t.mock.timers.tick(15_000+60_000)
  assert.equal(looks.length,3)
  assert.ok(looks.every(signal=>!signal.aborted))
  stop()
  assert.ok(looks.every(signal=>signal.aborted),'a look under way is told to stop')
  t.mock.timers.tick(600_000)
  assert.equal(looks.length,3)
  // Left to itself it looks for a check that is due. The look reads files, so it is waited for, however long they take.
  const f=await fixture(t,{studied:[]})
  await f.turn(true)
  f.now=at('2026-03-02 16:15')
  let end
  // Stopped from inside the look, which then ends without writing anything behind the test's back.
  const looked=new Promise(resolve=>{f.market=async()=>{end();resolve();return '2026-03-02'}})
  end=f.auto.start()
  t.mock.timers.tick(45_000)
  await looked
})
