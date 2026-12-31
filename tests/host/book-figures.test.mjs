import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { bookFigures, bookLine, closedTrades, fewTrades } from '../../src/host/book-figures.mjs'
import { busyWeek, fixture } from './book-fixture.mjs'

const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-9,a+' is not '+b)
const mark=(session,equity,ewPct)=>({session,equity,ewPct})
const trade=(session,side,code,amount,cost=0)=>({session,side,code,name:code,amount,commission:cost,stamp:0,transfer:0,slippage:0,reason:side==='buy'?'list':'hold'})

test('the account and the equal-weight market are both counted from the account\'s first mark',()=>{
  const line=bookLine([mark('d1',1000,5),mark('d2',1010,1),mark('d3',990,null),mark('d4',1020,-2)],1000)
  // The first day's change of the market came before the account: it is left out. A day without the figure moves nothing.
  assert.deepEqual(line.map(point=>point.session),['d1','d2','d3','d4'])
  for(const [i,pct,ew] of [[0,0,0],[1,1,1],[2,-1,1],[3,2,(1.01*0.98-1)*100]]){near(line[i].pct,pct);near(line[i].ew,ew)}
  assert.deepEqual(bookLine([],1000),[])
})

test('a trade that is over is a purchase with its sale: every cost counted, and the sessions it was held',()=>{
  const sessions=['d1','d2','d3','d4','d5']
  const closed=closedTrades([trade('d2','buy','A',1000,10),trade('d2','buy','B',500,5),trade('d4','sell','A',1100,12),trade('d4','buy','C',300,3),trade('d5','sell','B',400,4),
    // Sold with no purchase on record: not counted.
    trade('d5','sell','Z',100)],sessions)
  assert.deepEqual(closed.map(({code,bought,sold,paid,back,sessions})=>[code,bought,sold,paid,back,sessions]),[['A','d2','d4',1010,1088,2],['B','d2','d5',505,396,3]])
  near(closed[0].pct,(1088/1010-1)*100)
  assert.equal(closed[0].reason,'hold')
  // Bought again after it was sold: a trade of its own.
  assert.deepEqual(closedTrades([trade('d1','buy','A',100),trade('d2','sell','A',90),trade('d3','buy','A',100),trade('d5','sell','A',120)],sessions).map(t=>[t.sessions,t.back>t.paid]),[[1,false],[2,true]])
})

test('the figures: change, the market beside it, the furthest under its own high, and the trades by their count',()=>{
  const marks=[mark('d1',1000,0.5),mark('d2',1100,1),mark('d3',880,-1),mark('d4',990,2)]
  const trades=[trade('d2','buy','A',400,4),trade('d2','buy','B',400,4),trade('d3','sell','A',500,5),trade('d4','sell','B',300,3)]
  const got=bookFigures({settings:{capital:1000},marks,trades})
  assert.deepEqual([got.sessions,got.trades,got.closed,got.gained,got.held,got.few],[4,4,2,50,1.5,true])
  near(got.pct,-1);near(got.ew,(1.01*0.99*1.02-1)*100);near(got.excess,got.pct-got.ew);near(got.drawdown,20)
  // Nothing over yet: the share that gained and the sessions held are not there, and nought is not put in their place.
  const fresh=bookFigures({settings:{capital:1000},marks:[mark('d1',1000,1)],trades:[]})
  assert.deepEqual(fresh,{sessions:1,pct:0,ew:0,excess:0,drawdown:0,trades:0,closed:0,few:true})
  assert.deepEqual(bookFigures({settings:{capital:1000}}),{sessions:0,pct:0,ew:0,excess:0,drawdown:0,trades:0,closed:0,few:true})
  // Twenty over and the count no longer marks them as few.
  const many=Array.from({length:fewTrades},(_,i)=>[trade('d1','buy','S'+i,100),trade('d2','sell','S'+i,101)]).flat()
  assert.equal(bookFigures({settings:{capital:1000},marks,trades:many}).few,false)
  assert.equal(bookFigures({settings:{capital:1000},marks,trades:many.slice(2)}).few,true)
})

test('over a real book the figures agree with its own record',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'book-figures-'))
  const f=fixture(dir,{...busyWeek,now:'2026-03-02 20:00'})
  t.after(async()=>{f.book.close();await rm(dir,{recursive:true,force:true})})
  await f.open({names:2,hold:2})
  for(const day of ['03','04','05','06','09','10'])await f.at('2026-03-'+day+' 20:00')
  const account=await f.account(), got=bookFigures(account)
  assert.equal(got.sessions,account.marks.length)
  near(got.pct,(account.equity/account.settings.capital-1)*100)
  const sales=account.trades.filter(one=>one.side==='sell')
  assert.ok(sales.length>0)
  assert.equal(got.closed,sales.length)
  // Sold after two sessions held, as the account was told to.
  for(const closed of closedTrades(account.trades,account.marks.map(one=>one.session)).filter(one=>one.reason==='hold'))assert.equal(closed.sessions,2)
})
