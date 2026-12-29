import assert from 'node:assert/strict'
import test from 'node:test'
import {answerCards,answerRun,parseAnswerCards,placeCards,type AnswerCards} from '../../src/ui/answer-cards.ts'
import {markdownBlocks} from '../../src/ui/markdown.ts'

const market=[{id:'mkt-2026-12-29',summary:'大盘（2026-12-29）：上涨 63.50%，涨跌中位数 +0.61%；上涨 3312 只、下跌 1765 只。'},
  {id:'mkt-idx-2026-12-29',summary:'指数（2026-12-29）：上证指数收 3562.50 点，当日 +0.25%。'}]
const row=(name:string,value:number)=>({name,text:'+'+value+'%',value})
const boards={id:'boards',title:'概念涨跌',when:'2026-12-29',groups:[{name:'当日',lead:[row('电子身份证',4.08),row('网络安全',3.91)],trail:[]}]}
const stock=(symbol:string)=>({symbol,asOf:'2026-12-29',chart:null,evidence:[{id:'val-2026-12-29',summary:'估值（2026-12-29）：市净率 3.68；市销率 TTM 4.51。'},
  {id:'flow-2026-12-29',summary:'资金流向（2026-12-29）：主力净流入 -1.74 亿元。'},{id:'hold-2026-09-30',summary:'股东结构（2026-09-30）：股东户数 41,234 户。'}]})
const cards=(over:Partial<AnswerCards>):AnswerCards=>({evidence:[],stocks:[],lists:[],...over})
const keys=(value:AnswerCards,text='')=>answerCards(value,text).map(card=>card.key)

test('what the Host read is taken in; a part of another shape is left out',()=>{
  const none=()=>null
  assert.deepEqual(parseAnswerCards({evidence:market,stocks:[stock('300687.SZ')],lists:[boards]},none),cards({evidence:market,stocks:[stock('300687.SZ')],lists:[boards]}))
  assert.equal(parseAnswerCards({evidence:[{id:1}],stocks:[{symbol:'x'}],lists:[{...boards,groups:[]}]},none),null)
  assert.equal(parseAnswerCards(null,none),null)
})

test('the market and a ranking are drawn as read, a stock by its valuation and what the answer states',()=>{
  assert.deepEqual(keys(cards({evidence:market,lists:[boards]})),['index','list/boards'])
  assert.deepEqual(keys(cards({stocks:[stock('300687.SZ')]})),['300687.SZ/val'])
  assert.deepEqual(keys(cards({stocks:[stock('300687.SZ')]}),'主力净流出 1.74 亿元'),['300687.SZ/val','300687.SZ/flow'])
  // Of two stocks an equal figure could be either's.
  const two=cards({stocks:[stock('300687.SZ'),stock('600519.SH')]})
  assert.deepEqual(keys(two,'主力净流出 1.74 亿元'),['300687.SZ/val','600519.SH/val'])
  assert.deepEqual(answerRun(two).evidence,[])
})

test('one figure equal to a board\'s does not bring the boards in; two do',()=>{
  const held=stock('600519.SH'),value=cards({stocks:[{...held,evidence:[...held.evidence,{id:'brd-1-2026-12-29',summary:'所属板块「白酒」（2026-12-29）：成员 20 只，近 5 日涨跌中位数 +1.70%，近 20 日 +3.25%。'}]}]})
  assert.deepEqual(keys(value,'较最高价低 1.70%'),['600519.SH/val'])
  assert.deepEqual(keys(value,'白酒近 5 日 +1.70%、近 20 日 +3.25%'),['600519.SH/val','600519.SH/board'])
})

test('a card stands after the part of the answer that speaks of it',()=>{
  const shown=answerCards(cards({evidence:market,lists:[boards]}),''), at=(text:string)=>[...placeCards(markdownBlocks(text),shown)].map(([i,list])=>[i,list.map(card=>card.key)])
  assert.deepEqual(at('## 大盘\n\n上证指数收 3562.50 点。\n\n再一段。\n\n## 概念\n\n电子身份证和网络安全靠前。'),[[2,['index']],[4,['list/boards']]])
  // A line all in bold heads a part as a heading does.
  assert.deepEqual(at('**大盘**\n\n上证指数收 3562.50 点。\n\n**概念**\n\n电子身份证和网络安全靠前。'),[[1,['index']],[3,['list/boards']]])
  // The close stands in the chips' item too: its card waits for the part on the chips.
  const evidence=[{id:'bar-2026-12-29',summary:'日线行情（2026-12-29）：最新收盘 1532.00。'},{id:'chip-2026-12-29',summary:'筹码分布（2026-12-29）：平均成本 1354.51，收盘 1532.00。'}]
  const drawn=answerCards(cards({stocks:[{symbol:'600519.SH',asOf:'2026-12-29',chart:null,evidence}]}),'收盘 1532.00，平均成本 1354.51')
  const chips=[...placeCards(markdownBlocks('**走势**\n\n收盘 1532.00 元。\n\n**筹码**\n\n平均成本 1354.51 元。'),drawn)].flatMap(([i,list])=>list.filter(card=>card.kind==='chip').map(()=>i))
  assert.deepEqual(chips,[3])
  // Before a word is written they stand alone, and one the answer never speaks of comes last.
  assert.deepEqual(at(''),[[-1,['index','list/boards']]])
  assert.deepEqual(at('今天收涨。\n\n没有别的。'),[[1,['index','list/boards']]])
})
