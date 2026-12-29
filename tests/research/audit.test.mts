import assert from 'node:assert/strict'
import test from 'node:test'
import { holderRow, tableRows } from '../../src/host/cloud.mjs'
import { tradingFactItems, tradingFactsRow } from '../../src/host/trading-facts.mjs'
import { auditProduct, checkFigures, figuresIn } from '../../src/research/audit.mts'
import { holderItems } from '../../src/host/auto-evidence.mjs'
import { holderFields, holderTable } from '../host/holders-fixture.mjs'
import { tradingFields, tradingTable } from '../host/trading-facts-fixture.mjs'

const fin = '2025 年三季报（截至 2025-09-30，2025-10-28 披露）：营业总收入 1309.04 亿元，同比 +6.32%；归母净利润 646.27 亿元，同比 +6.25%；加权 ROE 24.64%；毛利率 91.29%。'
const val = '估值（2026-12-18，TradingAgents-AShare Cloud）：市盈率 TTM 21.35，市净率 7.42，总市值 18234.56 亿元，换手率 0.31%，量比 0.92；近 60 个交易日市盈率 TTM 在 20.10 到 23.80 之间。'
const market = '日线（TradingAgents-AShare Cloud，不复权，2026-06-01 至 2026-12-18，共 140 根）；最新收盘 1452.3（2026-12-18）；近 5 日 +1.20%，近 20 日 -3.45%；20 日均线 1432.50，60 日均线 1468.12；近 20 日日均成交 312 万股，日均振幅 1.85%。'
const flow = '资金流向（近 20 个交易日）：主力（大单 + 特大单）净流入 -12345.00 万元，其中 8 天主力净流入。'

test('only decimals, percentages and money or multiple amounts count as figures', () => {
  const written = (text: string) => figuresIn(text).map(f => f.written)
  assert.deepEqual(written('近 5 日上涨，连续 3 个季度改善，20 日均线上方。'), [])
  assert.deepEqual(written('市盈率 21.35，同比 +6.32%，约 1500 亿元，3 倍。'), ['21.35', '+6.32%', '1500 亿', '3 倍'])
  // Dates, a stock code and an evidence id quoted inline are not figures.
  assert.deepEqual(written('2025-10-28 披露的 2025 年三季报，600519.SH，见 fin-2025-09-30，12 月 18 日收盘。'), [])
  assert.deepEqual(figuresIn('见 fin-2025.5，增长 6.3%', ['fin-2025.5']).map(f => f.written), ['6.3%'])
  // A thousands separator belongs to the number; a comma between two numbers does not.
  assert.deepEqual(written('收入 1,309.04 亿元;PE 21.35,PB 7.42'), ['1,309.04 亿', '21.35', '7.42'])
})

test('a date in the evidence is not a figure it states', () => {
  const table = '逐日行情（2026-12-17 至 2026-12-18，2 个交易日；由近到远）：2026-12-18 1450 1460.5 1441 1452.3 +0.26% 312 万股；2026-12-17 1440 1455 1436.2 1448.5 -0.40% 298 万股。'
  // The table's own figures are verified, each as written.
  assert.deepEqual(checkFigures('12 月 18 日收 1452.3，涨 0.26%，成交 312 万股；前一日跌 0.40%。', [table]), { figures: 4, unverified: [] })
  // 18, 17 and 12 are days and a month here, not percentages or amounts.
  assert.deepEqual(checkFigures('涨幅 18%，放量 17 倍，净流入 12 亿元。', [table]).unverified, ['18%', '17 倍', '12 亿'])
})

test('a figure the cited evidence states is verified, also when rounded', () => {
  assert.deepEqual(checkFigures('收入 1309.04 亿元，同比增长 6.3%，ROE 约 24.6%，毛利率 91.29%。', [fin]),
    { figures: 4, unverified: [] })
  // A round number is checked to the precision it was written with.
  assert.deepEqual(checkFigures('净利润约 650 亿元，总市值约 1.8 万亿。', [fin, val]).unverified, [])
  assert.deepEqual(checkFigures('净利润 700 亿元。', [fin]).unverified, ['700 亿'])
  // A decline written in words still matches the signed figure.
  assert.deepEqual(checkFigures('近 20 日下跌 3.45%。', [market]).unverified, [])
})

test('the digits in an index name are part of the name, not a figure', () => {
  const indices = '指数（2026-11-20）：沪深300收 3954.57 点，当日 -0.76%；中证500收 6006.08 点；中证1000收 5648.63 点；科创50收 1231.09 点；中证A500收 4120.50 点。'
  // An amount that only an index's name would state is not verified by it.
  assert.deepEqual(checkFigures('成交额 500 亿元，占 50%，共 1000.0 亿，300 倍。', [indices]).unverified, ['500 亿', '50%', '1000.0 亿', '300 倍'])
  // The index's own figures are, and its name is not counted as one.
  assert.deepEqual(checkFigures('沪深300 当日 -0.76%、收 3954.57 点，科创50收 1231.09 点，中证A500 收 4120.50。', [indices]), { figures: 4, unverified: [] })
  // A number that follows such a word and is not a name stays a figure.
  assert.deepEqual(checkFigures('上证3533.79 点。', ['上证指数收 3533.79 点']), { figures: 1, unverified: [] })
  assert.deepEqual(checkFigures('上证3533.80 点。', ['上证指数收 3533.79 点']).unverified, ['3533.80'])
})

test('a figure the evidence does not state is reported once, as written', () => {
  assert.deepEqual(checkFigures('净利率 49.37%，市盈率 21.35，净利率 49.37%。', [fin, val]),
    { figures: 3, unverified: ['49.37%'] })
  assert.deepEqual(checkFigures('收入 1309.04 亿元。', []).unverified, ['1309.04 亿'])
})

test('a figure whose sum or difference is written out is worked, when its terms are in the evidence and it is right', () => {
  const fins = ['三季报：毛利率 89.58%，营业总收入 1332.84 亿元。', '年报：毛利率 91.18%。半年报：营业总收入 922.78 亿元。']
  const claim = (text: string) => auditProduct({ kind: 'report', text: '', evidenceIds: [], claims: [{ text, evidenceIds: ['a', 'b'] }] }, fins.map((summary, i) => ({ id: 'ab'[i]!, summary })))
  // As a study on 600519 wrote it.
  assert.deepEqual(claim('两期毛利率相差1.60个百分点（按91.18%减89.58%计，两期期间不同）。'), { figures: 3, worked: 1, unverified: [] })
  assert.deepEqual(claim('三季度单季营收 410.06 亿元（1332.84亿元-922.78亿元=410.06亿元）。'), { figures: 4, worked: 2, unverified: [] })
  // Wrong, not written out, or from a term nobody can trace: still marked.
  assert.deepEqual(claim('相差1.70个百分点（按91.18%减89.58%计）。').unverified.map(f => f.figure), ['1.70个百分点'])
  assert.deepEqual(claim('91.18%、89.58%，相差1.60个百分点。').unverified.map(f => f.figure), ['1.60个百分点'])
  assert.deepEqual(claim('相差1.60个百分点（按93.18%减91.58%计）。').unverified.map(f => f.figure), ['1.60个百分点', '93.18%', '91.58%'])
  // Two figures side by side are no sum, and a percentage is not an amount.
  assert.deepEqual(claim('91.18% -89.58%，1.60%。').unverified.map(f => f.figure), ['1.60%'])
  assert.deepEqual(claim('相差1.60亿元（按91.18%减89.58%计）。').unverified.map(f => f.figure), ['1.60亿'])
  // Said after the working as well as before it, and a fall needs no minus.
  assert.deepEqual(claim('91.18%减89.58%，提升 1.60 个百分点。'), { figures: 3, worked: 1, unverified: [] })
  assert.deepEqual(claim('89.58%减91.18%，下降 1.60 个百分点。'), { figures: 3, worked: 1, unverified: [] })
  assert.deepEqual(claim('净流出 410.06 亿元（922.78亿元-1332.84亿元=-410.06亿元）。'), { figures: 4, worked: 2, unverified: [] })
  // The wrong way round is wrong, unless only the size is stated.
  assert.deepEqual(claim('89.58%减91.18%，提升 1.60 个百分点。').unverified.map(f => f.figure), ['1.60 个百分点'])
  assert.deepEqual(claim('91.18%减89.58%=-1.60%。').unverified.map(f => f.figure), ['-1.60%'])
  assert.deepEqual(claim('89.58%减91.18%，相差 1.60 个百分点。').unverified, [])
  // A figure of the same size that is about something else is not the result.
  assert.deepEqual(claim('1332.84亿元减922.78亿元，另有商誉 410.06 亿元。').unverified.map(f => f.figure), ['410.06 亿'])
  assert.deepEqual(claim('1332.84亿元减922.78亿元。商誉增加 410.06 亿元。').unverified.map(f => f.figure), ['410.06 亿'])
})

test('amounts match across 万 and 亿, percentages and multiples only as written', () => {
  assert.deepEqual(checkFigures('主力净流出 1.23 亿元。', [flow]).unverified, [])
  assert.deepEqual(checkFigures('主力净流出 12345 万元。', [flow]).unverified, [])
  // 0.31% must not pass because 3100 appears somewhere.
  assert.deepEqual(checkFigures('换手率 0.31%。', ['成交 3100 手。']).unverified, ['0.31%'])
})

test('a report is checked claim by claim; the narrative against everything it cites', () => {
  const evidence = [{ id: 'fin-2025-09-30', summary: fin }, { id: 'val-2026-12-18', summary: val }]
  const audit = auditProduct({
    kind: 'report', text: '盈利稳健，估值 21.35 倍处于区间中部。', evidenceIds: ['fin-2025-09-30', 'val-2026-12-18'],
    claims: [
      { text: '三季报归母净利润 646.27 亿元，同比 +6.25%。', evidenceIds: ['fin-2025-09-30'] },
      // Right number, wrong reference: the valuation item does not state the margin; the results item does.
      { text: '毛利率 91.29%，市净率 7.42。', evidenceIds: ['val-2026-12-18'] },
      { text: '净利率约 49.4%。', evidenceIds: ['fin-2025-09-30'] },
    ],
  }, evidence)
  assert.deepEqual(audit, { figures: 6, unverified: [
    { part: 'claim', index: 1, figure: '91.29%', elsewhere: ['fin-2025-09-30'] }, { part: 'claim', index: 2, figure: '49.4%' },
  ] })
})

test('a figure the study holds in evidence the part does not cite is reported with that evidence', () => {
  const evidence = [{ id: 'val-1', summary: val }, ...['brd-1', 'brd-2', 'brd-3', 'brd-4'].map(id => ({ id, summary: '概念：近 5 个交易日主力净流入合计 -14.81 亿元，在 379 个概念中排第 261；市盈率 TTM 中位数 30。' }))]
  const audit = auditProduct({ kind: 'proposal', proposal: {
    evidenceIds: ['val-1'], summary: '估值 21.35 倍。', basis: [], risks: ['板块资金分化：概念近 5 日主力净流入 -14.81亿元。', '估值回到 30 倍，净流出 9.99 亿元。'],
  } }, evidence)
  assert.deepEqual(audit, { figures: 4, unverified: [
    // At most three items are named.
    { part: 'risk', index: 0, figure: '-14.81亿', elsewhere: ['brd-1', 'brd-2', 'brd-3'] },
    // A whole number matches too easily to be traced; a figure no item states is traced nowhere.
    { part: 'risk', index: 1, figure: '30 倍' }, { part: 'risk', index: 1, figure: '9.99 亿' },
  ] })
  // Cited, the same figure is simply verified.
  assert.deepEqual(auditProduct({ kind: 'report', text: '主力净流入 -14.81 亿元。', evidenceIds: ['brd-4'] }, evidence), { figures: 1, unverified: [] })
})

test('older reports without claims and trader proposals are checked against their references', () => {
  const evidence = [{ id: 'e1', summary: val }]
  assert.deepEqual(auditProduct({ kind: 'report', text: '市盈率 21.35，市净率 9.9。', evidenceIds: ['e1'] }, evidence),
    { figures: 2, unverified: [{ part: 'text', figure: '9.9' }] })
  assert.deepEqual(auditProduct({ kind: 'proposal', proposal: {
    evidenceIds: ['e1'], summary: '估值 21.35 倍。', basis: ['市净率 7.42', '股息率 3.5%'], risks: ['换手率仅 0.31%', '估值回到 30 倍'],
  } }, evidence), { figures: 5, unverified: [
    { part: 'basis', index: 1, figure: '3.5%' }, { part: 'risk', index: 1, figure: '30 倍' },
  ] })
  // An unknown reference cites nothing; malformed input is not an error.
  assert.deepEqual(auditProduct({ kind: 'report', text: '市盈率 21.35。', evidenceIds: ['missing'] }, evidence).unverified,
    [{ part: 'text', figure: '21.35', elsewhere: ['e1'] }])
  assert.deepEqual(auditProduct(null, evidence), { figures: 0, unverified: [] })
  // The number in a news item's link is not a figure the news states.
  assert.deepEqual(auditProduct({ kind: 'report', text: '中标 8.5 亿元，成交 2243123 元。', evidenceIds: ['n1'] },
    [{ id: 'n1', summary: '新闻（2026-03-08）：中标 8.5 亿元。原文：https://news.example.com/detail/2243123' }]).unverified,
  [{ part: 'text', figure: '2243123 元' }])
  // Chinese text follows a link without a space: the link ends there, and the figures after it are still stated.
  assert.deepEqual(checkFigures('营收 12.5 亿元，占 22.43%。', ['详见https://news.example.com/22.43，营收12.5亿元']).unverified, ['22.43%'])
})

test('a figure on the holders is found in their items, and one that is not there is flagged', () => {
  const evidence = holderItems(holderRow(tableRows({ code: 0, data: { fields: holderFields, items: holderTable } }), '600519.SH', '2026-12-18'), 'TradingAgents-AShare Cloud')
  const [about, list] = evidence.map((item: { id: string }) => item.id)
  const report = (text: string, ...claims: [string, string[]][]) => auditProduct({ kind: 'report', text, evidenceIds: [about, list], claims: claims.map(([claim, evidenceIds]) => ({ text: claim, evidenceIds })) }, evidence)
  assert.deepEqual(report('截至 2026-09-30，前十大流通股东合计占流通股 75.14%，较上期升 0.17 个百分点。',
    ['香港中央结算有限公司持 1.06 亿股，占流通股 11.73%，较上期增加 320 万股。', [list]], ['股东户数 16.61 万户，较上期下降 3.65%。', [about]]), { figures: 7, unverified: [] })
  assert.deepEqual(report('没有数字。', ['前十大流通股东合计占流通股 82.36%，股东户数下降 9.1%。', [about]]).unverified,
    [{ part: 'claim', index: 0, figure: '82.36%' }, { part: 'claim', index: 0, figure: '9.1%' }])
  // Cited to the wrong one of the two, it is said where it stands.
  assert.deepEqual(report('没有数字。', ['香港中央结算有限公司占流通股 11.73%。', [about]]).unverified, [{ part: 'claim', index: 0, figure: '11.73%', elsewhere: [list] }])
})

test('a figure on who traded the stock is found in its item, and one that is not there is flagged', () => {
  const evidence = tradingFactItems(tradingFactsRow(tableRows({ code: 0, data: { fields: tradingFields, items: tradingTable } }), '600519.SH', '2026-12-18'), 'TradingAgents-AShare Cloud')
  const [list, , blocks, margin] = evidence.map((item: { id: string }) => item.id)
  const report = (...claims: [string, string[]][]) => auditProduct({ kind: 'report', text: '没有数字。', evidenceIds: [], claims: claims.map(([text, evidenceIds]) => ({ text, evidenceIds })) }, evidence)
  assert.deepEqual(report(['2026-12-16 上榜净额 2.66 亿元，占成交额 6.65%。', [list]], ['12 月 10 日的大宗交易较收盘折价 5.00%，成交 2722 万元。', [blocks]],
    ['融资余额 160.20 亿元，较 20 个交易日前增加 1.69%。', [margin]]), { figures: 6, unverified: [] })
  assert.deepEqual(report(['融资余额 171.90 亿元，较 5 个交易日前下降 3.41%。', [margin]]).unverified,
    [{ part: 'claim', index: 0, figure: '171.90 亿' }, { part: 'claim', index: 0, figure: '3.41%' }])
})
