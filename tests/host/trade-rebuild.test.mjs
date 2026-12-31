import assert from 'node:assert/strict'
import test from 'node:test'
import { daysHeld, rebuild, recordProblems, rowProblems, sameRows, validTradeDate } from '../../src/host/trade-rebuild.mjs'

const today='20261231'
let next=0
const row=(date,code,side,price,shares,fees)=>({id:++next,date,code,name:code.slice(0,6),side,price,shares,...(fees===undefined?{}:{fees})})
const A='300750.SZ', B='600519.SH', star='688981.SH'

test('a row by itself: a real day not after today and no weekend, a price and whole shares above nought, a purchase in whole lots',()=>{
  const good=row('20261203',A,'buy',380,200)
  assert.deepEqual(rowProblems(good,today),[])
  assert.deepEqual(rowProblems({...good,fees:5,note:'看好'},today),[])
  for(const [change,problem] of [[{date:'2026-12-03'},'DATE'],[{date:'20261232'},'DATE'],[{date:'20270104'},'FUTURE'],[{date:'20261205'},'WEEKEND'],[{date:'20261206'},'WEEKEND'],
    [{side:'short'},'SIDE'],[{code:'830001.BJ'},'STOCK'],[{price:0},'PRICE'],[{price:-1},'PRICE'],[{price:NaN},'PRICE'],[{price:'380'},'PRICE'],
    [{shares:0},'SHARES'],[{shares:-100},'SHARES'],[{shares:100.5},'SHARES'],[{shares:150},'LOT'],[{shares:99},'LOT'],[{fees:-1},'FEES'],[{note:'x'.repeat(301)},'NOTE']])
    assert.deepEqual(rowProblems({...good,...change},today),[problem],JSON.stringify(change))
  // Today is not the future, and what is left over is sold by the share.
  assert.deepEqual(rowProblems({...good,date:today},today),[])
  assert.deepEqual(rowProblems({...good,side:'sell',shares:150},today),[])
  // On the STAR market a purchase is of 200 or more, by the share.
  assert.deepEqual(rowProblems({...good,code:star,shares:350},today),[])
  assert.deepEqual(rowProblems({...good,code:star,shares:100},today),['LOT'])
  assert.deepEqual(rowProblems(undefined,today),['DATE','SIDE','STOCK','PRICE','SHARES'])
  assert.equal(validTradeDate('20260229'),false)
  assert.equal(daysHeld('20261203','20270104'),32)
})

test('sales are paired with the oldest purchases still held, with the fees of each share and the days between',()=>{
  const rows=[row('20261009',A,'buy',100,300,30),row('20261022',A,'buy',110,200,20),row('20261118',A,'sell',120,400,40),row('20261103',B,'buy',1500,100)]
  const {held,closed,short,figures}=rebuild(rows)
  assert.deepEqual(short,[])
  // The first 300 and 100 of the second: each purchase carries 0.1 a share in fees, the sale another 0.1.
  assert.deepEqual(closed.map(c=>[c.bought,c.buyPrice,c.sold,c.sellPrice,c.shares,c.days,c.fees,c.gain]),
    [['20261009',100,'20261118',120,300,40,60,5940],['20261022',110,'20261118',120,100,27,20,980]])
  assert.equal(closed[0].pct.toFixed(4),(5940/30030*100).toFixed(4))
  assert.deepEqual([closed[0].buy,closed[0].sell,closed[1].buy],[rows[0].id,rows[2].id,rows[1].id])
  // What is left of the second purchase, at its own price and fee; then the other stock, by the day it was bought.
  assert.deepEqual(held,[{code:A,name:'300750',shares:100,cost:11010,each:110.1,since:'20261022'},{code:B,name:'600519',shares:100,cost:150000,each:1500,since:'20261103'}])
  assert.deepEqual(figures,{rows:4,held:2,cost:161010,closed:2,gained:2,gain:6920})
  // The order the rows were entered in does not matter.
  assert.deepEqual(rebuild([...rows].reverse()).closed,closed)
  assert.deepEqual(rebuild([]),{held:[],closed:[],short:[],figures:{rows:0,held:0,cost:0,closed:0,gained:0,gain:0}})
})

test('a loss is a loss, and a trade that only paid its fees gained nothing',()=>{
  const {closed,figures}=rebuild([row('20261201',A,'buy',10,1000,5),row('20261208',A,'sell',9,1000,14),row('20261201',B,'buy',20,100),row('20261202',B,'sell',20,100)])
  assert.deepEqual(closed.map(c=>[c.gain,Number(c.pct.toFixed(2))]),[[0,0],[-1019,-10.18]])
  assert.deepEqual([figures.closed,figures.gained,figures.gain],[2,0,-1019])
})

test('more sold than the rows before it hold: the stock, how many, and the two days a purchase is missing between',()=>{
  const rows=[row('20261009',A,'buy',100,300),row('20261118',A,'sell',120,200),row('20261216',A,'sell',125,300),row('20261202',B,'sell',1500,100)]
  const {held,closed,short}=rebuild(rows)
  assert.deepEqual(short,[{id:rows[3].id,code:B,name:'600519',shares:100,before:'20261202'},{id:rows[2].id,code:A,name:'300750',shares:200,after:'20261118',before:'20261216'}])
  // What could be paired is; nothing is held below nought.
  assert.deepEqual(closed.map(c=>[c.sold,c.shares]),[['20261118',200],['20261216',100]])
  assert.deepEqual(held,[])
  // Bought and sold on one day: the purchase of the day cannot be what was sold, whichever was entered first.
  const day=[row('20261201',A,'buy',10,100),row('20261201',A,'sell',11,100)]
  assert.deepEqual(rebuild(day).short,[{id:day[1].id,code:A,name:'300750',shares:100,before:'20261201'}])
  assert.deepEqual(rebuild(day).held.map(h=>h.shares),[100])
  // With shares from before, a sale and a purchase on one day are both in order.
  assert.deepEqual(rebuild([row('20261130',A,'buy',10,100),...day]).short,[])
  // Two sales on one day: the purchase is missing before that day, after the day of the row before it.
  const two=[row('20261201',A,'buy',10,100),row('20261208',A,'sell',11,100),row('20261208',A,'sell',11,100)]
  assert.deepEqual(rebuild(two).short.map(s=>[s.after,s.before]),[['20261201','20261208']])
})

test('the whole record: each row with what is wrong with it, a row entered twice told on both, and nothing dropped',()=>{
  const rows=[row('20261124',A,'buy',312.6,200,15.6),row('20261124',A,'buy',312.6,200),row('20261202',B,'sell',128.4,300),row('20270104',A,'buy',300,100),row('20261203',A,'buy',0,100)]
  const {problems,held,closed}=recordProblems(rows,today)
  assert.deepEqual(problems.get(rows[0].id),[{kind:'DUPLICATE',same:[rows[1].id]}])
  assert.deepEqual(problems.get(rows[1].id),[{kind:'DUPLICATE',same:[rows[0].id]}])
  assert.deepEqual(problems.get(rows[2].id),[{kind:'SHORT',shares:300,before:'20261202'}])
  assert.deepEqual(problems.get(rows[3].id),[{kind:'FUTURE'}])
  assert.deepEqual(problems.get(rows[4].id),[{kind:'PRICE'}])
  // Both of the two are counted, as entered; the row without a price is in no figure.
  assert.deepEqual(held.map(h=>[h.code,h.shares]),[[A,500]])
  assert.deepEqual(closed,[])
  assert.deepEqual(sameRows(rows,rows[0]).map(r=>r.id),[rows[1].id])
  assert.equal(recordProblems([row('20261203',A,'buy',380,200)],today).problems.size,0)
})
