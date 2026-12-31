import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { createBook } from '../../src/host/book.mjs'
import { bookStore } from '../../src/host/book-store.mjs'
import { defaultCosts, defaultSettings } from '../../src/host/book-rules.mjs'
import { cloudClient } from '../../src/host/cloud.mjs'
import { createLicense, holdLicense } from '../../src/host/license.mjs'
import { mountResearchRoute } from '../../src/host/research-host.mjs'
import { A, B, C, at, busyWeek, fixture, rule, steady, strategy } from './book-fixture.mjs'

async function made(t,options){
  const dir=await mkdtemp(join(tmpdir(),'book-'))
  const f=fixture(dir,options)
  t.after(async()=>{f.book.close();await rm(dir,{recursive:true,force:true})})
  return f
}
const week={prices:{[A]:steady('2026-03-02',10,10),[B]:steady('2026-03-02',10,20,-0.2),[C]:steady('2026-03-02',10,5,0.05)}}
/** What an account came to, without what differs from one run to the next. */
const record=({id:_,opened:__,lists,...account})=>({...account,lists:lists.map(({recordedAt:_,...list})=>list)})

test('an evening: the list is recorded, the session marked, and what was ordered is done at the next open',async t=>{
  const f=await made(t,{...week,now:'2026-03-02 20:00',lists:{'2026-03-02':[A,B],'2026-03-03':[A,C]},ew:{'2026-03-02':-0.42,'2026-03-03':0.31}})
  assert.deepEqual(await f.book.view(),{ok:true,book:{defaults:{settings:defaultSettings,costs:defaultCosts},accounts:[]}})
  await f.open({names:2,hold:0})
  // Opened after the close: the session's list could still be acted on, and the account begins at that session with its cash.
  let account=await f.account()
  assert.deepEqual([account.strategy,account.name,account.rule,account.settings,account.costs,account.cash,account.equity,account.session],
    [strategy,'小市值',rule,{...defaultSettings,names:2,hold:0},defaultCosts,1_000_000,1_000_000,'2026-03-02'])
  assert.deepEqual(account.marks,[{session:'2026-03-02',cash:1_000_000,value:0,equity:1_000_000,ewPct:-0.42,stale:0}])
  assert.deepEqual(await f.orders(),['03-02 buy 甲 list waiting','03-02 buy 乙 list waiting'])
  assert.deepEqual(account.orders[0],{id:1,side:'buy',code:A,name:'甲',decided:'2026-03-02',reason:'list',state:'waiting',budget:500_000})
  // Looked at again the same evening, nothing more comes of it.
  await f.book.tick()
  assert.equal((await f.account()).orders.length,2)

  await f.at('2026-03-03 20:00')
  account=await f.account()
  // 500,000 buys 49,200 of A at 10.15 and 25,300 of B at 19.70.
  assert.deepEqual(await f.trades(),['03-03 buy 甲 49200 10.15','03-03 buy 乙 25300 19.7'])
  assert.deepEqual(account.trades[0],{order:1,session:'2026-03-03',side:'buy',code:A,name:'甲',price:10.15,shares:49_200,amount:499_380,commission:149.81,stamp:0,transfer:4.99,slippage:249.69,cash:500_215.51,reason:'list',decided:'2026-03-02'})
  assert.deepEqual(account.holdings.map(({code,shares,bought,held,last,traded})=>[code,shares,bought,held,last,traded]),[[A,49_200,'2026-03-03',1,10.2,true],[B,25_300,'2026-03-03',1,19.6,true]])
  assert.deepEqual([account.marks.length,account.marks[1].ewPct,account.cash,account.value,account.equity],[2,0.31,account.trades[1].cash,501_840+495_880,account.trades[1].cash+997_720])
  // The book is full, so the day's list buys nothing; each stock of each list says what became of it.
  assert.deepEqual(account.lists.map(list=>[list.session,list.late,list.stocks]),[
    ['2026-03-03',false,[{code:A,name:'甲'},{code:C,name:'丙'}]],
    ['2026-03-02',false,[{code:A,name:'甲',state:'done'},{code:B,name:'乙',state:'done'}]]])
  // The service was asked for codes and days, and nothing else of the account.
  assert.deepEqual(f.asked.at(-1),{codes:[A,B],from:'2026-03-02',to:'2026-03-03'})
  for(const asked of f.asked)assert.deepEqual(Object.keys(asked),['codes','from','to'])
  // The summary carries what a list of accounts shows, not the whole record.
  const [summary]=(await f.book.view()).book.accounts
  assert.deepEqual([Object.hasOwn(summary,'trades'),Object.hasOwn(summary,'lists'),summary.orders,summary.marks.length,summary.holdings.length],[false,false,[],2,2])
  assert.deepEqual(await f.book.read('no-such'),{ok:false,code:'BOOK_NOT_FOUND'})
})

test('a book is opened on a strategy that runs daily, one at a time, and closed it is kept',async t=>{
  const f=await made(t,{...week,now:'2026-03-02 20:00',lists:{'2026-03-02':[A]}})
  const open=more=>f.book.change({action:'book_open',strategy,...more})
  for(const bad of [{action:'book_open'},{action:'book_open',strategy:7},{action:'book_open',strategy,settings:{names:0}},{action:'book_open',strategy,extra:1},{action:'book_close'},{action:'book_close',id:'x',extra:1},{action:'book_other'}])
    assert.deepEqual(await f.book.change(bad),{ok:false,code:'INVALID_INPUT'},JSON.stringify(bad))
  assert.deepEqual(await f.book.change({action:'book_open',strategy:'other'}),{ok:false,code:'SCREEN_NOT_FOUND'})
  f.auto=false
  assert.deepEqual(await open(),{ok:false,code:'BOOK_NEEDS_DAILY'})
  f.auto=true
  const first=await open({settings:{stop:8}})
  assert.deepEqual([first.ok,first.book.accounts.length,first.book.accounts[0].id,first.book.accounts[0].settings.stop],[true,1,first.opened,8])
  assert.deepEqual(await open(),{ok:false,code:'BOOK_OPEN_ALREADY'})
  assert.deepEqual(await f.book.change({action:'book_close',id:'no-such'}),{ok:false,code:'BOOK_NOT_FOUND'})
  const closed=await f.book.change({action:'book_close',id:first.opened})
  assert.deepEqual([closed.book.accounts[0].closed,closed.book.accounts[0].closedWhy],[new Date(f.now).toISOString(),'owner'])
  assert.deepEqual(await f.book.change({action:'book_close',id:first.opened}),{ok:false,code:'BOOK_NOT_FOUND'})
  // Other settings are another book; the old one stays as it was when it was closed.
  const second=await open({settings:{trail:10}})
  await f.at('2026-03-03 20:00')
  const [old,now]=(await f.book.view()).book.accounts
  assert.deepEqual([old.id,old.marks.length,now.id,now.marks.length,now.holdings.length],[first.opened,1,second.opened,2,1])
})

test('only what could have been known: a list recorded at 09:15 of the next session buys nothing, at 09:14 it does',async t=>{
  for(const [time,late,orders] of [['09:14',false,['03-03 buy 丙 list waiting']],['09:15',true,[]]]){
    const f=await made(t,{...week,now:'2026-03-02 20:00',lists:{'2026-03-02':[A],'2026-03-03':[C]}})
    await f.open({names:2,hold:1})
    // The computer was off on Tuesday evening; on Wednesday morning Tuesday's list is still the newest.
    await f.at('2026-03-04 '+time)
    const account=await f.account()
    assert.deepEqual([account.lists[0].session,account.lists[0].late],['2026-03-03',late],time)
    // Monday's order, known in time, was done at Tuesday's open, and what rests on prices is decided all the same.
    assert.deepEqual(await f.orders(),['03-02 buy 甲 list done','03-03 sell 甲 hold waiting',...orders],time)
    await f.at('2026-03-04 20:00')
    assert.deepEqual((await f.trades()).slice(1),['03-04 sell 甲 49200 10.25',...(late?[]:['03-04 buy 丙 97600 5.13'])],time)
  }
})

test('three missed sessions are replayed from their prices to the same record as three live evenings',async t=>{
  const options={...week,now:'2026-03-02 20:00',lists:{'2026-03-02':[A,B],'2026-03-09':[C]}}
  const live=await made(t,options), slept=await made(t,options)
  for(const f of [live,slept]){
    await f.open({names:2,hold:2,stop:1.5,leave:false})
    await f.at('2026-03-03 20:00')
  }
  for(const day of ['04','05','06'])await live.at('2026-03-'+day+' 20:00')
  for(const f of [live,slept])await f.at('2026-03-09 20:00')
  const [a,b]=[record(await live.account()),record(await slept.account())]
  // All but the lists nobody was there to record.
  assert.deepEqual({...b,lists:[]},{...a,lists:[]})
  assert.deepEqual([a.lists.length,b.lists.map(list=>list.session.slice(5))],[6,['03-09','03-03','03-02']])
  // On Wednesday, a session nobody was there for, A had been held its two sessions and B fell under its stop; Monday's list bought again.
  assert.deepEqual(await slept.orders(),['03-02 buy 甲 list done','03-02 buy 乙 list done','03-04 sell 甲 hold done','03-04 sell 乙 stop done','03-09 buy 丙 list waiting'])
  assert.deepEqual([a.marks.length,a.trades.length,a.frozen],[6,4,undefined])
  // Caught up with in one question: the days are asked for together.
  assert.deepEqual([slept.asked.length,slept.asked.at(-1)],[3,{codes:[A,B],from:'2026-03-03',to:'2026-03-09'}])
})

test('a held stock that no longer meets the strategy is sold, when that could be asked in time',async t=>{
  const f=await made(t,{...week,now:'2026-03-02 20:00',lists:{'2026-03-02':[A,B]},gone:{'2026-03-03':[A],'2026-03-05':[B]}})
  await f.open({names:2,hold:0})
  assert.deepEqual(f.screened,[])
  await f.at('2026-03-03 20:00')
  // Asked of the held stocks alone, under the strategy's own conditions.
  assert.deepEqual(f.screened,[[A,B]])
  assert.deepEqual((await f.orders()).slice(2),['03-03 sell 甲 leave waiting'])
  await f.at('2026-03-04 20:00')
  // A session nobody was there for: what the screening said of it is not known, and is not made up afterwards.
  await f.at('2026-03-06 20:00')
  assert.deepEqual([(await f.orders()).slice(3),(await f.account()).marks.length],[[],5])
  assert.deepEqual(f.screened,[[A,B],[B],[B]])
  // An account that does not sell by it asks nothing.
  const plain=await made(t,{...week,now:'2026-03-02 20:00',lists:{'2026-03-02':[A]}})
  await plain.open({leave:false,hold:0})
  await plain.at('2026-03-03 20:00')
  assert.deepEqual([plain.screened,(await plain.account()).holdings.length],[[],1])
})

test('stopped between marking and ordering, it goes on from the mark when it is opened again',async t=>{
  const g=await made(t,{...week,now:'2026-03-02 20:00',lists:{'2026-03-02':[A],'2026-03-03':[A,B]},gone:{'2026-03-03':[A]}})
  await g.open({names:2,hold:0})
  // A plugin that marks Tuesday and is gone before its orders are made: the question they need is never answered.
  g.now=at('2026-03-03 20:00')
  const dying=createBook({directory:g.dir,clock:()=>g.now,entitled:async()=>true,watched:async()=>[],screen:async()=>{throw Object.assign(Error('down'),{code:'CLOUD_UNAVAILABLE'})},
    screens:{view:async()=>({ok:true,screens:{items:[{id:strategy,name:'小市值',rule,auto:{time:'close'},result:{date:'2026-03-03',total:2,rows:[[A,'甲'],[B,'乙']]}}]}})},
    bars:async()=>({sessions:[{date:'2026-03-02',ewPct:0},{date:'2026-03-03',ewPct:0}],completeTo:'2026-03-03',bars:{[A]:[{date:'2026-03-03',open:10.15,close:10.2,preClose:10.1,upLimit:null,downLimit:null,adj:1}]}})})
  await dying.tick()
  dying.close()
  const store=bookStore(g.dir), {last}=store.state(g.id,1_000_000)
  store.close()
  assert.deepEqual([last.session,last.decided],['2026-03-03',false])
  let account=await g.account()
  assert.deepEqual([account.marks.length,account.trades.length,account.orders.map(order=>order.state)],[2,1,['done']])
  // Opened again: the mark is not made a second time, and its orders are made once.
  g.restart()
  await g.book.tick()
  await g.book.tick()
  account=await g.account()
  assert.deepEqual([account.marks.length,account.trades.length],[2,1])
  assert.deepEqual(await g.orders(),['03-02 buy 甲 list done','03-03 sell 甲 leave waiting','03-03 buy 乙 list waiting'])
})

test('two plugins settling the same sessions write one set of trades',async t=>{
  const run=promisify(execFile), script=fileURLToPath(new URL('./book-fixture.mjs',import.meta.url))
  const one=await made(t,{...busyWeek,now:'2026-03-02 20:00'}), two=await made(t,{...busyWeek,now:'2026-03-02 20:00'})
  for(const f of [one,two])await f.open({names:2,hold:2})
  two.book.close()
  for(const day of ['03','04','05','06','09']){
    const now=at('2026-03-'+day+' 20:00')
    await one.at('2026-03-'+day+' 20:00')
    await Promise.all([0,1,2].map(()=>run(process.execPath,[script,two.dir,String(now)])))
  }
  two.now=at('2026-03-09 20:00')
  two.restart()
  const [alone,together]=[record(await one.account()),record(await two.account())]
  assert.deepEqual(together,alone)
  assert.ok(alone.trades.length>=6&&alone.marks.length===6&&!alone.frozen,JSON.stringify([alone.trades.length,alone.marks.length,alone.frozen]))
  // The tables themselves refuse a second mark, order or trade of the same thing.
  const db=new DatabaseSync(join(two.dir,'book.sqlite'))
  t.after(()=>db.close())
  assert.throws(()=>db.exec('INSERT INTO marks SELECT * FROM marks LIMIT 1'),/UNIQUE/)
  assert.throws(()=>db.exec('INSERT INTO orders(account,side,code,name,decided,reason,state) SELECT account,side,code,name,decided,reason,state FROM orders LIMIT 1'),/UNIQUE/)
  assert.throws(()=>db.exec('INSERT INTO trades(orderId,account,session,side,code,price,shares,amount,commission,stamp,transfer,slippage,cash) SELECT orderId,account,session,side,code,price,shares,amount,commission,stamp,transfer,slippage,cash FROM trades LIMIT 1'),/UNIQUE/)
  assert.throws(()=>db.exec('INSERT INTO lists SELECT * FROM lists LIMIT 1'),/UNIQUE/)
  assert.throws(()=>db.exec("INSERT INTO accounts SELECT 'other',strategy,name,rule,settings,costs,opened,NULL,NULL,NULL FROM accounts LIMIT 1"),/UNIQUE/)
})

test('figures that are not whole are waited for quietly, and said; a session is never settled on them',async t=>{
  const f=await made(t,{...week,now:'2026-03-02 20:00',lists:{'2026-03-02':[A]},whole:{'2026-03-03':'2026-03-05 10:00'}})
  await f.open({hold:0})
  await f.at('2026-03-03 20:00')
  let [account]=(await f.book.view()).book.accounts
  assert.deepEqual([account.marks.length,account.waiting,account.orders.length],[1,{session:'2026-03-03',since:new Date(f.now).toISOString()},1])
  // A later session is whole and this one is not: nothing is settled out of turn.
  await f.at('2026-03-04 20:00')
  ;[account]=(await f.book.view()).book.accounts
  assert.deepEqual([account.marks.length,account.waiting.session,account.waiting.since],[1,'2026-03-03',new Date(at('2026-03-03 20:00')).toISOString()])
  await f.at('2026-03-05 10:00')
  ;[account]=(await f.book.view()).book.accounts
  assert.deepEqual([account.marks.map(mark=>mark.session),account.waiting,await f.trades()],[['2026-03-02','2026-03-03','2026-03-04'],undefined,['03-03 buy 甲 9800 10.15']])
  // Nothing whole at all when it is opened: it waits to begin.
  const early=await made(t,{...week,now:'2026-03-02 20:00',whole:Object.fromEntries(Object.keys(steady('2026-02-23',6,1)).map(day=>[day,'2026-03-03 12:00']))})
  await early.open()
  assert.deepEqual([(await early.account()).marks,(await early.account()).waiting.session],[[],'2026-03-02'])
  await early.at('2026-03-03 12:00')
  assert.deepEqual((await early.account()).marks.map(mark=>mark.session),['2026-03-02'])
})

test('too many calls, a book that is off or no licence: nothing is asked further, and nothing is lost',async t=>{
  const f=await made(t,{...week,now:'2026-03-02 20:00',lists:{'2026-03-02':[A]}})
  await f.open({hold:0})
  for(const code of ['CLOUD_RATE_LIMITED','BOOK_NOT_GRANTED','CLOUD_UNAVAILABLE']){
    f.fail=code;f.asked.length=0
    await f.at('2026-03-03 20:00')
    assert.deepEqual([f.asked.length,(await f.account()).marks.length],[1,1],code)
  }
  f.fail=undefined;f.entitled=false;f.asked.length=0
  await f.book.tick()
  assert.deepEqual(f.asked,[])
  f.entitled=true
  await f.book.tick()
  assert.deepEqual((await f.account()).marks.length,2)
})

test('a long sleep is caught up with in stretches the service takes, and nothing is asked while no session can have closed',async t=>{
  const f=await made(t,{now:'2026-03-02 20:00'})
  await f.open()
  f.asked.length=0
  await f.book.tick()
  await f.at('2026-03-03 14:59')
  assert.deepEqual(f.asked,[])
  await f.at('2026-06-01 20:00')
  await f.book.tick()
  const account=await f.account()
  assert.deepEqual([account.marks.at(-1).session,account.marks.length,account.equity,account.trades],['2026-06-01',66,1_000_000,[]])
  // Nothing is held, so one stock is named for the sessions' sake; each stretch begins at the last session settled.
  assert.ok(f.asked.length<=6&&f.asked.every(({codes,from,to})=>codes.length===1&&(Date.parse(to)-Date.parse(from))/86_400_000<=40),JSON.stringify(f.asked))
  assert.deepEqual(f.asked.slice(0,2).map(({from,to})=>[from,to]),[['2026-03-02','2026-04-11'],['2026-04-10','2026-05-20']])
})

test('a strategy that is changed is told with the day; one that is deleted closes its book; a failed check freezes it',async t=>{
  const f=await made(t,{...week,now:'2026-03-02 20:00',lists:{'2026-03-02':[A],'2026-03-03':[A],'2026-03-04':[A]}})
  await f.open({hold:0,leave:false})
  await f.at('2026-03-03 20:00')
  f.rule={scope:{},where:[{field:'total_mv',max:100}]}
  await f.at('2026-03-04 20:00')
  let account=await f.account()
  assert.deepEqual(account.lists.map(list=>[list.session,list.ruleChanged]),[['2026-03-04',f.rule],['2026-03-03',undefined],['2026-03-02',undefined]])
  assert.deepEqual([account.rule,account.frozen],[rule,undefined])
  // The record no longer adds up: it stops where it is, with why.
  const db=new DatabaseSync(join(f.dir,'book.sqlite'))
  db.exec('UPDATE trades SET commission=commission+1')
  db.close()
  await f.at('2026-03-05 20:00')
  account=await f.account()
  assert.deepEqual([account.frozen,account.marks.length],['CASH_NOT_REBUILT',4])
  await f.at('2026-03-06 20:00')
  assert.equal((await f.account()).marks.length,4)

  const g=await made(t,{...week,now:'2026-03-02 20:00',lists:{'2026-03-02':[A]}})
  await g.open()
  g.removed=true
  await g.at('2026-03-03 20:00')
  account=await g.account()
  assert.deepEqual([account.closedWhy,account.marks.length,account.orders.length],['strategy_removed',1,1])
})

test('the client asks the service for bars with its device alone, and reads a refusal as the book being off',async()=>{
  const calls=[]
  let reply
  const json=(status,body)=>({ok:status>=200&&status<300,status,headers:new Headers(),json:async()=>body})
  const client=cloudClient({url:'https://cloud.example',statsAllowed:false,fetch:async(url,options)=>{calls.push([url,options.method,options.headers,JSON.parse(options.body)]);return reply}})
  reply=json(200,{code:0,data:{sessions:[{date:'20260302',ew_pct:-0.4231,stocks:5102}],complete_to:null,
    bars:{[A]:[{date:'20260302',open:10.01,high:10.2,low:9.95,close:10.1,pre_close:10,up_limit:11,down_limit:9,adj:null}]}}})
  assert.deepEqual(await client.bookBars({codes:[A,B],from:'2026-03-02',to:'2026-03-06'}),{sessions:[{date:'2026-03-02',ewPct:-0.4231}],
    bars:{[A]:[{date:'2026-03-02',open:10.01,close:10.1,preClose:10,upLimit:11,downLimit:9,adj:null}]}})
  const [url,method,headers,body]=calls[0]
  // No licence goes with it: the service knows the installation that presented one by its device.
  assert.deepEqual([url,method,body,Object.keys(headers).sort()],['https://cloud.example/v1/book/bars','POST',{codes:[A,B],from:'20260302',to:'20260306'},['Accept','Content-Type','X-TA-Device','X-TA-Stats']])
  for(const [status,answer,code] of [[403,{code:'LICENSE_NOT_GRANTED'},'BOOK_NOT_GRANTED'],[429,{code:'RATE_LIMITED'},'CLOUD_RATE_LIMITED'],[404,{code:'NOT_FOUND'},'CLOUD_NOT_OFFERED'],
    [400,{code:'BAD_REQUEST'},'CLOUD_UNAVAILABLE'],[200,{code:0,data:{sessions:[]}}, 'CLOUD_UNAVAILABLE'],[503,null,'CLOUD_UNAVAILABLE']]){
    reply=json(status,answer)
    await assert.rejects(client.bookBars({codes:[A],from:'2026-03-02'}),{code},code)
  }
  assert.equal(Object.hasOwn(calls.at(-1)[3],'to'),false)
  // None of it says anything of the data service.
  assert.equal(client.status().state,'unused')
})

test('the data route answers for the book only to an installation whose licence carries it',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'book-route-'))
  let route, answer={granted:true}
  const ctx={webServer:{register(r){if(r.path.endsWith('/data'))route=r}}}
  const asked=[]
  const cloud={configured:()=>true,status:()=>({state:'ok'}),async license(){return answer},async bookBars(input){asked.push(input);return {sessions:[],bars:{}}}}
  const config={receiptDirectory:dir}, license=createLicense({cloud,secret:'ta_lic_'+'a1B2'.repeat(10),recheckMs:0})
  holdLicense(config,license)
  const stop=mountResearchRoute(ctx,config,undefined,undefined,undefined,cloud)
  t.after(async()=>{stop();await rm(dir,{recursive:true,force:true})})
  async function call(method,query,input){
    const res={writeHead(status){this.status=status},end(str){this.body=JSON.parse(str)}}
    const req={method,url:'/api/tradingagents/data'+query,headers:input?{'content-type':'application/json'}:{},async *[Symbol.asyncIterator](){if(input)yield Buffer.from(JSON.stringify(input))}}
    await route.handler(req,res,{principal:{kind:'owner'}})
    return [res.status,res.body]
  }
  // A licence for the stance alone: the book is answered for as any question the Host does not know.
  const unknown=[await call('GET','?nothing=1'),await call('POST','',{action:'nothing'})]
  assert.deepEqual([await call('GET','?book=1'),await call('POST','',{action:'book_open',strategy:'x'})],unknown)
  assert.equal(Object.hasOwn((await call('GET',''))[1],'book'),false)
  // One that carries the book, and not the stance.
  answer={granted:true,stance:false,book:true}
  assert.deepEqual(await call('GET','?book=1'),[200,{ok:true,book:{defaults:{settings:defaultSettings,costs:defaultCosts},accounts:[]}}])
  assert.deepEqual(await call('GET','?book=no-such'),[422,{ok:false,code:'BOOK_NOT_FOUND'}])
  assert.deepEqual(await call('POST','',{action:'book_open',strategy:'x'}),[422,{ok:false,code:'SCREEN_NOT_FOUND'}])
  assert.deepEqual(await call('POST','',{action:'book_close',id:'x'}),[422,{ok:false,code:'BOOK_NOT_FOUND'}])
  const [,view]=await call('GET','')
  assert.deepEqual([view.book,view.license,view.analysts.modes.includes('full')],[true,{state:'granted',stance:false,book:true},false])
  // Taken back, it is gone at the next question.
  answer={granted:false,code:'LICENSE_NOT_GRANTED'}
  assert.deepEqual(await call('GET','?book=1'),unknown[0])
  assert.deepEqual(asked,[])
})
