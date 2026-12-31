import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { agentSteps } from '../../src/host/agent-steps.mjs'
import { tradeLine, tradeTools, tradesPrompt } from '../../src/host/conversation-trades.mjs'
import { createTrades } from '../../src/host/trades.mjs'

const stocks=[['300750.SZ','宁德时代'],['601318.SH','中国平安'],['000001.SZ','平安银行']]
const resolve=async query=>query==='平安'?stocks.slice(1).map(([symbol,name])=>({symbol,name})):stocks.filter(([symbol,name])=>query.includes(name)||query.includes(symbol.slice(0,6))).map(([symbol,name])=>({symbol,name}))
async function fixture(t){
  const dir=await mkdtemp(join(tmpdir(),'ta-trade-talk-'))
  const sent=[]
  const trades=createTrades({directory:dir,resolve,clock:()=>Date.parse('2026-12-31T04:00:00Z'),review:async rows=>{sent.push(rows);return {ok:true,open:false}}})
  t.after(async()=>{trades.close();await rm(dir,{recursive:true,force:true})})
  const [read,add]=tradeTools(trades)
  return {trades,sent,read:()=>read.read({}),add:(given,turn)=>add.read(given,{turn,check(){},signal:new AbortController().signal}),rows:async()=>(await trades.view()).trades.rows}
}
// 12月3日买入宁德时代200股，380元
const said={date:'20261203',stock:'宁德时代',side:'buy',price:380,shares:200}

test('the two tools, their waiting state, and a prompt that keeps them to what the user did',()=>{
  const tools=tradeTools({})
  assert.deepEqual(tools.map(t=>[t.name,t.phase,Object.keys(t.properties),t.required??[]]),
    [['ta_read_trades','trades',[],[]],['ta_add_trade','trades',['date','stock','side','price','shares','fees','note'],['date','stock','side','price','shares']]])
  for(const t of tools){
    assert.match(tradesPrompt,new RegExp(t.name))
    assert.match(t.description,/Does not enqueue work/)
    assert.match(t.description,/[Rr]eads no market data/)
  }
  assert.match(tradesPrompt,/say nothing of whether a trade was right, of what to do with a holding, or of what a stock will do/)
  assert.match(tradesPrompt,/Its first call keeps nothing: show understood as it is, say what is flagged, and ask them to confirm; after their yes make the same call again/)
  assert.match(tradesPrompt,/no price, share count, fee or reason of yours/)
  // Neither the tools nor their rule name whoever the figures of the market come from, and they say nothing of a book.
  assert.doesNotMatch(JSON.stringify(tools)+tradesPrompt,/book|paper account|recommend/i)
})

test('a trade the user states is shown as it was understood, and kept only when the same call comes for a later message',async t=>{
  const f=await fixture(t)
  const asked=await f.add({...said,note:'三季报预增'},'rpc-1')
  assert.deepEqual([asked.state,asked.saved,asked.understood,asked.flagged],['asked',false,'2026-12-03 买入 宁德时代（300750.SZ）200 股，每股 380 元，金额 76,000.00 元；备注：三季报预增',undefined])
  assert.match(asked.note,/Nothing is kept yet\. Show understood to the user as it is, and ask them to confirm\. After their yes, make this same call again/)
  // The model cannot answer itself: the same call within the same message keeps nothing, however often.
  assert.equal((await f.add({...said,note:'三季报预增'},'rpc-1')).state,'asked')
  assert.deepEqual(await f.rows(),[])
  // Something else than was shown is a new thing to show.
  assert.equal((await f.add({...said,shares:300,note:'三季报预增'},'rpc-2')).state,'asked')
  assert.deepEqual(await f.rows(),[])
  const kept=await f.add({...said,note:'三季报预增'},'rpc-2')
  assert.deepEqual([kept.state,kept.saved,kept.understood],['saved',true,asked.understood])
  assert.match(kept.note,/Kept on this computer.*Say nothing of whether the trade was a good one/)
  assert.deepEqual(await f.rows(),[{id:1,date:'20261203',code:'300750.SZ',name:'宁德时代',side:'buy',price:380,shares:200,note:'三季报预增',source:'said'}])
  // What was kept is not kept again by a third call: it is shown anew, as a row that is there already.
  const again=await f.add({...said,note:'三季报预增'},'rpc-3')
  assert.deepEqual([again.state,again.flagged],['asked',['the record already has a row of the same day, stock, side, price and shares: ask whether this is a second trade']])
  assert.equal((await f.rows()).length,1)
  assert.equal((await f.add({...said,note:'三季报预增'},'rpc-4')).state,'saved')
  assert.deepEqual((await f.rows()).map(r=>r.problems?.[0].kind),['DUPLICATE','DUPLICATE'])
  // Nothing of it went anywhere.
  assert.deepEqual(f.sent,[])
})

test('what cannot be kept is said with how to put it right, and a sale of more than is held is flagged with its days',async t=>{
  const f=await fixture(t)
  const many=await f.add({...said,stock:'平安'},'rpc-1')
  assert.deepEqual([many.state,many.saved,many.candidates],['refused',false,['中国平安（601318.SH）','平安银行（000001.SZ）']])
  assert.match((await f.add({...said,stock:'没有这家'},'rpc-1')).note,/Ask the user for the code; guess none/)
  const wrong=await f.add({...said,shares:150,date:'20270104'},'rpc-1')
  assert.deepEqual([wrong.state,wrong.wrong],['refused',['the date is after today','a purchase is of whole lots: a multiple of 100 shares, or 200 and more on the STAR market']])
  assert.match(wrong.note,/put no number of your own in its place/)
  const sale={date:'20261210',stock:'300750',side:'sell',price:400,shares:300,fees:12.5}
  const short=await f.add(sale,'rpc-1')
  assert.equal(short.understood,'2026-12-10 卖出 宁德时代（300750.SZ）300 股，每股 400 元，金额 120,000.00 元，费用 12.50 元')
  assert.deepEqual(short.flagged,['宁德时代: 300 more shares sold on 2026-12-10 than the rows before it hold, so a purchase is missing before 2026-12-10'])
  assert.match(short.note,/say what is flagged/)
  // Confirmed all the same, it is kept and stays flagged; the purchase can follow.
  assert.deepEqual([(await f.add(sale,'rpc-2')).saved,(await f.rows())[0].problems],[true,[{kind:'SHORT',shares:300,before:'20261210'}]])
  await f.add(said,'rpc-3')
  const part=await f.add(said,'rpc-4')
  assert.deepEqual(part.flagged,['宁德时代: 100 more shares sold on 2026-12-10 than the rows before it hold, so a purchase is missing between 2026-12-03 and 2026-12-10'])
  // A message that ended while it was being kept keeps nothing.
  const [,add]=tradeTools(f.trades)
  const late={...said,date:'20261204'}
  await add.read(late,{turn:'a'})
  await assert.rejects(add.read(late,{turn:'b',check(){throw Error('Conversation turn changed')}}),/turn changed/)
  assert.equal((await f.rows()).length,2)
  // A record that cannot be reached is said, not guessed at.
  const down=tradeTools({view:async()=>{throw Error('x')},weigh:async()=>{throw Error('x')}})
  assert.deepEqual((await down[0].read()).available,false)
  assert.deepEqual((await down[1].read(said,{turn:'t'})).state,'refused')
  assert.deepEqual((await tradeTools(undefined)[0].read()).available,false)
})

test('the record is read as what was done: what is held, the closed trades with their gain, and each row with what is wrong with it',async t=>{
  const f=await fixture(t)
  const none=await f.read()
  assert.deepEqual([none.available,none.count],[true,0])
  assert.match(none.note,/No trade has been entered/)
  for(const trade of [{...said,fees:10},{date:'20261210',stock:'宁德时代',side:'sell',price:400,shares:100,note:'先卖一半'},{date:'20261211',stock:'中国平安',side:'sell',price:60,shares:100}])
    await f.trades.change({action:'trade_add',trade})
  const got=await f.read()
  assert.deepEqual([got.available,got.count,got.figures],[true,3,{held:1,costOfHeld:38005,closedTrades:1,closedThatGained:1,gainOfClosed:1995}])
  assert.deepEqual(got.held,[{code:'300750.SZ',name:'宁德时代',shares:100,costPerShare:380.05,cost:38005,since:'2026-12-03'}])
  assert.deepEqual(got.closed,[{code:'300750.SZ',name:'宁德时代',bought:'2026-12-03',buyPrice:380,sold:'2026-12-10',sellPrice:400,shares:100,daysHeld:7,gain:1995,gainPct:5.25}])
  assert.deepEqual(got.rows.map(r=>[r.date,r.side,r.name,r.fees,r.note,r.flagged]),[['2026-12-03','buy','宁德时代',10,undefined,undefined],['2026-12-10','sell','宁德时代',undefined,'先卖一半',undefined],
    ['2026-12-11','sell','中国平安',undefined,undefined,['中国平安: 100 more shares sold on 2026-12-11 than the rows before it hold, so a purchase is missing before 2026-12-11']]])
  assert.match(got.note,/Say nothing of whether a trade was right or wrong, of what to do with a holding, or of what any stock will do/)
  assert.match(got.note,/what a holding is worth now is not known from it/)
  assert.deepEqual(f.sent,[])
})

test('the steps the owner follows say what was read, what waits for them and what was kept',()=>{
  const steps=agentSteps(), id='request-1'
  steps.start(id,'ta_read_trades',{})({available:true,count:3})
  steps.start(id,'ta_add_trade',{})({state:'asked',saved:false})
  steps.start(id,'ta_add_trade',{})({state:'saved',saved:true})
  steps.start(id,'ta_add_trade',{})({state:'refused',saved:false,wrong:['x']})
  assert.deepEqual(steps.of(id),[{text:'读交易记录',state:'done',found:'3 笔'},{text:'记一笔交易',state:'done',found:'等你确认'},{text:'记一笔交易',state:'done',found:'已保存'},{text:'记一笔交易',state:'failed',found:'没有记下'}])
  assert.equal(tradeLine({date:'20261203',code:'300750.SZ',name:'宁德时代',side:'sell',price:380.5,shares:100}),'2026-12-03 卖出 宁德时代（300750.SZ）100 股，每股 380.5 元，金额 38,050.00 元')
})
