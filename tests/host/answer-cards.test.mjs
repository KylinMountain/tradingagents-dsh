import assert from 'node:assert/strict'
import test from 'node:test'
import { boardsCards, marketCards, membersCards, spotCards, withCards } from '../../src/host/answer-cards.mjs'

const boards={date:'2026-12-29',kind:'concept',boards:Array.from({length:15},(_,i)=>({name:'概念'+i,count:20,medianPct:i-7,upPct:50+i,median5:-i,...(i<2?{median20:i}:{}),mainNet5:i*10000}))}

test('the boards are ranked by each span, those that lead apart from those that trail',()=>{
  const {lists:[list]}=boardsCards(boards,'最近哪些概念强')
  assert.deepEqual([list.id,list.title,list.when],['boards-concept','概念涨跌','2026-12-29，共 15 个，成员涨跌的中位数'])
  assert.deepEqual(list.groups.map(g=>[g.name,g.lead.length,g.trail.length]),[['近 20 日',2,0],['近 5 日',8,5],['当日',8,5],['主力 5 日净额',8,0]])
  const day=list.groups[2]
  assert.deepEqual(day.lead[0],{name:'概念14',text:'+7.00%',value:7,note:'上涨 64%'})
  assert.deepEqual(day.trail[0],{name:'概念0',text:'-7.00%',value:-7,note:'上涨 50%'})
  assert.equal(list.groups[3].lead[0].text,'+14.00 亿元')
  // A question about today opens on today.
  assert.equal(boardsCards(boards,'今天哪些概念最强').lists[0].groups[0].name,'当日')
  assert.equal(boardsCards(null),undefined)
  assert.equal(membersCards({date:'2026-12-29',board:{name:'白酒'},members:[{name:'甲',pct:1.5}]}).lists[0].title,'白酒成员')
})

test('a snapshot says its time; nothing read is nothing to draw',()=>{
  assert.deepEqual(spotCards('spot-indices','指数，盘中',[{name:'上证指数',pct_chg:.25,price:3562.5,trade_time:'2026-12-29 14:05:00'}],'pct_chg').lists[0],
    {id:'spot-indices',title:'指数，盘中',when:'2026-12-29 14:05',groups:[{name:'当日',lead:[{name:'上证指数',text:'+0.25%',value:.25,note:'3562.5'}],trail:[]}]})
  assert.equal(spotCards('spot-indices','指数，盘中',[],'pct_chg'),undefined)
  assert.equal(marketCards(undefined),undefined)
  assert.deepEqual(marketCards({date:'2026-12-29',facts:['上涨 63.50%'],indices:'指数（2026-12-29）：上证指数收 3562.50 点。'}).evidence.map(e=>e.id),['mkt-2026-12-29','mkt-idx-2026-12-29'])
})

test('two boards read for one answer both keep their card',()=>{
  const of=name=>membersCards({date:'2026-12-29',board:{name},members:[{name:'甲',pct:1.5}]})
  assert.deepEqual(withCards(withCards(withCards(undefined,of('白酒')),of('半导体')),of('白酒')).lists.map(list=>list.title),['白酒成员','半导体成员'])
})

test('reads of one message add up, and the same thing read twice is kept once',()=>{
  const a=withCards(undefined,{lists:[{id:'boards',title:'一'}]}), b=withCards(a,{lists:[{id:'boards',title:'二'}],evidence:[{id:'mkt-1',summary:'x'}]})
  assert.deepEqual(b,{evidence:[{id:'mkt-1',summary:'x'}],stocks:[],lists:[{id:'boards',title:'二'}]})
})
