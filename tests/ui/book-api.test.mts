import assert from 'node:assert/strict'
import {mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import test,{type TestContext} from 'node:test'
import {defaultSettings} from '../../src/host/book-rules.mjs'
import {bookChart,bookOf,createBookClient,draftOf,figureStats,inOrder,onBooks,orderText,parseAccount,parseBooks,pickText,settingsText,stamp,stateOf,typedSettings,type BookAccount} from '../../src/ui/book-api.ts'
import {parseDataView} from '../../src/ui/data-api.ts'
import {busyWeek,fixture} from '../host/book-fixture.mjs'

/** A book as the Host itself keeps and answers it: a week of two stocks at a time, each sold after two sessions. */
async function kept(t:TestContext){
  const dir=await mkdtemp(join(tmpdir(),'book-ui-'))
  const f=fixture(dir,{...busyWeek,now:'2026-03-02 20:00',ew:{'2026-03-03':0.5,'2026-03-04':-1,'2026-03-05':0.25}})
  t.after(async()=>{f.book.close();await rm(dir,{recursive:true,force:true})})
  await f.open({names:2,hold:2})
  for(const day of ['03','04','05','06','09'])await f.at('2026-03-'+day+' 20:00')
  // Through JSON, as the route sends it.
  return {f,view:JSON.parse(JSON.stringify(await f.book.view())),one:JSON.parse(JSON.stringify(await f.book.read(f.id)))}
}

test('what the Host answers for the books is read whole, and what is not a book is none',async t=>{
  const {view,one}=await kept(t)
  const books=parseBooks(view)!, [summary]=books.accounts, account=parseAccount(one.account)!
  assert.deepEqual(books.defaults,defaultSettings)
  assert.deepEqual([summary.name,summary.settings.names,summary.marks.length,summary.trades,summary.lists],['小市值',2,6,undefined,undefined])
  assert.deepEqual(account.marks,one.account.marks)
  assert.deepEqual(account.trades,one.account.trades)
  assert.deepEqual(account.holdings,one.account.holdings)
  assert.deepEqual(account.lists!.map(l=>l.session),one.account.lists.map((l:{session:string})=>l.session))
  assert.equal(bookOf(books,'strategy-1')!.id,summary.id)
  assert.equal(bookOf(books,'another'),undefined)
  assert.equal(bookOf(undefined,'strategy-1'),undefined)
  for(const bad of [null,{},{ok:true},{book:{}},{book:{accounts:'x'}}])assert.equal(parseBooks(bad),undefined)
  // An account that is not one is left out; a row of another shape is left out of its table.
  assert.deepEqual(parseBooks({book:{accounts:[{id:'x'},one.account,{...one.account,settings:{names:0}}]}})!.accounts.length,1)
  assert.equal(parseAccount({...one.account,trades:[...one.account.trades,{order:99,session:'x'}],holdings:[{code:'600001.SH'}]})!.trades!.length,one.account.trades.length)
  assert.equal(parseAccount({...one.account,holdings:[{code:'600001.SH'}]})!.holdings.length,0)
})

test('only a Host that says so keeps books',()=>{
  const view={ok:true,configured:true,analysts:{},cloud:{}}
  assert.equal(parseDataView(view).book,undefined)
  assert.equal(parseDataView({...view,book:true}).book,true)
  for(const not of [false,'true',1,{}])assert.equal(Object.hasOwn(parseDataView({...view,book:not}),'book'),false)
})

test('the figures stand with the count of the trades they are of, and nothing is called a result',async t=>{
  const {one}=await kept(t), account=parseAccount(one.account)!, stats=figureStats(account)
  assert.deepEqual(stats.map(s=>s.label),['收益','同期等权','超额','最大回撤','成交','盈利占比','平均持有','运行交易日'])
  const of=(label:string)=>stats.find(s=>s.label===label)!
  const sales=account.trades!.filter(trade=>trade.side==='sell').length
  assert.ok(sales>0&&sales<20)
  for(const label of ['成交','盈利占比','平均持有'])assert.equal(of(label).note,'已平仓 '+sales+' 笔')
  assert.equal(of('平均持有').value,'2.0 日')
  assert.deepEqual([of('运行交易日').value,of('运行交易日').note],['6','自 03-02'])
  // The market's line: 0.5%, then -1%, then 0.25%, the rest at 0.1% a day, and never the day it began on.
  assert.equal(of('同期等权').value,((1.005*0.99*1.0025*1.001*1.001-1)*100).toFixed(2)+'%')
  assert.equal(of('同期等权').tone,'down')
  assert.equal(of('超额').note,'百分点')
  assert.doesNotMatch(JSON.stringify(stats),/胜率|业绩|跑赢|跑输|建议|预测/)
  // From the list alone there are no trades to count: their figures are not shown as nought.
  const bare=figureStats({...account,trades:undefined})
  assert.deepEqual(bare.map(s=>s.label),['收益','同期等权','超额','最大回撤','运行交易日'])
  // Nothing over yet: a dash, with the count still beside it.
  const young=figureStats({...account,trades:account.trades!.filter(trade=>trade.side==='buy').slice(0,1)})
  assert.deepEqual([young.find(s=>s.label==='盈利占比')!.value,young.find(s=>s.label==='盈利占比')!.note],['—','已平仓 0 笔'])
})

test('the chart is the account and the market on one scale, with nought inside it',async t=>{
  const {one}=await kept(t), account=parseAccount(one.account)!, chart=bookChart(account)
  assert.equal(chart.points.length,6)
  assert.deepEqual([chart.points[0].pct,chart.points[0].ew],[0,0])
  assert.match(chart.own,/^M0\.00 /);assert.match(chart.ew,/^M0\.00 /)
  assert.equal(chart.own.split('L').length,6)
  assert.ok(chart.base>=5&&chart.base<=95)
  assert.equal(chart.marks[0].text,'0%')
  for(const p of chart.points)for(const level of [p.pct,p.ew])assert.ok(chart.y(level)>=5-1e-9&&chart.y(level)<=95+1e-9)
  // One mark is no line.
  assert.equal(bookChart({...account,marks:account.marks.slice(0,1)}).own,'')
})

test('an account says what it waits for, why it stopped and why it was closed; one that runs says nothing',()=>{
  const base={id:'a',strategy:'s',name:'n',settings:defaultSettings,opened:'2026-03-02T12:00:00.000Z',cash:1,value:0,equity:1,marks:[],holdings:[],orders:[]} as BookAccount
  assert.equal(stateOf(base),undefined)
  assert.deepEqual(stateOf({...base,waiting:{session:'2026-03-10',since:'2026-03-10T10:05:00.000Z'}}),{kind:'waiting',label:'等数据',text:'等 03-10 的收盘数据 · 自 03-10 18:05'})
  assert.deepEqual(stateOf({...base,frozen:'CASH_NOT_REBUILT',waiting:{session:'2026-03-10',since:'x'}}),{kind:'frozen',label:'已冻结',text:'现金与成交记录对不上'})
  assert.equal(stateOf({...base,frozen:'SOMETHING_NEW'})!.text,'SOMETHING_NEW')
  assert.deepEqual(stateOf({...base,closed:'2026-03-12T02:00:00.000Z',closedWhy:'owner',frozen:'CASH_NEGATIVE'}),{kind:'closed',label:'已关闭',text:'03-12 · 手动关闭'})
  assert.equal(stateOf({...base,closed:'2026-03-12T02:00:00.000Z',closedWhy:'strategy_removed'})!.text,'03-12 · 策略已删除')
  assert.equal(stamp('2026-03-10T16:30:00.000Z'),'03-11 00:30')
  assert.equal(stamp('nonsense'),'')
  const order=inOrder([{...base,id:'old'},{...base,id:'shut',closed:'x',opened:'2026-03-09T00:00:00Z'},{...base,id:'new',opened:'2026-03-05T00:00:00Z'}]).map(a=>a.id)
  assert.deepEqual(order,['new','old','shut'])
})

test('orders, picks and settings are worded for what they are',()=>{
  assert.deepEqual([{side:'buy',state:'waiting'},{side:'sell',state:'blocked',why:'limit'},{side:'buy',state:'cancelled',why:'limit'},{side:'buy',state:'cancelled',why:'cash'},{side:'sell',state:'done'}].map(o=>orderText(o as never)),
    ['待成交','开盘跌停，顺延','已取消 · 开盘涨停','已取消 · 现金不足','已成交'])
  assert.deepEqual([{state:'done'},{state:'cancelled',why:'no_trade'},{state:'cancelled',why:'lot'},{state:'waiting'},{}].map(p=>pickText({code:'c',name:'n',...p})),
    ['已买入','未买入 · 当日无成交','未买入 · 不足一手','待成交','未下单'])
  assert.equal(settingsText(defaultSettings),'本金 100 万 · 最多 10 只 · 持有 20 个交易日卖出 · 不再符合策略时卖出')
  assert.equal(settingsText({capital:123_456,names:3,hold:0,leave:false,stop:8,trail:12.5}),'本金 123,456 · 最多 3 只 · 持有不限期 · 止损 8% · 高点回撤 12.5%')
})

test('the settings typed for a new book are read as the Host reads them, or said to be wrong',()=>{
  const draft=draftOf(defaultSettings)
  assert.deepEqual(draft,{capital:'1000000',names:'10',hold:'20',leave:true,stop:'',trail:''})
  assert.deepEqual(typedSettings(draft),defaultSettings)
  assert.deepEqual(typedSettings({capital:' 500,000 ',names:'5',hold:'',leave:false,stop:'8',trail:'12.5'}),{capital:500_000,names:5,hold:0,leave:false,stop:8,trail:12.5})
  for(const [change,said] of [[{capital:'一百万'},/请填数字/],[{capital:'9999'},/本金/],[{names:'0'},/只数/],[{names:'51'},/只数/],[{names:'2.5'},/只数/],[{hold:'251'},/期限/],[{hold:'1.5'},/期限/],[{stop:'51'},/50%/],[{trail:'-1'},/请填数字/]] as const)
    assert.match(typedSettings({...draft,...change}) as string,said)
})

test('the client asks the one route, tells of a change, and says why it was refused',async()=>{
  const book={defaults:{settings:defaultSettings},accounts:[]}
  const replies:[number,unknown][]=[[200,{ok:true,book}],[200,{ok:true,book,opened:'new-id'}],[422,{ok:false,code:'BOOK_NEEDS_DAILY'}],[422,{ok:false,code:'BOOK_OPEN_ALREADY'}],[200,{ok:true,book}],[422,{ok:false,code:'BOOK_NOT_FOUND'}],
    [422,{ok:false,code:'MARKET_INVALID_INPUT'}],[403,{}],[200,{ok:true,book:{}}]], sent:unknown[]=[]
  const client=createBookClient(async(url,options)=>{sent.push([url,options?.method??'GET',options?.body]);const [status,body]=replies.shift()!;return new Response(JSON.stringify(body),{status})})
  const told:unknown[]=[], off=onBooks(now=>told.push(now.opened??'closed'))
  assert.deepEqual((await client.read()).accounts,[])
  assert.equal((await client.open('s1',defaultSettings)).opened,'new-id')
  await assert.rejects(client.open('s1',defaultSettings),/先打开这条策略的每天自动筛选/)
  await assert.rejects(client.open('s1',defaultSettings),/已经有模拟持仓/)
  await client.close('new-id')
  await assert.rejects(client.one('a b&c'),/已经不在了/)
  // An installation without the book is answered as for any unknown question: nothing of a book is said.
  await assert.rejects(client.read(),error=>!/模拟持仓/.test((error as Error).message))
  await assert.rejects(client.read(),error=>(error as {code:string}).code==='FORBIDDEN')
  await assert.rejects(client.read(),/未确认/)
  off()
  assert.deepEqual(told,['new-id','closed'])
  assert.deepEqual(sent.slice(0,6),[['/api/tradingagents/data?book=1','GET',undefined],['/api/tradingagents/data','POST',JSON.stringify({action:'book_open',strategy:'s1',settings:defaultSettings})],
    ['/api/tradingagents/data','POST',JSON.stringify({action:'book_open',strategy:'s1',settings:defaultSettings})],['/api/tradingagents/data','POST',JSON.stringify({action:'book_open',strategy:'s1',settings:defaultSettings})],
    ['/api/tradingagents/data','POST',JSON.stringify({action:'book_close',id:'new-id'})],['/api/tradingagents/data?book=a+b%26c','GET',undefined]])
})
