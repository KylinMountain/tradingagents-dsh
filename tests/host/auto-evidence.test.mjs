import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { autoEvidence, barDayItems, boardItems, chipItem, evidenceFor, indexItem, marketContextItem, marketStateHistoryWords, marketStateLine, marketStateWords, marketSummary, moneyflowDayItems, moneyflowItem, movePct, shelfKindOf, shelve } from '../../src/host/auto-evidence.mjs'

const day=i=>new Date(Date.parse('2026-01-01')+i*86_400_000).toISOString().slice(0,10)
const chart={symbol:'600000.SH',asOf:'2026-03-09',source:'TradingAgents-AShare Cloud',adjustment:'unadjusted',
  bars:Array.from({length:70},(_,i)=>({date:day(i),open:10+i/10,high:10.5+i/10,low:9.5+i/10,close:10+i/10,volume:1_000_000}))}

async function fixture(t,{now='2026-03-10T02:00:00Z',exRights,context,indices}={}) {
  const dir=await mkdtemp(join(tmpdir(),'ta-evidence-'))
  // Stock names are saved in the background, so a file can land while the directory is being removed.
  t.after(()=>rm(dir,{recursive:true,force:true,maxRetries:5,retryDelay:20}))
  const calls=[]
  const state={results:[
      {period:'2025-09-30',published:'2025-10-30',revenue:5e9,revenueYoY:12.5,profit:8e8,profitYoY:-3.2,eps:0.42,roe:6.1,grossMargin:31.2},
      {period:'2025-12-31',published:'2026-04-20',revenue:7e9,profit:1e9},
    ],notices:[{id:'AN1',date:'2026-03-02',title:'关于回购股份的公告',kind:'重大事项'},{id:'AN0',date:'2025-10-01',title:'太早的公告'}],
    news:'down',
    valuation:[{date:'2026-03-10',peTtm:99},{date:'2026-03-06',peTtm:30.5,pb:4.2,totalMv:2.5e7,turnover:0.8}],
    flow:[{date:'2026-03-06',small:-100,medium:-50,large:300,extraLarge:500,net:650}]}
  const source={source:'TradingAgents-AShare Cloud',configured:()=>true,
    async valuation(){calls.push('valuation');return state.valuation},
    async moneyflow(){calls.push('moneyflow');return state.flow},
    async results(){calls.push('results');return state.results},
    async notices(){calls.push('notices');return state.notices},
    async news(){calls.push('news');if(state.news==='down')throw Error('down');return state.news},
    async stocks(){calls.push('stocks');return [{symbol:'600519.SH',name:'贵州茅台'}]},
    ...(context?{async context(){calls.push('context');return [context]}}:{}),
    ...(indices?{async indices(input){calls.push(['indices',input.asOf]);if(state.indices==='down')throw Error('down');return state.indices}}:{}),
    ...(exRights?{async exRights(input){calls.push(['exRights',input.symbol,input.start,input.end]);if(exRights==='down')throw Error('down');return exRights}}:{})}
  let clock=Date.parse(now)
  return {calls,state,cache:autoEvidence({directory:dir,source,clock:()=>clock}),setNow:v=>{clock=Date.parse(v)}}
}

test('a study takes the most relevant news; a check of what is new gets all of the stock\'s own',async t=>{
  const f=await fixture(t)
  f.state.news=[...Array.from({length:9},(_,i)=>({id:'N'+i,date:i===8?'2026-03-09':'2026-03-01',title:'公司新闻'+i})),{id:'R1',date:'2026-03-09',title:'别家公司',text:'行业动态：别家公司的事。'}]
  const ask=async extra=>(await f.cache.collect({symbol:'600000.SH',asOf:'2026-03-09',chart,...extra})).items.map(i=>i.id).filter(id=>id.startsWith('news-'))
  assert.deepEqual(await ask(),Array.from({length:8},(_,i)=>'news-N'+i))
  assert.deepEqual(await ask({everyNews:true}),['news-N8',...Array.from({length:8},(_,i)=>'news-N'+i)])
  // The check keeps nothing of its own: a study after it is as before.
  assert.equal((await ask()).length,8)
})

test('the price summary states what the pinned bars show',()=>{
  const item=marketSummary(chart)
  assert.equal(item.id,'market-'+day(69))
  assert.equal(item.publishedOn,day(69))
  assert.match(item.summary,/^日线（TradingAgents-AShare Cloud，不复权，2026-01-01 至 2026-03-11，共 70 根）；最新收盘 16\.9/)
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
  assert.equal(moneyflowItem(rows,'TradingAgents-AShare Cloud').summary,
    '资金流向（近 6 个交易日，2026-03-01 至 2026-03-06，TradingAgents-AShare Cloud）：主力（大单 + 特大单）净流入 -3000 万元，其中特大单 -1800 万元、大单 -1200 万元；'+
    '6 个交易日中 0 天主力净流入；中小单净流入 +3000 万元（各档按挂单金额划分，净额相加为零，所以与主力相抵）；最近 5 个交易日主力净流入 -2500 万元，其中 0 天净流入。')
  // Sizes that do not net to zero are stated without that remark; a row with no sizes is not a day of flow.
  const odd=moneyflowItem([{date:'2026-03-06',small:-100,medium:-50,large:300,extraLarge:500,net:650},{date:'2026-03-05',net:10}]).summary
  assert.equal(odd,'资金流向（近 1 个交易日，2026-03-06 至 2026-03-06）：主力（大单 + 特大单）净流入 +800 万元，其中特大单 +500 万元、大单 +300 万元；1 个交易日中 1 天主力净流入；中小单净流入 -150 万元。')
  assert.equal(moneyflowItem([{date:'2026-03-05',net:10}]),null)
})

test('the day-by-day tables give each of the last twenty sessions, the newest first, and go on in a second item when one is too long',()=>{
  const [table,...more]=barDayItems(chart)
  assert.equal(more.length,0)
  assert.deepEqual([table.id,table.publishedOn],['bars-'+day(69),day(69)])
  const [head,body]=table.summary.split('：')
  assert.equal(head,'逐日行情（'+day(50)+' 至 '+day(69)+'，20 个交易日，TradingAgents-AShare Cloud，不复权；由近到远，每日为开盘、最高、最低、收盘、涨跌幅、成交量）')
  const rows=body.replace(/。$/,'').split('；'), last=chart.bars[69]
  assert.equal(rows.length,20)
  assert.equal(rows[0],[last.date,last.open,last.high,last.low,last.close,'+0.60%','100 万股'].join(' '))
  assert.ok(rows.at(-1).startsWith(day(50)+' '))
  // The session of a bonus issue is stated against the restated previous close, and says so; without it the row is the fall as traded.
  const row=(items,date)=>items[0].summary.split('：')[1].split('；').find(line=>line.startsWith(date))
  assert.match(row(barDayItems(split,bonus),day(66)),/ \+0\.61%[^；]* 万股（除权除息日，涨跌幅按调整后的前收盘计）$/)
  assert.match(row(barDayItems(split),day(66)),/ -49\.70% 100 万股$/)
  // The first session of a short chart has no session before it.
  const two=barDayItems({...chart,bars:chart.bars.slice(0,2)})[0].summary
  assert.match(two,/2 个交易日/)
  assert.match(two,/；2026-01-01 10 10\.5 9\.5 10 — 100 万股。$/)
  assert.deepEqual(barDayItems({...chart,bars:chart.bars.slice(0,1)}),[])
  assert.deepEqual(barDayItems(null),[])
  // Long rows: the table goes on in a second item, every session in one of them and each item inside the limit.
  const dear={...chart,bars:chart.bars.map(bar=>({...bar,open:bar.open*1234.567,high:bar.high*1234.567,low:bar.low*1234.567,close:bar.close*1234.567,volume:bar.volume*98765}))}
  const parts=barDayItems(dear)
  assert.deepEqual(parts.map(item=>item.id),['bars-'+day(69),'bars-'+day(69)+'-2'])
  assert.ok(parts.every(item=>item.summary.length<=1200))
  assert.match(parts[1].summary,/^逐日行情（续 2，/)
  const sessions=parts.flatMap(item=>item.summary.split('：')[1].replace(/。$/,'').split('；').map(line=>line.slice(0,10)))
  assert.deepEqual(sessions,Array.from({length:20},(_,i)=>day(69-i)))
  assert.ok(parts[0].summary.includes(day(50)+' 至 ')===false&&parts[1].summary.includes(day(50)+' 至 '))

  // Money flow: the sessions its summary adds up, a session each.
  const flows=Array.from({length:6},(_,i)=>({date:'2026-03-0'+(6-i),small:300,medium:200,large:i<2?-800:100,extraLarge:i<2?300:-600,net:9999}))
  const [daily,...rest]=moneyflowDayItems([...flows,{date:'2026-02-27',net:10}],'TradingAgents-AShare Cloud')
  assert.equal(rest.length,0)
  assert.equal(daily.id,'flow-days-2026-03-06')
  assert.equal(daily.summary,'资金流向逐日（2026-03-01 至 2026-03-06，6 个交易日，TradingAgents-AShare Cloud；由近到远，主力为大单与特大单净流入之和）：'
    +'2026-03-06 主力 -500 万元（特大单 +300 万元、大单 -800 万元）；2026-03-05 主力 -500 万元（特大单 +300 万元、大单 -800 万元）；'
    +['2026-03-04','2026-03-03','2026-03-02','2026-03-01'].map(date=>date+' 主力 -500 万元（特大单 -600 万元、大单 +100 万元）').join('；')+'。')
  // A session with one size only is stated without the split; a single session is what the summary already says.
  assert.match(moneyflowDayItems([{date:'2026-03-06',large:25000},{date:'2026-03-05',extraLarge:-300,large:100}])[0].summary,/：2026-03-06 主力 \+2\.50 亿元；2026-03-05 主力 -200 万元（特大单 -300 万元、大单 \+100 万元）。$/)
  assert.deepEqual(moneyflowDayItems(flows.slice(0,1)),[])
})

test('a study gathers each kind, names what is missing, and never looks past its date',async t=>{
  const f=await fixture(t)
  const got=await f.cache.collect({symbol:'600000.SH',asOf:'2026-03-09',chart})
  // The day-by-day prices follow the price summary; one session of money flow is no table.
  assert.deepEqual(got.items.map(i=>i.id),['market-'+day(69),'bars-'+day(69),'val-2026-03-06','flow-2026-03-06','fin-2025-09-30','notice-AN1','gap-2026-03-09'])
  assert.deepEqual(got.items[1],barDayItems(chart)[0])
  got.items.splice(1,1)
  assert.equal(got.items[1].summary,'估值（2026-03-06，TradingAgents-AShare Cloud）：市盈率 TTM 30.50，市净率 4.20，总市值 2500.00 亿元，换手率 0.80%。')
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
  f.state.news=[{id:'N1',date:'2026-03-08',title:'公司获大单',source:'某报',text:'正文'.repeat(400),url:'https://news.example.com/1'},{id:'N0',date:'2026-03-09',title:'短讯',text:''},{id:'N2',date:'2026-03-20',title:'未来的新闻'}]
  f.setNow('2026-03-10T03:30:00Z')
  const later=await f.cache.collect({symbol:'600000.SH',asOf:'2026-03-09',chart})
  // Nearly the whole text of a flash item, and where it was published, which a cut never reaches; the newest leads.
  assert.deepEqual(later.items.filter(i=>i.id.startsWith('news-')).map(i=>i.id),['news-N0','news-N1'])
  assert.match(later.items.find(i=>i.id==='news-N1').summary,/^新闻（2026-03-08，某报）：公司获大单。(正文){239}正…。原文：https:\/\/news\.example\.com\/1$/)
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
  for(let i=0;i<200&&!(await f.cache.stockRows()).length;i++)await new Promise(r=>setTimeout(r,10))
  assert.deepEqual(await f.cache.stockRows(),[{symbol:'600519.SH',name:'贵州茅台'}])
  assert.equal(f.calls.filter(c=>c==='stocks').length,1)
})

// The whole market at a session, as a service without the turnover, price-limit and index figures sends it.
const breadth={count:5123,upPct:62.31,medianPct:0.45,upBig:54,downBig:3,upPct5:51.2,ret5:1.23,ret20:-2.1,vsMa20:0.85,median5:0.9,median20:-3.4}
const sentiment={amount:12345.4,amountAvg5:11800,amountAvg20:10900.6,limitUp:62,limitDown:3,limitBroken:18,limitUpPrev:45,limitDownPrev:12,
  streak2:14,streak3:5,streakMax:6,streakTop:'甲股份、乙科技',prevUpCount:44,prevUpAvg:2.1,prevUpUpPct:68}
const index=(name,more={})=>({code:'000001.SH',name,date:'2026-03-06',close:3912.34,pct:-0.31,ret5:-1.2,ret20:2.4,ret60:5.1,vsMa20:-0.8,vsMa60:1.2,offHigh60:-4.1,...more})
const main=['上证指数','深证成指','创业板指','科创50','沪深300','中证500','中证1000']

test('the market item states turnover, the price limits and yesterday\'s limit-ups as numbers, each only when it was sent',()=>{
  const item=(market,sessions=20)=>marketContextItem({date:'2026-03-06',sessions,market},'TradingAgents-AShare Cloud').summary
  const before='市场环境（2026-03-06，沪深 5123 只成交，TradingAgents-AShare Cloud）：上涨 62.31%，涨跌中位数 +0.45%；涨幅不低于 9.8% 的 54 只、跌幅不低于 9.8% 的 3 只；'
  const after='近 5 个交易日平均上涨占比 51.20%；全市场等权指数近 5 个交易日 +1.23%、近 20 个交易日 -2.10%，收盘高于 20 日均值 0.85%；个股涨跌中位数近 5 个交易日 +0.90%、近 20 个交易日 -3.40%。'
  // A row from an older service, or one cached before these figures existed, reads as it always did.
  assert.equal(item(breadth),before+after)
  const facts=market=>{
    const text=item({...breadth,...market})
    assert.ok(text.startsWith(before)&&text.endsWith(after),text)
    return text.slice(before.length,-after.length)
  }
  assert.equal(facts(sentiment),'两市成交额 12345 亿元，近 5 个交易日日均 11800 亿元、近 20 个交易日日均 10901 亿元；'
    +'收盘涨停 62 只、跌停 3 只（前一交易日涨停 45 只、跌停 12 只），盘中触及涨停但收盘未封住的 18 只；'
    +'涨停股中连续涨停 2 天及以上的 14 只、3 天及以上的 5 只，最长连续 6 天（甲股份、乙科技）；'
    +'前一交易日涨停、当日有成交的 44 只当日平均 +2.10%，其中 68.00% 上涨；')
  // Turnover without its means, and with one of them; the longer mean is over the service's window.
  assert.equal(facts({amount:9876}),'两市成交额 9876 亿元；')
  assert.equal(facts({amount:9876,amountAvg20:10900}),'两市成交额 9876 亿元，近 20 个交易日日均 10900 亿元；')
  assert.match(item({...breadth,amount:9876,amountAvg20:10900},30),/两市成交额 9876 亿元，近 30 个交易日日均 10900 亿元；/)
  assert.equal(facts({amountAvg5:11800,amountAvg20:10900}),'')
  // The limit counts without the previous session or the ones that did not hold; one count alone says nothing.
  assert.equal(facts({limitUp:62,limitDown:3}),'收盘涨停 62 只、跌停 3 只；')
  assert.equal(facts({limitUp:0,limitDown:0,limitBroken:0,limitUpPrev:45}),'收盘涨停 0 只、跌停 0 只，盘中触及涨停但收盘未封住的 0 只；')
  assert.equal(facts({limitUp:62,limitBroken:18,limitUpPrev:45,limitDownPrev:12}),'')
  // Runs: the longest only when there is one, the names only when they came.
  assert.equal(facts({streak2:14,streak3:5,streakMax:6}),'涨停股中连续涨停 2 天及以上的 14 只、3 天及以上的 5 只，最长连续 6 天；')
  assert.equal(facts({streak2:0,streak3:0,streakMax:1,streakTop:'甲股份'}),'涨停股中连续涨停 2 天及以上的 0 只、3 天及以上的 0 只；')
  assert.equal(facts({streak2:14,streakMax:6,streakTop:'甲股份'}),'')
  // Yesterday's limit-ups: nothing without a mean or when none of them traded.
  assert.equal(facts({prevUpCount:44,prevUpAvg:-1.5}),'前一交易日涨停、当日有成交的 44 只当日平均 -1.50%；')
  assert.equal(facts({prevUpCount:44,prevUpUpPct:68}),'')
  assert.equal(facts({prevUpCount:0,prevUpAvg:0,prevUpUpPct:0}),'')
  // Facts only: nothing here names a state of the market.
  assert.doesNotMatch(item({...breadth,...sentiment}),/情绪|冰点|高潮|强势|弱势|弱市|牛市|熊市|看多|看空|偏多|偏空|风险偏好/)
  assert.equal(marketContextItem({date:'2026-03-06',market:sentiment}),null)
})

test('the indices are one item: each index at its own session, with the figures it has',()=>{
  const row={date:'2026-03-06',indices:[index('上证指数'),index('沪深300',{date:'2026-03-05',close:4625.1,pct:0.52,ret5:1.1,ret20:undefined,vsMa60:undefined,offHigh60:0}),
    index('中证1000',{close:6100,pct:undefined,ret5:undefined,ret20:undefined,ret60:-3,vsMa20:undefined,vsMa60:2.5,offHigh60:undefined}),
    index('创业板指',{close:2100.5,pct:undefined,ret5:undefined,ret20:undefined,ret60:undefined,vsMa20:undefined,vsMa60:undefined,offHigh60:undefined})]}
  const item=indexItem(row,'TradingAgents-AShare Cloud')
  // The item is dated by the newest session among them; an index behind it says its own.
  assert.deepEqual([item.id,item.publishedOn],['mkt-idx-2026-03-06','2026-03-06'])
  assert.equal(item.summary,'指数（2026-03-06，TradingAgents-AShare Cloud）：上证指数收 3912.34 点，当日 -0.31%，'
    +'近 5 个交易日 -1.20%、近 20 个交易日 +2.40%、近 60 个交易日 +5.10%，收盘低于 20 日均值 0.80%、高于 60 日均值 1.20%，较近 60 个交易日最高收盘 -4.10%；'
    +'沪深300（2026-03-05）收 4625.10 点，当日 +0.52%，近 5 个交易日 +1.10%、近 60 个交易日 +5.10%，收盘低于 20 日均值 0.80%，收盘是近 60 个交易日的最高收盘；'
    +'中证1000收 6100.00 点，近 60 个交易日 -3.00%，收盘高于 60 日均值 2.50%；创业板指收 2100.50 点。')
  assert.ok(indexItem({indices:[index('上证指数')]}).summary.startsWith('指数（2026-03-06）：上证指数收 3912.34 点，'))
  // No indices, or none that can be stated: no item.
  for(const none of [undefined,{},{date:'2026-03-06'},{indices:[]},{indices:'x'},{indices:[null,{name:'上证指数',date:'2026-03-06'},{name:'',date:'2026-03-06',close:1},index('上证指数',{date:'20260306'})]}])
    assert.equal(indexItem(none,'TradingAgents-AShare Cloud'),null)
  // The seven of them fit one item; were there more than fit, whole indices are left off the end and no figure is cut.
  const seven=indexItem({indices:main.map(name=>index(name,{date:name==='科创50'?'2026-03-05':'2026-03-06',close:12345.67,ret20:-12.4,ret60:25.1}))},'TradingAgents-AShare Cloud').summary
  assert.ok(seven.length<1200&&main.every(name=>seven.includes(name+(name==='科创50'?'（2026-03-05）':'')+'收 12345.67 点')),seven)
  const many=indexItem({indices:Array.from({length:12},(_,i)=>index('指数'+'甲乙丙丁戊己庚辛壬癸子丑'[i]))},'TradingAgents-AShare Cloud').summary
  assert.ok(many.length<=1200&&many.endsWith('较近 60 个交易日最高收盘 -4.10%。')&&many.includes('指数甲收')&&!many.includes('指数丑收'),many)
  assert.doesNotMatch(seven,/情绪|强势|弱势|牛市|熊市|看多|看空|偏多|偏空|突破|新高|新低/)
})

test('a kept market row without the indices asks for them alone, now and then, and keeps what it gets',async t=>{
  const row={date:'2026-03-06',sessions:20,market:breadth,kind:'concept',asOf:'2026-03-05',stock:{},boards:[]}
  const f=await fixture(t,{context:row,indices:true})
  // Every kind answered, so the day's evidence is kept once the day is past.
  Object.assign(f.state,{news:[],indices:'down'})
  const study=async()=>(await f.cache.collect({symbol:'600000.SH',asOf:'2026-03-09',chart})).items.map(i=>i.id).filter(id=>id.startsWith('mkt-'))
  const asked=()=>f.calls.filter(call=>call[0]==='indices').length
  // Just fetched: the source asked for the indices with the row, so they are not asked for again.
  assert.deepEqual([await study(),asked()],[['mkt-2026-03-06'],0])
  // Later the row is kept as it is, and the indices alone are asked for. They fail: once, not on every study.
  f.setNow('2026-03-10T04:00:00Z')
  assert.deepEqual([await study(),asked()],[['mkt-2026-03-06'],1])
  assert.deepEqual([await study(),asked()],[['mkt-2026-03-06'],1])
  // Asked again after a while, they come, with one past the research date that is not stated, and are kept.
  f.setNow('2026-03-10T06:00:00Z')
  f.state.indices=[index('上证指数'),index('北证50',{date:'2026-03-10'})]
  assert.deepEqual([await study(),asked()],[['mkt-2026-03-06','mkt-idx-2026-03-06'],2])
  f.setNow('2026-03-12T06:00:00Z')
  f.state.indices='down'
  assert.deepEqual([await study(),asked()],[['mkt-2026-03-06','mkt-idx-2026-03-06'],2])
  // Nothing else was fetched again, and no unit was spent.
  assert.equal(f.calls.filter(call=>call==='context').length,1)
  assert.deepEqual(f.calls.filter(call=>typeof call==='string').sort(),['context','moneyflow','news','notices','results','valuation'])
})

test('a study puts the indices after the market, keeps the newest session only up to its date, and stays inside the packet',async t=>{
  // A stock in more concepts than fit, with every other kind full.
  const board=i=>({code:String(885000+i)+'.TI',name:'概念'+i,count:120,total:380,upPct:71.43,medianPct:0.3,upBig:3,median5:1.8,median20:2.6,rank5:12,rank20:i,
    mainNet5:-52000,mainRank:9,mainTotal:108,mainUp:25,mainCount:42,mainTop:-12000,mainTopSelf:false,peMedian:5.6,peCount:40,pbMedian:0.62,pbCount:42,
    rank20In:7,rankCount:42,peers5:1.6,peers20:2.2,peRank:30,pbRank:33})
  const context=boards=>({date:'2026-03-06',sessions:20,market:{...breadth,...sentiment},kind:'concept',asOf:'2026-03-05',stock:{ret5:2.5,ret20:6.1,pe:6.9,pb:0.71},
    boards:Array.from({length:boards},(_,i)=>board(i+1)),
    indices:[...main.map(name=>index(name)),index('北证50',{date:'2026-03-10'})]})
  const f=await fixture(t,{context:context(90)})
  f.state.results=['2025-09-30','2025-06-30','2025-03-31','2024-12-31','2024-09-30'].map(period=>({period,published:'2025-10-30',revenue:5e9,revenueYoY:12.5,profit:8e8,profitYoY:-3.2,eps:0.42,roe:6.1,grossMargin:31.2}))
  f.state.notices=Array.from({length:12},(_,i)=>({id:'AN'+i,date:'2026-03-02',title:'关于回购股份的公告'.repeat(8),kind:'重大事项'}))
  f.state.news=Array.from({length:10},(_,i)=>({id:'N'+i,date:'2026-03-08',title:'公司获大单',source:'某报',text:'正文'.repeat(20)}))
  const got=await f.cache.collect({symbol:'600000.SH',asOf:'2026-03-09',chart})
  const ids=got.items.map(i=>i.id)
  assert.deepEqual(ids.slice(0,7),['market-'+day(69),'bars-'+day(69),'val-2026-03-06','flow-2026-03-06','mkt-2026-03-06','mkt-idx-2026-03-06','brd-all-2026-03-06'])
  // An index dated after the research date is not stated, even from a cached row.
  const indices=got.items[5].summary
  assert.ok(main.every(name=>indices.includes(name+'收 '))&&!indices.includes('北证50'),indices)
  // 27 items of the other kinds, the day-by-day prices and the two of the market: three lines name the 90 concepts, and 18 of them have room for an item.
  assert.equal(ids.filter(id=>id.startsWith('brd-all-')).length,3)
  assert.equal(ids.filter(id=>/^brd-\d/.test(id)).length,18)
  assert.equal(got.items.length,49)
  assert.ok(got.items.every(i=>i.summary.length<=1200))
  assert.ok(Buffer.byteLength(JSON.stringify({symbol:got.symbol,asOf:got.asOf,version:got.version,items:got.items,coverage:got.coverage,chart}))<48_000)
  assert.deepEqual(got.collection.find(c=>c.kind==='context'),{kind:'context',status:'ok',count:23,source:'TradingAgents-AShare Cloud'})
  // With long news the bytes run out before the places do, and the packet is still inside both.
  const long=await fixture(t,{context:context(90)})
  Object.assign(long.state,f.state,{news:f.state.news.map(row=>({...row,text:'正文'.repeat(200)}))})
  const heavy=await long.cache.collect({symbol:'600000.SH',asOf:'2026-03-09',chart})
  assert.ok(heavy.items.length<49&&heavy.items.some(i=>i.id==='mkt-idx-2026-03-06'),String(heavy.items.length))
  assert.ok(Buffer.byteLength(JSON.stringify({symbol:heavy.symbol,asOf:heavy.asOf,version:heavy.version,items:heavy.items,coverage:heavy.coverage,chart}))<48_000)
  // With something missing the note on it takes the last place, and the packet is still 50 items at most.
  const gap=await fixture(t,{context:context(90)})
  Object.assign(gap.state,f.state,{valuation:[]})
  const short=await gap.cache.collect({symbol:'600000.SH',asOf:'2026-03-09',chart})
  assert.deepEqual([short.items.length,short.items.at(-1).id,short.items.filter(i=>/^brd-\d/.test(i.id)).length],[50,'gap-2026-03-09',19])
  // Where there are places for them all, twenty concepts still get an item each.
  assert.equal(boardItems(context(45),'TradingAgents-AShare Cloud').filter(i=>/^brd-\d/.test(i.id)).length,20)
  assert.equal(boardItems(context(45),'TradingAgents-AShare Cloud',26_000,10).length,10)
  assert.equal(boardItems(context(8),'TradingAgents-AShare Cloud',26_000,5).filter(i=>/^brd-\d/.test(i.id)).length,4)
  // A row cached before the indices existed gives the market and the boards, and no item for the indices.
  const {indices:_,...older}=context(3)
  const plain=await (await fixture(t,{context:{...older,market:breadth}})).cache.collect({symbol:'600000.SH',asOf:'2026-03-09',chart})
  assert.deepEqual(plain.items.map(i=>i.id).filter(id=>/^(mkt|brd)-/.test(id)),['mkt-2026-03-06','brd-885001TI','brd-885002TI','brd-885003TI'])
  assert.ok(!plain.items.some(i=>i.id.startsWith('gap-')&&/指数|市场与板块/.test(i.summary)))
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

test('each kind is told of as it comes in, before the next is asked for',async t=>{
  const f=await fixture(t)
  const seen=[]
  const got=await f.cache.collect({symbol:'600000.SH',asOf:'2026-03-09',chart},undefined,(kind,items)=>seen.push([kind,items.map(i=>i.id),f.calls.length]))
  // While fetching, in the order of the calls; then once more as the study is given them.
  assert.deepEqual(seen.slice(0,5),[['valuation',['val-2026-03-06'],1],['moneyflow',['flow-2026-03-06'],2],
    ['fundamentals',['fin-2025-09-30'],3],['announcements',['notice-AN1'],4],['news',[],5]])
  assert.deepEqual(seen.slice(5).flatMap(([,ids])=>ids),got.items.map(i=>i.id).filter(id=>!/^(market|bars|gap)-/.test(id)))
})
test('evidence is split into what a seat is handed and what it may ask for, a line an item',()=>{
  const items=[
    {id:'market-2026-03-09',summary:'收盘 16.90 元。'},
    {id:'bars-2026-03-09',summary:'逐日行情（2026-02-06 至 2026-03-09，20 个交易日，TradingAgents-AShare Cloud，不复权；由近到远，每日为开盘、最高、最低、收盘、涨跌幅、成交量）：2026-03-09 16.8 17 16.7 16.9 +0.60% 100 万股。'},
    {id:'val-2026-03-09',summary:'估值（2026-03-09）：市盈率 TTM 20.00。'},
    {id:'flow-2026-03-09',summary:'资金流向（近 20 个交易日，2026-02-06 至 2026-03-09）：主力净流入 +1.00 亿元。'},
    {id:'flow-days-2026-03-09',summary:'资金流向逐日（2026-02-06 至 2026-03-09，20 个交易日；由近到远，主力为大单与特大单净流入之和）：2026-03-09 主力 +800 万元（特大单 +500 万元、大单 +300 万元）。'},
    {id:'mkt-2026-03-09',summary:'市场环境（2026-03-09，沪深 5000 只成交）：上涨 60.00%。'},
    {id:'mkt-idx-2026-03-09',summary:'指数（2026-03-09）：上证指数收 3000.00 点。'},
    {id:'brd-885001',summary:'概念（固态电池，按当前成分，120 只成交，2026-03-09）：当日上涨 70.00%。'},
    {id:'fin-2025-12-31',summary:'2025 年年报（截至 2025-12-31，2026-03-01 披露）：营业总收入 9.00 亿元。'},
    {id:'fin-2025-09-30',summary:'2025 年三季报（截至 2025-09-30，2025-10-28 披露）：营业总收入 6.00 亿元。'},
    {id:'notice-a1',summary:'公告（2026-03-02，回购）：关于回购股份的公告'},
    {id:'news-n1',summary:'新闻（2026-03-08，财联社）：公司中标大单。金额 12 亿元，占去年收入 8%。'},
    {id:'gap-2026-03-09',summary:'自动取证说明：本次没有估值。'},
  ]
  const {base,shelf}=shelve(items)
  // Handed over: the price, the valuation, the newest results and the note on what is missing.
  assert.deepEqual(base.map(item=>item.id),['market-2026-03-09','val-2026-03-09','fin-2025-12-31','gap-2026-03-09'])
  assert.deepEqual(shelf.map(group=>[group.kind,group.name,group.items.map(item=>item.id)]),[
    ['bars','逐日行情',['bars-2026-03-09']],['flow','资金流向',['flow-2026-03-09','flow-days-2026-03-09']],
    ['mkt','市场环境与指数',['mkt-2026-03-09','mkt-idx-2026-03-09']],['brd','所属板块',['brd-885001']],
    ['fin','财务业绩',['fin-2025-09-30']],['notice','公司公告',['notice-a1']],['news','新闻',['news-n1']]])
  // A line says what an item is and gives none of its figures; an announcement's line is its title, a news item's its headline.
  const title=id=>shelf.flatMap(group=>group.items).find(item=>item.id===id).title
  assert.equal(title('flow-2026-03-09'),'资金流向（近 20 个交易日，2026-02-06 至 2026-03-09）')
  // A table's line says which sessions it covers and what a row holds.
  assert.equal(title('bars-2026-03-09'),'逐日行情（2026-02-06 至 2026-03-09，20 个交易日，TradingAgents-AShare Cloud，不复权；由近到远，每日为开盘、最高、最低、收盘、涨跌幅、成交量）')
  assert.equal(title('flow-days-2026-03-09'),'资金流向逐日（2026-02-06 至 2026-03-09，20 个交易日；由近到远，主力为大单与特大单净流入之和）')
  assert.equal(title('fin-2025-09-30'),'2025 年三季报（截至 2025-09-30，2025-10-28 披露）')
  assert.equal(title('notice-a1'),'公告（2026-03-02，回购）：关于回购股份的公告')
  assert.equal(title('news-n1'),'新闻（2026-03-08，财联社）：公司中标大单')
  assert.ok(shelf.flatMap(group=>group.items).every(item=>item.title.length<=120))
  assert.deepEqual(['flow-1','flow-days-1','bars-1','mkt-idx-1','market-1','val-1','gap-1','source1'].map(shelfKindOf),['flow','flow','bars','mkt',undefined,undefined,undefined,undefined])
  // An imported packet has no kinds and goes whole, and so does evidence with nothing to leave on the shelf.
  assert.equal(shelve([...items,{id:'source1',summary:'x'}]),undefined)
  assert.equal(shelve(items.filter(item=>['market-2026-03-09','val-2026-03-09','fin-2025-12-31'].includes(item.id))),undefined)
  assert.equal(shelve(undefined),undefined)
})


const chipRow={date:'2026-03-06',from:'2023-03-07',sessions:728,known:728,coverage:86.42,close:12.5,avgCost:11.8,profitPct:62.31,peak:11.6,
  band90:{low:10.2,high:13.9,concentration:15.35},band70:{low:10.9,high:13.1,concentration:9.17},
  earlier:[{sessions:5,avgCost:11.75,profitPct:58.02},{sessions:20,avgCost:11.6,profitPct:40.1}],
  bands:[{high:10,pct:1},{low:10,high:11,pct:20.04},{low:11,high:12,pct:38},{low:12,high:13,pct:25.5},{low:13,high:14,pct:14.46},{low:14,pct:1}]}

test('the chip item states the estimate as facts, and how far back it reaches',()=>{
  assert.equal(chipItem(chipRow,'TradingAgents-AShare Cloud').summary,
    '筹码分布（2026-03-06，按 2023-03-07 起 728 个交易日的日线与换手率估算，TradingAgents-AShare Cloud）：'
    +'收盘 12.50，平均成本 11.80，收盘高于平均成本 5.93%；获利盘 62.31%（成本低于收盘的筹码占比）；'
    +'90% 的筹码成本在 10.20 到 13.90 之间，集中度 15.35%；70% 的筹码成本在 10.90 到 13.10 之间，集中度 9.17%；筹码最密集的价位约 11.60；'
    +'5 个交易日前平均成本 11.75、获利盘 58.02%；20 个交易日前平均成本 11.60、获利盘 40.10%；'
    +'各价位的筹码占比由低到高为 10.00 以下 1.0%、10.00 至 11.00 20.0%、11.00 至 12.00 38.0%、12.00 至 13.00 25.5%、13.00 至 14.00 14.5%、14.00 以上 1.0%；'
    +'这些交易日的换手累计覆盖流通筹码的 86.4%，更早买入而其间没有换手的不在估算之内；'
    +'估算方法是每个交易日换手的筹码按当日价格区间计入、原有筹码按比例减少，集中度为区间上下沿之差除以两者之和（越小越集中），除权除息前的成本已折算到最新价格，这不是登记结算的持仓数据。')
  assert.equal(chipItem(chipRow).id,'chip-2026-03-06')
  assert.match(chipItem({...chipRow,close:11,avgCost:12.5}).summary,/收盘低于平均成本 12\.00%/)
  // Nothing is said of a row that states no cost; what a row leaves out is left out.
  assert.equal(chipItem({date:'2026-03-06',close:12.5}),null)
  assert.equal(chipItem(undefined),null)
  const bare=chipItem({date:'2026-03-06',close:12.5,avgCost:11.8,profitPct:62.31}).summary
  assert.match(bare,/^筹码分布（2026-03-06，按日线与换手率估算）：收盘 12\.50，平均成本 11\.80，收盘高于平均成本 5\.93%；获利盘 62\.31%（成本低于收盘的筹码占比）；估算方法是/)
})

test('a picture too long for an item is told in wider bands, never cut',()=>{
  const inner=Array.from({length:40},(_,i)=>({low:1000+i*25,high:1025+i*25,pct:2.45}))
  const long={...chipRow,close:1500,avgCost:1480,peak:1475,band90:{low:1050,high:1950,concentration:30},band70:{low:1150,high:1850,concentration:23.33},
    bands:[{high:1000,pct:1},...inner,{low:2000,pct:1}]}
  const {summary}=chipItem(long,'TradingAgents-AShare Cloud')
  assert.ok(summary.length<=1200&&!summary.includes('…'),String(summary.length))
  // Two bands side by side are told as one: the ends stay, and the shares still add up.
  assert.match(summary,/1000\.00 以下 1\.0%、1000\.00 至 1050\.00 4\.9%、1050\.00 至 1100\.00 4\.9%/)
  assert.match(summary,/1950\.00 至 2000\.00 4\.9%、2000\.00 以上 1\.0%；/)
})

test('a source that works out chips adds them to a study; one that does not is not missed',async t=>{
  const f=await fixture(t)
  const without=await f.cache.collect({symbol:'600000.SH',asOf:'2026-03-09',chart})
  assert.equal(without.items.some(item=>item.id.startsWith('chip-')),false)
  assert.equal(Object.hasOwn(without.coverage,'chips'),false)
  assert.doesNotMatch(without.items.at(-1).summary,/筹码/)

  const dir=await mkdtemp(join(tmpdir(),'ta-evidence-'))
  t.after(()=>rm(dir,{recursive:true,force:true,maxRetries:5,retryDelay:20}))
  let rows=[chipRow], asked
  const source={source:'TradingAgents-AShare Cloud',configured:()=>true,
    async valuation(){return []},async moneyflow(){return []},async results(){return []},async notices(){return []},async news(){return []},
    async chips(input){asked=input;if(rows==='down')throw Error('down');return rows}}
  const seen=[]
  const got=await autoEvidence({directory:dir,source,clock:()=>Date.parse('2026-03-10T02:00:00Z')}).collect({symbol:'600000.SH',asOf:'2026-03-09',chart},undefined,(kind,items)=>seen.push([kind,items.length]))
  assert.deepEqual(asked,{symbol:'600000.SH',asOf:'2026-03-09'})
  const at=got.items.findIndex(item=>item.id==='chip-2026-03-06')
  assert.ok(at>0)
  assert.equal(got.coverage.chips,'available')
  assert.deepEqual(got.collection.find(step=>step.kind==='chips'),{kind:'chips',status:'ok',count:728,source:'TradingAgents-AShare Cloud'})
  assert.ok(seen.some(([kind,count])=>kind==='chips'&&count===1))
  // On the shelf for the analyst who reads on demand, and with the seats that read prices and money.
  assert.deepEqual(shelve(got.items).shelf.find(group=>group.kind==='chip').items,[{id:'chip-2026-03-06',title:'筹码分布（2026-03-06，按 2023-03-07 起 728 个交易日的日线与换手率估算，TradingAgents-AShare Cloud）'}])
  assert.equal(shelfKindOf('chip-2026-03-06'),'chip')
  for(const role of ['market_analyst','volume_price_analyst','smart_money_analyst'])assert.ok(evidenceFor(role,got.items).some(item=>item.id==='chip-2026-03-06'),role)
  assert.equal(evidenceFor('news_analyst',[...got.items,{id:'news-1',summary:'新闻'}]).some(item=>item.id==='chip-2026-03-06'),false)

  // A stock with too little history, or a source that fails, is a named gap.
  for(const [state,why] of [[[],'筹码分布（这段时间没有）'],['down','筹码分布（来源暂时取不到）']]){
    rows=state
    const other=await mkdtemp(join(tmpdir(),'ta-evidence-'))
    t.after(()=>rm(other,{recursive:true,force:true,maxRetries:5,retryDelay:20}))
    const gap=await autoEvidence({directory:other,source,clock:()=>Date.parse('2026-03-10T02:00:00Z')}).collect({symbol:'600000.SH',asOf:'2026-03-09',chart})
    assert.equal(gap.coverage.chips,'missing')
    assert.ok(gap.items.at(-1).summary.includes(why),gap.items.at(-1).summary)
  }
})

test('the market\'s state is told with the rule and the figures that met it',()=>{
  const row={date:'2026-12-21',key:'rising',sessions:2,since:'2026-12-18',vsMa20:3.24,maChange:1.04,band:0.5}
  assert.deepEqual(marketStateWords(row),{date:'2026-12-21',name:'上升',sessions:2,since:'2026-12-18',band:0.5,
    rule:'全市场等权指数的 20 日均线比 5 个交易日前高 1.04%，算向上（变动不到 0.5% 算走平）；收盘在均线上方，相差 3.24%。均线向上、收盘在均线上方，归为「上升」'})
  assert.equal(marketStateLine(marketStateWords(row)),'市场状态（2026-12-21 收盘）：上升，已持续 2 个交易日（自 2026-12-18）。'+marketStateWords(row).rule+'。')
  for(const [key,vsMa20,maChange,end] of [['range',2.47,-0.02,'低 0.02%，算走平（变动不到 0.5% 算走平）；收盘在均线上方，相差 2.47%。均线走平，归为「震荡」'],
    ['rebound',2.26,-0.53,'低 0.53%，算向下（变动不到 0.5% 算走平）；收盘在均线上方，相差 2.26%。均线向下、收盘在均线上方，归为「反弹」'],
    ['falling',-1.76,-0.96,'低 0.96%，算向下（变动不到 0.5% 算走平）；收盘在均线下方，相差 1.76%。均线向下、收盘在均线下方，归为「下跌」']])
    assert.ok(marketStateWords({...row,key,vsMa20,maChange}).rule.endsWith(end),key)
  // The figures come rounded, the state does not: the side and the way are the state's, and a figure that rounds onto the line is told as under it.
  for(const [key,vsMa20,maChange,end] of [['rising',0,0.61,'高 0.61%，算向上（变动不到 0.5% 算走平）；收盘在均线上方，相差不到 0.01%。均线向上、收盘在均线上方，归为「上升」'],
    ['rebound',-0,-0.61,'低 0.61%，算向下（变动不到 0.5% 算走平）；收盘在均线上方，相差不到 0.01%。均线向下、收盘在均线上方，归为「反弹」'],
    ['pullback',0,0.5,'高 0.50%，算向上（变动不到 0.5% 算走平）；收盘在均线下方，相差不到 0.01%。均线向上、收盘在均线下方，归为「回落」'],
    ['range',1.2,0.5,'高不到 0.5%，算走平（变动不到 0.5% 算走平）；收盘在均线上方，相差 1.20%。均线走平，归为「震荡」'],
    ['range',-1.2,-0.5,'低不到 0.5%，算走平（变动不到 0.5% 算走平）；收盘在均线下方，相差 1.20%。均线走平，归为「震荡」']])
    assert.ok(marketStateWords({...row,key,vsMa20,maChange}).rule.endsWith(end),key+' '+marketStateWords({...row,key,vsMa20,maChange}).rule)
  // A run that reaches the oldest session a state can be read on is a floor.
  const floor=marketStateWords({...row,sessions:6,since:'2026-12-14',atLeast:true})
  assert.equal(floor.atLeast,true)
  assert.ok(marketStateLine(floor).startsWith('市场状态（2026-12-21 收盘）：上升，已持续至少 6 个交易日（自 2026-12-14，更早的数据不足以判断）。'))
  assert.equal('atLeast' in marketStateWords(row),false)
  // A state this version has no word for is not shown.
  assert.equal(marketStateWords({...row,key:'euphoric'}),null)
  assert.equal(marketStateWords(null),null)
})

test('what followed a state is told as history with its sample, and not at all from a few episodes',()=>{
  const base={from:'2020-02-13',to:'2026-12-21'}
  const full={...base,horizon:5,days:612,episodes:62,windows:146,up:56,margin:13,median:0.35,p25:-1.28,p75:2,every:53}
  const lines=marketStateHistoryWords([full,{...full,up:70,margin:10},{...base,horizon:20,days:114,episodes:28,windows:24}],'反弹')
  assert.deepEqual(lines,['按 2020-02-13 至 2026-12-21 的交易日统计，相邻的天数互相重叠，误差按段数和互不重叠的区间数里较少的一个估算',
    '历史上处于「反弹」的 62 段、612 天里，之后 5 个交易日全市场等权指数上涨的占 56%（误差约 ±13 个百分点），不分状态时占 53%，差别在误差之内；涨跌中位数 +0.35%，中间一半在 -1.28% 到 +2.00% 之间',
    '历史上处于「反弹」的 62 段、612 天里，之后 5 个交易日全市场等权指数上涨的占 70%（误差约 ±10 个百分点），不分状态时占 53%，相差 17 个百分点；涨跌中位数 +0.35%，中间一半在 -1.28% 到 +2.00% 之间',
    '历史上处于「反弹」的 28 段、114 天里，之后 20 个交易日的涨跌样本太少（28 段，互不重叠的区间 24 个），不列统计'])
  // Which of the two counts falls short is not guessed at: both are given.
  assert.ok(marketStateHistoryWords([full,{...base,horizon:20,days:300,episodes:29,windows:41}],'反弹')[2].endsWith('的涨跌样本太少（29 段，互不重叠的区间 41 个），不列统计'))
  // One year of sessions: the counts, and no share, median or quartile.
  const year=marketStateHistoryWords([1,5,20].map(horizon=>({from:'2026-01-14',to:'2026-12-25',horizon,days:horizon===1?11:9,episodes:horizon===1?6:5,windows:4})),'回落')
  assert.deepEqual(year,['按 2026-01-14 至 2026-12-25 的交易日统计，「回落」只出现过 6 段、共 11 天，样本太少，不列之后的涨跌'])
  assert.deepEqual(marketStateHistoryWords([],'回落'),[])
})
