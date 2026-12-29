import assert from 'node:assert/strict'
import test from 'node:test'
import {tableRows} from '../../src/host/cloud.mjs'
import {tradingFactItems,tradingFactsRow} from '../../src/host/trading-facts.mjs'
import {familyOf,flowItem,gatheredFamilies} from '../../src/ui/desk-model.ts'
import {evidenceLabel} from '../../src/ui/report-view.ts'
import {cardsOf} from '../../src/ui/study-stream.ts'
import {balanceLine,tradingFacts} from '../../src/ui/trading-facts.ts'
import {balances,block as trade,listed,listOnly,tradingFields,tradingTable,window,windows} from '../host/trading-facts-fixture.mjs'

const evidence=(items:unknown[]):{id:string;summary:string}[]=>tradingFactItems(tradingFactsRow(tableRows({code:0,data:{fields:tradingFields,items}}),'600519.SH','2026-12-18'),'TradingAgents-AShare Cloud')

test('the card reads back what the items state, and leaves out a kind the stock has none of',()=>{
  const {list,block,margin}=tradingFacts({evidence:evidence(tradingTable)})
  assert.equal(list?.sessions,'20')
  assert.deepEqual(list?.rows[0],{day:'12-16',reason:'日涨幅偏离值达到7%的前5只证券',value:2.66e8,net:'+2.66 亿元',seats:'机构专用 买 2 席、卖 1 席'})
  assert.equal(list?.rows.length,3)
  assert.deepEqual(block?.rows.map(row=>row.against),['折价 5.00%','折价 5.00%','与收盘持平','溢价 1.53%'])
  assert.equal(block?.left,'1')
  assert.deepEqual(block?.rows[0],{day:'12-10',price:'1361.05',against:'折价 5.00%',amount:'2722 万元',buyer:'机构专用',seller:'中信证券上海分公司'})
  assert.deepEqual(margin?.now,{day:'2026-12-17',text:'160.20 亿元',value:1.602e10})
  assert.deepEqual(margin?.moves.map(move=>[move.name,move.text]),[['较 5 个交易日前','-1.23 亿元（-0.76%）'],['较 20 个交易日前','+2.66 亿元（+1.69%）']])
  assert.deepEqual([margin?.series.length,margin?.series.at(-1)?.day],[12,'2026-12-17'])
  assert.deepEqual(Object.keys(tradingFacts({evidence:evidence(listOnly)})),['list'])
  assert.deepEqual(tradingFacts({evidence:[{id:'flow-2026-12-18',summary:'资金流向：无。'}]}),{})
})

test('what the items had no room for is counted, and a price a cent from the close is not at it',()=>{
  const day=(i:number)=>'202612'+String(18-i).padStart(2,'0')
  const many=evidence([windows[0],windows[1],...Array.from({length:10},(_,i)=>listed(day(i),'日涨幅偏离值达到7%的前5只证券')),...Array.from({length:20},()=>trade('20261210',1361.05,1432.68,-5,20000))])
  const {list,block}=tradingFacts({evidence:many})
  assert.deepEqual([list!.rows.length+Number(list!.left),block!.rows.length+Number(block!.left)],[10,20])
  assert.equal(tradingFacts({evidence:evidence(listOnly)}).list?.left,undefined)
  const near=evidence([windows[0],windows[1],trade('20261210',1432.65,1432.68,0,1000)])
  assert.equal(tradingFacts({evidence:near}).block?.rows[0].against,'折价不足 0.01%')
  const off=tradingFacts({evidence:evidence([window('margin','20260928','20261217',59,0),...balances.slice(9)])}).margin
  assert.deepEqual([off?.off,off?.now.day,off?.moves],[true,'2026-12-04',[]])
})

test('they are the money family\'s, beside the flow item and never taken for it',()=>{
  const items=evidence(tradingTable), sum={id:'flow-2026-12-18',summary:'资金流向（近 20 个交易日）：主力净流入。'}
  assert.deepEqual([...new Set(items.map(item=>familyOf(item.id)))],['flow'])
  assert.deepEqual(items.map(item=>evidenceLabel(item)),['龙虎榜','龙虎榜席位','大宗交易','融资融券'])
  assert.equal(flowItem({evidence:[...items,sum]}),sum)
  assert.equal(flowItem({evidence:items}),undefined)
  assert.deepEqual(cardsOf({evidence:[sum,...items]}),['flow'])
  assert.deepEqual(gatheredFamilies({timeline:[{id:'1',kind:'evidence_collected',at:'2026-12-18T10:00:00Z',category:'trading',outcome:'ok',count:4}]}),['flow'])
})

test('the balance is drawn from its lowest to its highest, and two points make no line',()=>{
  const at=(value:number)=>({day:'2026-12-17',text:'',value})
  assert.equal(balanceLine([at(1),at(3),at(2)]),'M0 100L50 0L100 50')
  assert.equal(balanceLine([at(2),at(2),at(2)]),'M0 50L50 50L100 50')
  assert.equal(balanceLine([at(1),at(3)]),undefined)
})
