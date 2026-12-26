import test from 'node:test'
import assert from 'node:assert/strict'
import {breadthBar,breadthStats,createMarketClient,indexTable,liveLabel,liveMarket,livePhase,marketLine,moodStats,parseMarket,quoteChange,quoteTone,shortIndexName,stateRules,trendStats} from '../../src/ui/market-api.ts'
import {closedMean,columnTop,columns,linePath,rebased,roundTop,sharedRange,signedColumn} from '../../src/ui/market-charts.ts'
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

const sessions=[{date:'2026-12-16',advances:2600,declines:2400,flat:98,medianPct:0.12,amount:15000,limitUp:61,limitDown:4,limitBroken:20},
  {date:'2026-12-17',advances:1800,declines:3200,flat:90,medianPct:-0.8,amount:13000,limitUp:40,limitDown:12},
  {date:'2026-12-18',advances:290,declines:4780,flat:30,medianPct:-5.11}]
const closes=[{name:'上证指数',closes:[{date:'2026-12-16',close:3600},{date:'2026-12-17',close:3636},{date:'2026-12-18',close:3564}]}]

test('the sessions and the closes behind the charts are read in order, and what is not one is left out',()=>{
  const read=parseMarket({market:{...market,series:[sessions[0],{...sessions[1],limitUp:-1,amount:'x'},{date:'2026-12-17',advances:1,declines:1,flat:1},
    {date:'2026-12-19',advances:1.5,declines:1,flat:1},sessions[2]],
    indexSeries:[{name:'上证指数',closes:[closes[0].closes[0],{date:'2026-12-15',close:1},{date:'2026-12-17',close:0},...closes[0].closes.slice(1)]},
      {name:'创业板指',closes:[{date:'2026-12-18',close:2212.13}]},{name:'',closes:closes[0].closes}]}})
  // A count that is not one is left out of its session; a session out of order, or without its three counts, is no session.
  assert.deepEqual(read?.series,[sessions[0],{date:'2026-12-17',advances:1800,declines:3200,flat:90,medianPct:-0.8,limitDown:12},sessions[2]])
  // An index with a single close has no line to draw.
  assert.deepEqual(read?.indexSeries,closes)
  // One session is no series, and a service that sends neither leaves the view as it was.
  assert.equal('series' in (parseMarket({market:{...market,series:[sessions[0]],indexSeries:[]}})??{}),false)
  assert.deepEqual(parseMarket({market}),market)
})

test('a session in progress is laid over the closed view only when it is a later day',()=>{
  const quote={trade_time:'2026-12-21T10:32:05+08:00',ts_code:'000001.SH',name:'上证指数',price:3580.1,pct_chg:0.45}
  const broad={trade_time:'2026-12-21T10:32:00+08:00',count:5100,advances:3000,declines:2000,flat:100,median_pct:0.4,up_pct:58.8,amount_yi:4200,limit_up:25,limit_down:null}
  const live=liveMarket({date:'2026-12-18'},[quote],broad)
  assert.equal(live?.stamp,'2026-12-21T10:32:05+08:00')
  assert.deepEqual(live?.quotes.get('上证指数'),{price:3580.1,pct:0.45})
  // The counts become one more session, marked with the time of the snapshot; a limit count the service did not send is left out.
  assert.deepEqual(live?.session,{date:'2026-12-21',advances:3000,declines:2000,flat:100,medianPct:0.4,amount:4200,limitUp:25,live:'10:32'})
  // The indices alone still give the time; the counts alone too.
  assert.deepEqual([liveMarket({date:'2026-12-18'},[quote],undefined)?.session,liveMarket({date:'2026-12-18'},[],broad)?.stamp],[undefined,broad.trade_time])
  // Once the day's close is synced its snapshots add nothing, and with no snapshot there is nothing to lay over.
  assert.equal(liveMarket({date:'2026-12-21'},[quote],broad),undefined)
  assert.equal(liveMarket({date:'2026-12-18'},[],undefined),undefined)
  // A snapshot is read like anything else the service sends. Counts that are not counts are no session; a figure
  // that is not one is left out, never drawn as a zero; a quote without its price or its time is no quote.
  const loose=(row:unknown)=>liveMarket({date:'2026-12-18'},[],row as never)
  for(const bad of [{...broad,advances:undefined},{...broad,declines:-1},{...broad,flat:1.5},{...broad,trade_time:undefined},{...broad,trade_time:'10:32'},null])
    assert.equal(loose(bad),undefined)
  assert.deepEqual(loose({...broad,median_pct:null,amount_yi:null,limit_up:'25',limit_down:3})?.session,
    {date:'2026-12-21',advances:3000,declines:2000,flat:100,limitDown:3,live:'10:32'})
  const quotes=[{...quote,price:null},{...quote,trade_time:7},{...quote,name:undefined},{...quote,pct_chg:NaN},null] as never
  assert.equal(liveMarket({date:'2026-12-18'},quotes,undefined),undefined)
  // After the close the day's last snapshot is no longer 盘中, and is called one thing wherever it shows.
  assert.deepEqual([livePhase('14:59'),liveLabel('14:59'),livePhase('15:00'),liveLabel('15:00'),liveLabel('09:31')],
    ['盘中','盘中 14:59','收盘快照','收盘快照','盘中 09:31'])
})

test('the sessions are drawn as columns on a round scale shared by both sides',()=>{
  const counts=columns(sessions,s=>s.advances,s=>s.declines)
  assert.deepEqual(counts[2],{date:'2026-12-18',up:290,down:4780})
  assert.equal(columnTop(counts),5000)
  // A session that says nothing of a figure is no column of it; a snapshot keeps its time.
  assert.deepEqual(columns([...sessions,{date:'2026-12-21',advances:1,declines:2,flat:3,amount:4200,live:'10:32'}],s=>s.amount),
    [{date:'2026-12-16',up:15000},{date:'2026-12-17',up:13000},{date:'2026-12-21',up:4200,live:'10:32'}])
  // A signed figure stands above the line when it rose and hangs below when it fell.
  assert.deepEqual([signedColumn(0.12),signedColumn(-5.11),signedColumn(undefined)],[[0.12,0],[0,5.11],[undefined,undefined]])
  assert.deepEqual([0,3,17,24.9,26,105,480,5000,5001,0.7].map(roundTop),[1,3,20,25,30,120,500,5000,6000,0.8])
  // The mean leaves out a session still in progress: part of a day is not a day.
  assert.equal(closedMean([{date:'a',up:10},{date:'b',up:20},{date:'c',up:3,live:'10:32'}]),15)
  assert.equal(closedMean([{date:'a',up:10},{date:'c',up:3,live:'10:32'}]),undefined)
})

test('an index is drawn as its change from the first close of the window, on a scale the tiles share',()=>{
  const line=rebased(closes[0])
  assert.deepEqual(line.map(point=>[point.date,Number(point.pct.toFixed(2))]),[['2026-12-16',0],['2026-12-17',1],['2026-12-18',-1]])
  // A snapshot of a later day adds a point; one of the last close's own day does not.
  const now=rebased(closes[0],{date:'2026-12-21',price:3672}).at(-1)
  assert.deepEqual([now?.date,now?.close,Number(now?.pct.toFixed(2)),now?.live],['2026-12-21',3672,2,true])
  assert.equal(rebased(closes[0],{date:'2026-12-18',price:3672}).length,3)
  const range=sharedRange([line,[{pct:4},{pct:2}]])
  assert.deepEqual(range.map(value=>Number(value.toFixed(2))),[-1,4])
  // Zero is always in the range, and lines that never moved still have one.
  assert.deepEqual([sharedRange([[{pct:2},{pct:3}]]),sharedRange([])],[[0,3],[-1,1]])
  assert.equal(linePath(line,[-2,2],100,40),'M0.00 20.00L50.00 10.00L100.00 30.00')
  assert.equal(linePath(line.slice(0,1),[-1,1],100,40),'')
})

test('the state of the last close is read with its rule, and its history only beside it',()=>{
  const state={date:'2026-12-18',name:'上升',sessions:2,since:'2026-12-17',rule:'均线向上、收盘在均线上方，归为「上升」',band:0.5}
  assert.deepEqual(parseMarket({market:{...market,state}}),{...market,state})
  assert.deepEqual(parseMarket({market:{...market,state,stateHistory:['历史上……','',7]}}),{...market,state,stateHistory:['历史上……']})
  // A name without the rule that gave it is not shown, nor history without a state; a service from before it sends neither.
  for(const odd of [{...state,rule:''},{...state,name:7},{...state,sessions:0},{...state,since:'12-17'},null])
    assert.deepEqual(parseMarket({market:{...market,state:odd,stateHistory:['历史上……']}}),market)
  // The mark that the count of sessions is a floor is kept only as true.
  assert.deepEqual(parseMarket({market:{...market,state:{...state,atLeast:true}}}),{...market,state:{...state,atLeast:true}})
  assert.deepEqual(parseMarket({market:{...market,state:{...state,atLeast:'yes'}}}),{...market,state})
  assert.deepEqual(stateRules.map(([,,name])=>name),['上升','回落','震荡','反弹','下跌'])
})
