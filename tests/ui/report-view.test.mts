import assert from 'node:assert/strict'
import test from 'node:test'
import {evidenceDated,evidenceLabel,evidenceParts,evidenceShelf,sentences} from '../../src/ui/report-view.ts'
// The items are built by the Host's own writers, so a change of wording there fails here.
import {boardItems,indexItem,marketContextItem} from '../../src/host/auto-evidence.mjs'

const source='TradingAgents-AShare Cloud'
const market={count:5216,upPct:5.69,medianPct:-5.11,upBig:33,downBig:179,amount:14220,amountAvg5:14077,amountAvg20:16258,
  limitUp:30,limitDown:68,limitBroken:14,limitUpPrev:28,limitDownPrev:83,streak2:4,streak3:2,streakMax:4,streakTop:'甲股份、乙科技',
  prevUpCount:28,prevUpAvg:-2.44,prevUpUpPct:35.71,upPct5:17.39,ret5:-11.65,ret20:-14.56,vsMa20:-10.64,median5:-12.04,median20:-15.98}
const index=(name:string,more={})=>({code:'000001.SH',name,date:'2026-11-20',close:3533.79,pct:-1.23,ret5:-2.77,ret20:-4.25,ret60:-9.48,vsMa20:-2.83,vsMa60:-6.7,offHigh60:-11.35,...more})
const row={date:'2026-11-20',sessions:20,market,kind:'concept',asOf:'2026-09-21',stock:{ret5:-4.17,ret20:-4.13},
  boards:[{name:'动力电池回收',count:90,upPct:5.56,medianPct:-4.16,median5:-9.05,median20:-12.87,rank5:51,rank20:61,total:379}],
  indices:[index('上证指数'),index('创业板指',{close:2212.13,pct:0.5}),index('科创50',{date:'2026-11-19',close:980.1,pct:0}),index('中证1000',{close:6100,pct:undefined})]}
const marketItem=marketContextItem(row,source)!, indices=indexItem(row,source)!, board=boardItems(row,source)[0]
const fin={id:'fin-2026-09-30',summary:'2026 年三季报（截至 2026-09-30，2026-10-21 披露，行业：电池）：营业总收入 4421.37 亿元，同比 +56.19%；归母净利润 645.30 亿元，同比 +31.60%。'}
const daily={id:'market-2026-11-20',summary:'日线（TradingAgents-AShare Cloud，不复权，2026-03-26 至 2026-11-20，共 161 根）；最新收盘 227.78（2026-11-20）；近 5 日 -4.17%，近 20 日 -4.13%。'}
const news={id:'news-56c5',summary:'新闻（2026-12-21，某报）：中油昆仑私募与五粮液基管拟新设合营企业。行业动态：进入公示期。'}
const gap={id:'gap-2026-11-20',summary:'自动取证说明：本次没有公司公告（云端暂未提供）、新闻（这段时间没有）。分析时不要假定这些资料存在，并在结论里说明缺了什么。'}

test('an item reads as its name, where it is from and its facts, split only outside brackets',()=>{
  assert.deepEqual(evidenceParts(daily.summary),{title:'日线',meta:'TradingAgents-AShare Cloud，不复权，2026-03-26 至 2026-11-20，共 161 根',
    facts:['最新收盘 227.78（2026-11-20）','近 5 日 -4.17%，近 20 日 -4.13%']})
  assert.deepEqual(evidenceParts(fin.summary).facts,['营业总收入 4421.37 亿元，同比 +56.19%','归母净利润 645.30 亿元，同比 +31.60%'])
  const parts=evidenceParts(marketItem.summary)
  assert.equal(parts.title,'市场环境')
  // The limit-ups of the session before are in brackets inside one fact.
  assert.ok(parts.facts.includes('收盘涨停 30 只、跌停 68 只（前一交易日涨停 28 只、跌停 83 只），盘中触及涨停但收盘未封住的 14 只'),parts.facts.join('|'))
  assert.equal(parts.facts.at(-1)!.endsWith('。'),false)
  // Text the Host did not write is one fact with no name.
  assert.deepEqual(evidenceParts('新闻（2026-03-08）：公司获大单。正文。原文：https://news.example.com/a?id=1'),
    {title:'新闻',meta:'2026-03-08',facts:['公司获大单。正文'],link:'https://news.example.com/a?id=1'})
  assert.deepEqual(evidenceParts('公司公告称拟回购股份，金额不超过 5 亿元。'),{title:'',meta:'',facts:['公司公告称拟回购股份，金额不超过 5 亿元。']})
})

test('an item is called by what it is, not by its id',()=>{
  assert.equal(evidenceLabel(daily),'日线行情')
  assert.equal(evidenceLabel({id:'val-2026-11-20',summary:'估值（2026-11-20）：市盈率 TTM 12.02。'}),'估值')
  assert.equal(evidenceLabel({id:'hold-2026-09-30',summary:'股东结构（截至 2026-09-30）：股东户数 1 户。'}),'股东结构')
  assert.equal(evidenceLabel({id:'hold-list-2026-09-30',summary:'前十大流通股东（截至 2026-09-30）：1 甲，持 1 股。'}),'前十大流通股东')
  assert.equal(evidenceLabel({id:'flow-2026-11-20',summary:'资金流向（近 20 个交易日）：主力净流入 +13.34 亿元。'}),'资金流向')
  // The day-by-day tables are named apart from the summaries they sit beside; a table's second item says it goes on.
  assert.equal(evidenceLabel({id:'flow-days-2026-11-20',summary:'资金流向逐日（2026-10-23 至 2026-11-20，20 个交易日；由近到远，主力为大单与特大单净流入之和）：2026-11-20 主力 +800 万元。'}),'资金流向逐日')
  assert.equal(evidenceLabel({id:'bars-2026-11-20',summary:'逐日行情（2026-11-09 至 2026-11-20，10 个交易日，TradingAgents-AShare Cloud，不复权；由近到远，每日为开盘、最高、最低、收盘、涨跌幅、成交量）：2026-11-20 16.8 17 16.7 16.9 +0.60% 100 万股。'}),'逐日行情')
  assert.equal(evidenceLabel({id:'bars-2026-11-20-2',summary:'逐日行情（续 2，2026-10-23 至 2026-11-06，10 个交易日，TradingAgents-AShare Cloud，不复权；由近到远，每日为开盘、最高、最低、收盘、涨跌幅、成交量）：2026-11-06 16.8 17 16.7 16.9 +0.60% 100 万股。'}),'逐日行情（续）')
  assert.equal(evidenceLabel(marketItem),'大盘')
  assert.equal(evidenceLabel(indices),'主要指数')
  assert.equal(evidenceLabel(board),'概念 · 动力电池回收')
  assert.equal(evidenceLabel({id:'brd-2026-11-20',summary:'所属概念（按当前成分，2026-11-20）：这只股票不在任何有统计的概念里。'}),'所属概念')
  assert.equal(evidenceLabel({id:'brd-all-2026-11-20',summary:'所属概念一览（2026-11-20）：该股在 90 个有统计的概念里。'}),'所属概念一览')
  assert.equal(evidenceLabel(fin),'2026 年三季报')
  assert.equal(evidenceLabel({id:'fin-2026-09-30',summary:'营收增长。'}),'财报 2026-09-30')
  assert.equal(evidenceLabel(news),'新闻 · 中油昆仑私募与五粮液基管拟新…')
  assert.equal(evidenceLabel({id:'notice-AN1',summary:'公告（2026-03-02，重大事项）：关于回购股份的公告'}),'公告 · 关于回购股份的公告')
  assert.equal(evidenceLabel(gap),'缺少的资料')
  // An id the Host does not write keeps its id.
  assert.equal(evidenceLabel({id:'memo-1',summary:'备忘'}),'memo-1')
})

test('the shelf groups a study\'s evidence by what it is about and leaves the note on gaps out',()=>{
  const shelf=evidenceShelf({evidence:[daily,marketItem,indices,board,fin,news,gap,{id:'memo-1',summary:'备忘'}]})
  assert.deepEqual(shelf.map(g=>[g.name,g.items.map(i=>i.label)]),[
    ['个股',['日线行情','2026 年三季报']],
    ['大盘与板块',['大盘','主要指数','概念 · 动力电池回收']],
    ['公告与新闻',['新闻 · 中油昆仑私募与五粮液基管拟新…']],
    ['其他',['memo-1']]])
  assert.deepEqual(evidenceShelf({}),[])
})

test('a summary is shown a sentence to a line',()=>{
  assert.deepEqual(sentences('现有证据显示：收盘 227.78，近 5 日 -4.17%。市盈率 12.02（区间 11.63 到 21.11。见估值）。\n尚未解决的是：没有公告'),
    ['现有证据显示：收盘 227.78，近 5 日 -4.17%。','市盈率 12.02（区间 11.63 到 21.11。见估值）。','尚未解决的是：没有公告'])
  assert.deepEqual(sentences('一句话'),['一句话'])
  assert.deepEqual(sentences(''),[])
})

test('an item says the day it is of, without the service that gave it',()=>{
  const dated=(summary:string)=>evidenceDated({id:'val-1',summary})
  assert.deepEqual([dated('估值（2026-12-28，TradingAgents-AShare Cloud）：市盈率 12。'),dated('公告（2026-12-28，业绩预告）：标题'),dated('没有抬头')],['2026-12-28','2026-12-28，业绩预告',''])
})
