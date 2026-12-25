import assert from 'node:assert/strict'
import test from 'node:test'
import { chipDistribution } from '../../src/host/chips.mjs'

const day=i=>new Date(Date.parse('2025-01-01')+i*86_400_000).toISOString().slice(0,10)
const flat=(from,count,price,turnover,extra={})=>Array.from({length:count},(_,i)=>({date:day(from+i),high:price,low:price,close:price,turnover,...extra}))
const near=(actual,expected,tolerance)=>assert.ok(Math.abs(actual-expected)<=tolerance,actual+' is not within '+tolerance+' of '+expected)

test('too few sessions that state their turnover give no distribution',()=>{
  assert.equal(chipDistribution(flat(0,59,10,2)),null)
  assert.equal(chipDistribution(flat(0,200,10,undefined)),null)
  assert.equal(chipDistribution(undefined),null)
  // Sessions without a turnover are passed over; the rest still count.
  assert.equal(chipDistribution([...flat(0,100,10,undefined),...flat(100,60,10,2)]).known,60)
})

test('what never changed hands is left out, and its size is stated',()=>{
  const got=chipDistribution(flat(0,100,10,1))
  near(got.coverage,(1-0.99**100)*100,0.01)
  assert.deepEqual([got.sessions,got.known,got.from,got.date,got.close],[100,100,day(0),day(99),10])
})

test('chips bought at an earlier price thin out by each session\'s turnover',()=>{
  const got=chipDistribution([...flat(0,100,10,2),...flat(100,30,20,2)])
  const old=(1-0.98**100)*0.98**30, fresh=1-0.98**30, share=old/(old+fresh)
  near(got.avgCost,10*share+20*(1-share),0.05)
  // Nothing cost more than the close.
  near(got.profitPct,100,0.01)
  near(got.coverage,(old+fresh)*100,0.01)
  near(got.band90.low,10,0.05);near(got.band90.high,20,0.05)
  near(got.band90.concentration,(20-10)/(20+10)*100,0.3)
  // Five sessions earlier there were fewer of the new chips.
  const [five,twenty]=got.earlier
  assert.deepEqual([five.sessions,twenty.sessions],[5,20])
  assert.ok(twenty.avgCost<five.avgCost&&five.avgCost<got.avgCost)
  near(got.bands.reduce((sum,band)=>sum+band.pct,0),100,0.2)
  assert.equal(got.bands[0].low,undefined);assert.equal(got.bands.at(-1).high,undefined)
})

test('a close under what most paid leaves little of the float in profit',()=>{
  const got=chipDistribution([...flat(0,100,20,3),...flat(100,5,10,1)])
  assert.ok(got.profitPct<10,String(got.profitPct))
  near(got.peak,20,0.05)
})

test('a session\'s chips lie across its range, most near its typical price',()=>{
  const got=chipDistribution(Array.from({length:120},(_,i)=>({date:day(i),high:11,low:9,close:10,turnover:5})))
  near(got.avgCost,10,0.02);near(got.profitPct,50,1);near(got.peak,10,0.05)
  assert.ok(got.band70.high-got.band70.low<got.band90.high-got.band90.low)
  assert.ok(got.band90.low>9&&got.band90.high<11)
})

test('across an ex-rights day the earlier costs follow the restated close',()=>{
  // Two for one: the float bought at 20 now stands at 10.
  const got=chipDistribution([...flat(0,80,20,2),...flat(80,1,10,2,{preClose:10}),...flat(81,19,10,2,{preClose:10})])
  near(got.avgCost,10,0.02)
  near(got.band90.high-got.band90.low,0,0.03)
  // Without the restated close the same prices are a fall by half.
  const fell=chipDistribution([...flat(0,80,20,2),...flat(80,20,10,2)])
  assert.ok(fell.avgCost>12&&fell.profitPct<50)
})

test('sessions are read in date order whatever order they came in, a day once',()=>{
  const rows=[...flat(0,100,10,2),...flat(100,30,20,2)]
  assert.deepEqual(chipDistribution([...rows].reverse()),chipDistribution(rows))
  assert.deepEqual(chipDistribution([...rows,rows[5]]),chipDistribution(rows))
})
