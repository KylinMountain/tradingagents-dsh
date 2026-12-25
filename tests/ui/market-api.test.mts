import test from 'node:test'
import assert from 'node:assert/strict'
import {breadthBar,breadthStats,createMarketClient,indexTable,marketLine,moodStats,parseMarket,quoteChange,quoteTone,shortIndexName,trendStats} from '../../src/ui/market-api.ts'
import {DataRefusal} from '../../src/ui/data-api.ts'

const market={date:'2026-12-18',indices:[{name:'上证指数',date:'2026-12-18',close:3533.79,pct:-1.23},{name:'创业板指',date:'2026-12-17',close:2212.13}],
  figures:{upPct:5.69,medianPct:-5.11,amount:14220.4,limitUp:30,limitDown:68},facts:['上涨 5.69%，涨跌中位数 -5.11%','两市成交额 14220 亿元']}

test('the market is read as the Host sends it, and what says nothing is no market',()=>{
  assert.deepEqual(parseMarket({ok:true,market}),market)
  // A service from before the market's own row: the indices alone, with no figures and no facts.
  assert.deepEqual(parseMarket({market:{date:'2026-12-18',indices:market.indices}}),{date:'2026-12-18',indices:market.indices,facts:[]})
  // Rows that are not an index at a session with a close are left out; unknown figures and empty facts too.
  assert.deepEqual(parseMarket({market:{date:'2026-12-18',indices:[{name:'',date:'2026-12-18',close:1},{name:'甲',date:'12-18',close:1},{name:'乙',date:'2026-12-18'},
    market.indices[1]],figures:{upPct:'5',other:1},facts:['',7,'成交']}}),{date:'2026-12-18',indices:[market.indices[1]],facts:['成交']})
  for(const raw of [null,{},{market:null},{market:{date:'20261218',indices:market.indices}},{market:{date:'2026-12-18',indices:[],facts:[]}}])
    assert.equal(parseMarket(raw),null)
})

test('an index and the day are worded as figures with their sign',()=>{
  assert.deepEqual(market.indices.map(q=>[shortIndexName(q.name),quoteChange(q),quoteTone(q)]),[['上证','-1.23%','down'],['创业板指',undefined,undefined]])
  assert.deepEqual([shortIndexName('深证成指'),shortIndexName('沪深300'),quoteChange({name:'x',date:'2026-12-18',close:1,pct:0.5}),
    quoteTone({name:'x',date:'2026-12-18',close:1,pct:0})],['深证','沪深300','+0.50%',undefined])
  assert.deepEqual(marketLine(market.figures),[{label:'上涨家数占比',value:'5.7%'},{label:'涨跌中位数',value:'-5.11%',tone:'down'},
    {label:'成交额',value:'14,220 亿'},{label:'涨停',value:'30',tone:'up'},{label:'跌停',value:'68',tone:'down'}])
  // Only what the service sent is stated.
  assert.deepEqual(marketLine({amount:9800}),[{label:'成交额',value:'9,800 亿'}])
  assert.deepEqual(marketLine(undefined),[])
})

test('the market client asks the data route once and tells a refusal from a failure',async()=>{
  const asked:string[]=[]
  const reply=(status:number,body:unknown)=>async(url:RequestInfo|URL)=>{asked.push(String(url));return new Response(JSON.stringify(body),{status})}
  assert.deepEqual(await createMarketClient(reply(200,{ok:true,market}) as typeof fetch).market(),market)
  assert.deepEqual(asked,['/api/tradingagents/data?market=1'])
  assert.equal(await createMarketClient(reply(200,{ok:true,market:null}) as typeof fetch).market(),null)
  await assert.rejects(createMarketClient(reply(403,{ok:false}) as typeof fetch).market(),DataRefusal)
  await assert.rejects(createMarketClient(reply(503,{ok:false,code:'CLOUD_UNAVAILABLE'}) as typeof fetch).market(),/暂时读不到市场数据/)
})

const whole={date:'2026-12-18',sessions:20,streakTop:'某某科技',
  indices:[{name:'上证指数',date:'2026-12-18',close:3533.79,pct:-1.23,ret5:-2.5,ret20:1.2,ret60:6,vsMa20:-1.1,vsMa60:2.4,offHigh60:-3.3},
    {name:'科创50',date:'2026-12-17',close:980.1,pct:0.4,ret5:5}],
  figures:{count:5100,advances:290,declines:4760,flat:50,upPct:5.69,medianPct:-5.11,upBig:33,downBig:179,upPct5:38.2,ret5:-3.1,ret20:2.2,vsMa20:-1.5,median5:-3.4,median20:1.9,
    amount:14220,amountAvg5:14077,amountAvg20:16258,limitUp:30,limitDown:68,limitBroken:20,limitUpPrev:55,limitDownPrev:12,streak2:9,streak3:4,streakMax:6,
    prevUpCount:54,prevUpAvg:-2.31,prevUpUpPct:27.8},facts:['上涨 5.69%']}

test('the market page is handed every figure the Host sends, and nothing it does not know',()=>{
  assert.deepEqual(parseMarket({market:whole}),whole)
  const odd=parseMarket({market:{...whole,sessions:'20',streakTop:7,indices:[{...whole.indices[1],ret20:'x',other:3}],figures:{...whole.figures,streak2:null,made:1}}})!
  assert.deepEqual(odd.indices,[whole.indices[1]])
  assert.deepEqual([odd.sessions,odd.streakTop,odd.figures!.streak2,Object.hasOwn(odd.figures!,'made')],[undefined,undefined,undefined,false])
})

test('how many rose and fell are parts of one bar, with the day\'s breadth beside them',()=>{
  assert.deepEqual(breadthBar(whole.figures).map(part=>[part.label,part.count,part.share.toFixed(2),part.tone]),
    [['上涨',290,'5.69','up'],['平盘',50,'0.98',undefined],['下跌',4760,'93.33','down']])
  // A service from before the counts draws no bar.
  assert.deepEqual(breadthBar({upPct:5.69}),[]);assert.deepEqual(breadthBar(undefined),[])
  assert.deepEqual(breadthStats(whole.figures),[{label:'上涨家数占比',value:'5.7%'},{label:'涨跌中位数',value:'-5.11%',tone:'down'},
    {label:'涨幅不低于 9.8%',value:'33 只',tone:'up'},{label:'跌幅不低于 9.8%',value:'179 只',tone:'down'},{label:'近 5 日平均上涨占比',value:'38.2%'}])
  assert.deepEqual(breadthStats({medianPct:0}),[{label:'涨跌中位数',value:'0.00%',tone:undefined}])
  assert.deepEqual(breadthStats(undefined),[])
})

test('the mood is counts and the turnover against its own means; the share that held says how it was worked out',()=>{
  assert.deepEqual(moodStats(whole),[
    {label:'涨停',value:'30 只',tone:'up',note:'前一交易日 55'},{label:'跌停',value:'68 只',tone:'down',note:'前一交易日 12'},
    {label:'炸板',value:'20 只',note:'盘中触及涨停、收盘未封住'},{label:'封板率',value:'60.0%',note:'涨停 ÷（涨停 + 炸板）'},
    {label:'连板 2 天及以上',value:'9 只',note:'其中 3 天及以上 4 只'},{label:'最高连板',value:'6 天',note:'某某科技'},
    {label:'前一日涨停股当日平均',value:'-2.31%',tone:'down',note:'54 只有成交，27.8% 上涨'},
    {label:'两市成交额',value:'14,220 亿'},{label:'成交额较近 5 日均值',value:'+1.02%',tone:'up'},{label:'成交额较近 20 日均值',value:'-12.54%',tone:'down'}])
  // What the service did not send is not stated, and no ratio is made of a day with no limit-up at all.
  assert.deepEqual(moodStats({figures:{limitUp:0,limitBroken:0,streakMax:1,prevUpAvg:1,prevUpCount:0,amount:9800}}),
    [{label:'涨停',value:'0 只',tone:'up',note:undefined},{label:'炸板',value:'0 只',note:'盘中触及涨停、收盘未封住'},{label:'两市成交额',value:'9,800 亿'}])
  assert.deepEqual(moodStats({}),[])
})

test('the trend is each index and all stocks against their own recent sessions',()=>{
  assert.deepEqual(trendStats(whole),[{label:'全市场等权 近 5 日',value:'-3.10%',tone:'down'},{label:'全市场等权 近 20 日',value:'+2.20%',tone:'up'},
    {label:'等权收盘较 20 日均值',value:'-1.50%',tone:'down'},{label:'个股中位数 近 5 日',value:'-3.40%',tone:'down'},{label:'个股中位数 近 20 日',value:'+1.90%',tone:'up'}])
  assert.deepEqual(trendStats({}),[])
  const table=indexTable(whole.indices)
  assert.deepEqual(table.spans,['当日','近 5 日','近 20 日','近 60 日','较 20 日均线','较 60 日均线','较 60 日最高收盘'])
  assert.deepEqual(table.rows.map(row=>[row.name,row.date,row.close,row.moves.map(move=>move?.text)]),[
    ['上证指数','2026-12-18','3533.79',['-1.23%','-2.50%','+1.20%','+6.00%','-1.10%','+2.40%','-3.30%']],
    ['科创50','2026-12-17','980.10',['+0.40%','+5.00%',undefined,undefined,undefined,undefined,undefined]]])
  // A cell is as strong as its move against the largest of its span.
  assert.deepEqual(table.rows.map(row=>row.moves[1]!.heat),[36,60])
  // A service that sends closes alone gives a table of closes and the day's change.
  assert.deepEqual(indexTable([{name:'上证指数',date:'2026-12-18',close:3533.79,pct:-1.23}]).spans,['当日'])
  assert.deepEqual(indexTable([]),{spans:[],rows:[]})
})
