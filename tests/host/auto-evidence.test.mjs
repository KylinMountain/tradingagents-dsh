import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { autoEvidence, evidenceFor, marketSummary, moneyflowItem, movePct } from '../../src/host/auto-evidence.mjs'

const day=i=>new Date(Date.parse('2026-01-01')+i*86_400_000).toISOString().slice(0,10)
const chart={symbol:'600000.SH',asOf:'2026-03-09',source:'TradingAgents Cloud',adjustment:'unadjusted',
  bars:Array.from({length:70},(_,i)=>({date:day(i),open:10+i/10,high:10.5+i/10,low:9.5+i/10,close:10+i/10,volume:1_000_000}))}

async function fixture(t,{now='2026-03-10T02:00:00Z',exRights}={}) {
  const dir=await mkdtemp(join(tmpdir(),'ta-evidence-'))
  t.after(()=>rm(dir,{recursive:true,force:true}))
  const calls=[]
  const state={results:[
      {period:'2025-09-30',published:'2025-10-30',revenue:5e9,revenueYoY:12.5,profit:8e8,profitYoY:-3.2,eps:0.42,roe:6.1,grossMargin:31.2},
      {period:'2025-12-31',published:'2026-04-20',revenue:7e9,profit:1e9},
    ],notices:[{id:'AN1',date:'2026-03-02',title:'关于回购股份的公告',kind:'重大事项'},{id:'AN0',date:'2025-10-01',title:'太早的公告'}],
    news:'down',
    valuation:[{date:'2026-03-10',peTtm:99},{date:'2026-03-06',peTtm:30.5,pb:4.2,totalMv:2.5e7,turnover:0.8}],
    flow:[{date:'2026-03-06',small:-100,medium:-50,large:300,extraLarge:500,net:650}]}
  const source={source:'TradingAgents Cloud',configured:()=>true,
    async valuation(){calls.push('valuation');return state.valuation},
    async moneyflow(){calls.push('moneyflow');return state.flow},
    async results(){calls.push('results');return state.results},
    async notices(){calls.push('notices');return state.notices},
    async news(){calls.push('news');if(state.news==='down')throw Error('down');return state.news},
    async stocks(){calls.push('stocks');return [{symbol:'600519.SH',name:'贵州茅台'}]},
    ...(exRights?{async exRights(input){calls.push(['exRights',input.symbol,input.start,input.end]);if(exRights==='down')throw Error('down');return exRights}}:{})}
  let clock=Date.parse(now)
  return {calls,state,cache:autoEvidence({directory:dir,source,clock:()=>clock}),setNow:v=>{clock=Date.parse(v)}}
}

test('the price summary states what the pinned bars show',()=>{
  const item=marketSummary(chart)
  assert.equal(item.id,'market-'+day(69))
  assert.equal(item.publishedOn,day(69))
  assert.match(item.summary,/^日线（TradingAgents Cloud，不复权，2026-01-01 至 2026-03-11，共 70 根）；最新收盘 16\.9/)
  assert.match(item.summary,/近 5 日 \+3\.05%/)
  assert.match(item.summary,/20 日均线 [\d.]+，60 日均线 [\d.]+/)
  assert.match(item.summary,/近 20 日日均成交 100 万股/)
  assert.equal(marketSummary(null),null)
  assert.equal(marketSummary({...chart,bars:chart.bars.slice(0,1)}),null)
})

// A 10-for-10 bonus issue on day 66: every price from there on is half of what it would have been.
const split={...chart,bars:chart.bars.map((bar,i)=>i<66?bar:{...bar,open:bar.open/2,high:bar.high/2,low:bar.low/2,close:bar.close/2})}
const bonus=[{date:day(66),preClose:8.25}]

test('across an ex-rights day the moves allow for it and the prices stay as traded',()=>{
  // Read off the unadjusted closes, the bonus issue is a fall by half.
  assert.match(marketSummary(split).summary,/近 5 日 -48\.48%，近 20 日 -43\.29%，近 60 日 -22\.48%/)
  const item=marketSummary(split,bonus)
  // With the restated previous close the moves are those of the same stock without the issue.
  assert.match(item.summary,/近 5 日 \+3\.05%，近 20 日 \+13\.42%，近 60 日 \+55\.05%；其间 2026-03-08（前收盘由 16\.5 调整为 8\.25）除权除息，以上涨跌幅已按此折算，价格、均线和最高最低仍是不复权的成交价；/)
  assert.match(item.summary,/不复权.*最新收盘 8\.45/)
  assert.equal(movePct(chart.bars,64,69).toFixed(2),movePct(split.bars,64,69,bonus).toFixed(2))
  // A day before the windows, a day that is not a bar, and bars that are already adjusted change nothing.
  const plain=marketSummary(chart).summary
  assert.equal(marketSummary(chart,[{date:day(5),preClose:5},{date:'2026-06-01',preClose:1},{date:day(0),preClose:1}]).summary,plain)
  assert.equal(marketSummary({...chart,adjustment:'qfq'},[{date:day(66),preClose:8.25}]).summary,marketSummary({...chart,adjustment:'qfq'}).summary)
  // Known, and none: nothing to add.
  assert.equal(marketSummary(chart,[]).summary,plain)
})

test('the ex-rights days are asked for once with the chart\'s range and kept; not knowing them leaves the bars as they are',async t=>{
  const f=await fixture(t,{exRights:[...bonus,{date:'2026-03-10',preClose:1}]})
  const got=await f.cache.collect({symbol:'600000.SH',asOf:'2026-03-09',chart:split})
  assert.deepEqual(f.calls.filter(Array.isArray),[['exRights','600000.SH','2026-01-01','2026-03-09']])
  // Nothing past the research date.
  assert.deepEqual(got.exRights,bonus)
  assert.match(got.items[0].summary,/近 5 日 \+3\.05%.*除权除息/)
  await f.cache.collect({symbol:'600000.SH',asOf:'2026-03-09',chart:split})
  assert.equal(f.calls.filter(Array.isArray).length,1,'kept with the day\'s evidence')
  // A source that fails or cannot tell: the item stays the unadjusted one and says nothing about ex-rights days.
  const down=await fixture(t,{exRights:'down'})
  const bare=await down.cache.collect({symbol:'600000.SH',asOf:'2026-03-09',chart:split})
  assert.equal(bare.exRights,undefined)
  assert.match(bare.items[0].summary,/近 5 日 -48\.48%/)
  assert.ok(!bare.items[0].summary.includes('除权除息'))
})

test('money flow states the main orders, says when the small ones only mirror them, and leaves out the source\'s other net figure',()=>{
  // As the exchange data is: each size's buys and sells, so the sizes net to zero.
  const rows=Array.from({length:6},(_,i)=>({date:'2026-03-0'+(6-i),small:300,medium:200,large:i<2?-800:100,extraLarge:i<2?300:-600,net:9999}))
  assert.equal(moneyflowItem(rows,'TradingAgents Cloud').summary,
    '资金流向（近 6 个交易日，2026-03-01 至 2026-03-06，TradingAgents Cloud）：主力（大单 + 特大单）净流入 -3000 万元，其中特大单 -1800 万元、大单 -1200 万元；'+
    '6 个交易日中 0 天主力净流入；中小单净流入 +3000 万元（各档按挂单金额划分，净额相加为零，所以与主力相抵）；最近 5 个交易日主力净流入 -2500 万元，其中 0 天净流入。')
  // Sizes that do not net to zero are stated without that remark; a row with no sizes is not a day of flow.
  const odd=moneyflowItem([{date:'2026-03-06',small:-100,medium:-50,large:300,extraLarge:500,net:650},{date:'2026-03-05',net:10}]).summary
  assert.equal(odd,'资金流向（近 1 个交易日，2026-03-06 至 2026-03-06）：主力（大单 + 特大单）净流入 +800 万元，其中特大单 +500 万元、大单 +300 万元；1 个交易日中 1 天主力净流入；中小单净流入 -150 万元。')
  assert.equal(moneyflowItem([{date:'2026-03-05',net:10}]),null)
})

test('a study gathers each kind, names what is missing, and never looks past its date',async t=>{
  const f=await fixture(t)
  const got=await f.cache.collect({symbol:'600000.SH',asOf:'2026-03-09',chart})
  assert.deepEqual(got.items.map(i=>i.id),['market-'+day(69),'val-2026-03-06','flow-2026-03-06','fin-2025-09-30','notice-AN1','gap-2026-03-09'])
  assert.equal(got.items[1].summary,'估值（2026-03-06，TradingAgents Cloud）：市盈率 TTM 30.50，市净率 4.20，总市值 2500.00 亿元，换手率 0.80%。')
  assert.match(got.items[2].summary,/主力（大单 \+ 特大单）净流入 \+800 万元/)
  assert.match(got.items[3].summary,/^2025 年三季报（截至 2025-09-30，2025-10-30 披露）：营业总收入 50\.00 亿元，同比 \+12\.50%；归母净利润 8\.00 亿元，同比 -3\.20%/)
  assert.equal(got.items[4].summary,'公告（2026-03-02，重大事项）：关于回购股份的公告')
  assert.match(got.items.at(-1).summary,/本次没有新闻（来源暂时取不到）/)
  assert.deepEqual(got.coverage,{market:'available',valuation:'available',moneyflow:'available',fundamentals:'available',announcements:'available',news:'missing'})
  assert.deepEqual(got.collection.map(c=>[c.kind,c.status,c.count]),
    [['market','ok',70],['valuation','ok',1],['moneyflow','ok',1],['fundamentals','ok',1],['announcements','ok',1],['news','unavailable',0]])
  assert.match(got.version,/^auto-[0-9a-f]{32}$/)
  // Fresh cache: no second fetch.
  const calls=f.calls.length
  const again=await f.cache.collect({symbol:'600000.SH',asOf:'2026-03-09',chart})
  assert.equal(f.calls.length,calls)
  assert.equal(again.version,got.version)
  // An hour later the incomplete result is fetched again.
  f.state.news=[{id:'N1',date:'2026-03-08',title:'公司获大单',source:'某报',text:'正文'.repeat(200)},{id:'N2',date:'2026-03-20',title:'未来的新闻'}]
  f.setNow('2026-03-10T03:30:00Z')
  const later=await f.cache.collect({symbol:'600000.SH',asOf:'2026-03-09',chart})
  assert.ok(later.items.some(i=>i.id==='news-N1'&&i.summary.length<=600))
  assert.ok(!later.items.some(i=>i.id==='news-N2'))
  assert.ok(!later.items.some(i=>i.id.startsWith('gap-')))
  // A complete past date is reused without refetching, even later.
  const count=f.calls.length
  f.setNow('2026-03-20T03:30:00Z')
  await f.cache.collect({symbol:'600000.SH',asOf:'2026-03-09',chart})
  assert.equal(f.calls.length,count)
})

test('nothing gathered means no study; stock names refresh in the background',async t=>{
  const f=await fixture(t)
  f.state.results=[];f.state.notices=[];f.state.news=[];f.state.valuation=[];f.state.flow=[]
  assert.equal(await f.cache.collect({symbol:'600001.SH',asOf:'2026-03-09',chart:null}),undefined)
  const partial=await f.cache.collect({symbol:'600002.SH',asOf:'2026-03-09',chart})
  assert.match(partial.items.at(-1).summary,/估值（这段时间没有）、资金流向（这段时间没有）、财务业绩（这段时间没有）、公司公告（这段时间没有）、新闻（这段时间没有）/)
  assert.equal(await f.cache.collect({symbol:'830799.BJ',asOf:'2026-03-09',chart}),undefined)
  assert.deepEqual(await f.cache.stockRows(),[])
  await new Promise(r=>setTimeout(r,20))
  assert.deepEqual(await f.cache.stockRows(),[{symbol:'600519.SH',name:'贵州茅台'}])
  assert.equal(f.calls.filter(c=>c==='stocks').length,1)
})

test('each analyst gets the kinds it works with; imported packets go to everyone',()=>{
  const items=['market-2026-03-09','mkt-2026-03-09','brd-885001TI','brd-885002TI','flow-2026-03-09','fin-2025-09-30','notice-AN1','news-N1','gap-2026-03-09'].map(id=>({id,summary:id}))
  const ids=role=>evidenceFor(role,items).map(i=>i.id)
  assert.deepEqual(ids('market_analyst'),['market-2026-03-09','mkt-2026-03-09','brd-885001TI','brd-885002TI','gap-2026-03-09'])
  assert.deepEqual(ids('fundamentals_analyst'),['brd-885001TI','brd-885002TI','fin-2025-09-30','notice-AN1','gap-2026-03-09'])
  assert.deepEqual(ids('news_analyst'),['notice-AN1','news-N1','gap-2026-03-09'])
  // The market's line goes to the seats that read prices and money; the boards' to those who compare.
  assert.deepEqual(ids('volume_price_analyst'),['market-2026-03-09','mkt-2026-03-09','flow-2026-03-09','gap-2026-03-09'])
  assert.deepEqual(ids('smart_money_analyst'),['market-2026-03-09','mkt-2026-03-09','brd-885001TI','brd-885002TI','flow-2026-03-09','gap-2026-03-09'])
  assert.deepEqual(ids('macro_analyst'),['market-2026-03-09','mkt-2026-03-09','brd-885001TI','brd-885002TI','fin-2025-09-30','news-N1','gap-2026-03-09'])
  assert.deepEqual(ids('bull_researcher'),items.map(i=>i.id))
  assert.deepEqual(evidenceFor('news_analyst',items.filter(i=>!/^(news|notice)/.test(i.id))).length,items.length-2)
  const imported=[{id:'source1',summary:'x'},{id:'market-1',summary:'y'}]
  assert.equal(evidenceFor('market_analyst',imported),imported)
})
