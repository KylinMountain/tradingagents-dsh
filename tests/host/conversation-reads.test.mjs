import assert from 'node:assert/strict'
import test from 'node:test'
import { boardMemberLines, boardRanking } from '../../src/host/auto-evidence.mjs'
import { boardNamed, bookPrompt, bookRead, conversationReads, readsPrompt, stockLines } from '../../src/host/conversation-reads.mjs'

const board=(name,i)=>({name,count:30+i,upPct:50+i,medianPct:i-3,median5:i*1.5-4,median20:i*2-5,mainNet5:(i-4)*12000,amount:5+i*20})
const names=['机器人','算力','白酒','光伏','创新药','稀土','军工','券商','煤炭','银行','半导体','机器人减速器','锂电','储能']
const boards={date:'2026-12-25',sessions:20,kind:'concept',asOf:'2026-12-20',boards:names.map(board)}
const members={date:'2026-12-25',sessions:20,kind:'concept',board:{name:'白酒'},members:[
  {symbol:'600519.SH',name:'贵州茅台',pct:1.2,ret5:2,ret20:3.5,mainNet5:-5000,pe:22.3,pb:7.1},
  {symbol:'000858.SZ',name:'五粮液',pct:-0.4,ret5:-1,ret20:9.25}]}
const at='2026-12-28T10:31:00+08:00'
const quote=(ts_code,name,pct_chg)=>({ts_code,name,open:10,price:10.5,high:10.8,low:9.9,pct_chg,amount_yi:12.3,volume:1000,trade_time:at})
const tool=(desk,name,options)=>conversationReads(desk,{source:'TradingAgents-AShare Cloud',...options}).find(t=>t.name===name)
const turn={text:'五粮液的筹码怎么样',turn:'rpc-1'}

test('the board ranking names the boards that lead and trail each window, in the Host\'s words',()=>{
  const r=boardRanking(boards)
  assert.equal(r.session,'2026-12-25')
  assert.equal(r.kind,'概念')
  assert.equal(r.members,'成分截至 2026-12-20')
  assert.equal(r.total,14)
  assert.equal(r.leading['近 20 个交易日'].length,12)
  assert.match(r.leading['近 20 个交易日'][0],/^储能（43 只）：当日 \+10\.00%、上涨 63%，近 5 日 \+15\.50%，近 20 日 \+21\.00%，主力 5 日净额 \+10\.80 亿元，当日成交 265 亿元$/)
  assert.match(r.trailing['近 20 个交易日'][0],/^机器人（30 只）.*近 20 日 -5\.00%/)
  assert.match(r.leading['近 5 个交易日主力净额'][0],/^储能/)
  assert.equal(r.names.split('、').length,14)
  // A board without a figure is in neither end of that figure's ranking, and no board at all is nothing to rank.
  const gap=boardRanking({...boards,boards:[...boards.boards,{name:'新板块',count:9}]})
  assert.equal(gap.total,15)
  assert.ok(!JSON.stringify([gap.leading,gap.trailing]).includes('新板块'))
  assert.equal(boardRanking({date:'2026-12-25',boards:[]}),null)
  assert.equal(boardRanking(null),null)
  assert.equal(boardRanking({...boards,kind:'industry',asOf:undefined}).members,'按当前行业分类')
})

test('a board\'s members are ranked by their move over the window',()=>{
  const m=boardMemberLines(members)
  assert.equal(m.board,'白酒')
  assert.deepEqual(m.leading,['五粮液（000858.SZ）：当日 -0.40%，近 5 日 -1.00%，近 20 日 +9.25%',
    '贵州茅台（600519.SH）：当日 +1.20%，近 5 日 +2.00%，近 20 日 +3.50%，主力 5 日净额 -5000 万元，市盈率 TTM 22.30，市净率 7.10'])
  assert.deepEqual(m.trailing,[])
  const many={...members,members:Array.from({length:30},(_,i)=>({symbol:'6000'+String(i).padStart(2,'0')+'.SH',name:'股'+i,ret20:i}))}
  const long=boardMemberLines(many)
  assert.equal(long.leading.length,20)
  assert.match(long.leading[0],/^股29/)
  assert.deepEqual(long.trailing.map(line=>line.slice(0,2)),['股0','股1','股2','股3','股4'])
  assert.equal(boardMemberLines({...members,members:[]}),null)
})

test('a board is found by its own name, or by the only name that holds what was asked',()=>{
  assert.equal(boardNamed(boards.boards,'白酒'),'白酒')
  assert.equal(boardNamed(boards.boards,' 半导体 '),'半导体')
  assert.equal(boardNamed(boards.boards,'白酒概念'),'白酒')
  // 机器人 is a board itself; 减速器 is in one name only; 电 is in none, 能 in one.
  assert.equal(boardNamed(boards.boards,'机器人'),'机器人')
  assert.equal(boardNamed(boards.boards,'减速器'),'机器人减速器')
  assert.equal(boardNamed(boards.boards,'机器'),undefined)
  assert.equal(boardNamed(boards.boards,'元宇宙'),undefined)
  assert.equal(boardNamed(boards.boards,''),undefined)
  assert.equal(boardNamed(boards.boards,7),undefined)
})

test('ta_read_boards ranks every board, lists one board\'s members, and says when it cannot',async()=>{
  const asked=[]
  const desk={boards:async()=>boards,boardMembers:async name=>{asked.push(name);return name==='白酒'?members:null}}
  const read=tool(desk,'ta_read_boards')
  assert.equal(read.phase,'boards')
  const all=await read.read({},turn)
  assert.equal(all.available,true)
  assert.equal(all.source,'TradingAgents-AShare Cloud')
  assert.equal(all.kind,'概念')
  assert.match(all.note,/recommend no board and no stock, and forecast nothing/)
  const one=await read.read({board:'白酒概念'},turn)
  assert.equal(one.board,'白酒')
  assert.equal(one.leading.length,2)
  assert.deepEqual(asked,['白酒'])
  const unknown=await read.read({board:'元宇宙'},turn)
  assert.equal(unknown.available,false)
  assert.match(unknown.names,/白酒/)
  assert.deepEqual(asked,['白酒'])
  assert.equal((await read.read({board:'银行'},turn)).available,false)
  for(const source of [async()=>null,async()=>{throw Error('down')},undefined]){
    const none=await tool({boards:source},'ta_read_boards').read({},turn)
    assert.equal(none.available,false)
    assert.match(none.note,/do not answer about boards from memory/)
  }
})

test('ta_read_boards gives a board\'s own recent sessions with its members, and the members alone without them',async()=>{
  const day=(i,more={})=>({date:'2026-12-'+String(i).padStart(2,'0'),index:100+i,pct:i/10,upPct:55.4,count:50,amount:412.3,...more})
  const series={board:'白酒',date:'2026-12-25',asOf:'2026-09-21',ret5:1.5,ret20:-3,days:[...Array.from({length:25},(_,i)=>day(i+1)),day(28,{live:'10:32'})]}
  const base={boards:async()=>boards,boardMembers:async()=>members}
  const got=await tool({...base,boardSeries:async()=>series},'ta_read_boards').read({board:'白酒'},turn)
  assert.equal(got.leading.length,2)
  assert.equal(got.trend.moves,'2026-12-25 收盘，等权平均走势：近 5 日 +1.50%，近 20 日 -3.00%')
  assert.equal(got.trend.membersAsOf,'2026-09-21')
  assert.match(got.trend.note,/mean of the members' moves.*medians given elsewhere/)
  // Closed sessions only, like the rest of what this tool says.
  assert.deepEqual([got.trend.sessions.length,got.trend.sessions[0]],[20,'2026-12-25：成分股等权平均 +2.50%，上涨 55%，成交 412 亿元'])
  for(const none of [async()=>null,async()=>{throw Error('down')},undefined]){
    const alone=await tool({...base,boardSeries:none},'ta_read_boards').read({board:'白酒'},turn)
    assert.deepEqual([alone.available,alone.leading.length,'trend' in alone],[true,2,false])
  }
})

test('ta_read_news gives the newest briefings with their times, cut to size',async()=>{
  const rows=Array.from({length:5},(_,i)=>({slot:'2026-12-2'+(8-i)+' 08:30',kind:'早报',title:'题'+i,content:'文'.repeat(i?10:5000)}))
  const got=await tool({briefs:async()=>rows},'ta_read_news').read({},turn)
  assert.equal(got.briefings.length,3)
  assert.deepEqual(Object.keys(got.briefings[0]),['madeAt','kind','title','text'])
  assert.equal(got.briefings[0].madeAt,'2026-12-28 08:30')
  assert.equal(got.briefings[0].text.length,3000)
  assert.match(got.note,/written by a model from published news/)
  for(const source of [async()=>[],async()=>{throw Error('down')},undefined])
    assert.equal((await tool({briefs:source},'ta_read_news').read({},turn)).available,false)
})

test('ta_read_intraday reads the day\'s movers as statements of what happened, for the market or for given stocks',async()=>{
  const event=(clock,ts_code,name,kind,more={})=>({trade_time:'2026-12-28T'+clock+':00+08:00',ts_code,name,kind,price:10.25,pct_chg:2.5,...more})
  const rows=[event('10:09','600519.SH','贵州茅台','limit_open',{pct_chg:8}),
    event('10:05','000858.SZ','五粮液','volume',{window_min:3,volume_ratio:6,amount_yi:1.8}),
    event('10:03','600519.SH','贵州茅台','surge',{change_pct:2.5,window_min:3}),
    event('10:02','300750.SZ','宁德时代','plunge',{change_pct:-4.2,window_min:5.2,pct_chg:-6})]
  // The desk is asked for the given stocks by name, and answers with theirs alone: the market's list is only its newest.
  const asked=[]
  const read=tool({movers:async(signal,symbols)=>{asked.push(symbols);return symbols?rows.filter(r=>symbols.includes(r.ts_code)):rows}},'ta_read_intraday')
  const all=await read.read({scope:'movers'},turn)
  assert.equal(all.available,true)
  assert.equal(all.source,'TradingAgents-AShare Cloud')
  assert.equal(all.total,4)
  assert.deepEqual(all.events,['10:09 贵州茅台（600519.SH）涨停打开，当时 10.25，当日 +8.00%',
    '10:05 五粮液（000858.SZ）3 分钟成交 1.80 亿元，约为当日此前平均速度的 6.0 倍，当时 10.25，当日 +2.50%',
    '10:03 贵州茅台（600519.SH）3 分钟内上涨 2.50%，当时 10.25，当日 +2.50%',
    '10:02 宁德时代（300750.SZ）5 分钟内下跌 4.20%，当时 10.25，当日 -6.00%'])
  assert.match(all.note,/None is a signal/)
  const one=await read.read({scope:'movers',symbols:['600519.SH']},turn)
  assert.deepEqual([one.total,one.events.length,one.of],[2,2,['600519.SH']])
  // A stock with no event today is an answer of none, not a gap in the data.
  const none=await read.read({scope:'movers',symbols:['601318.SH']},turn)
  assert.deepEqual([none.available,none.total,none.events],[true,0,[]])
  assert.match(none.note,/say only that none of these events was noticed/)
  assert.deepEqual(asked,[undefined,['600519.SH'],['601318.SH']])
  // A long day is cut to the newest forty, and its total still says how many there were.
  const many=await tool({movers:async()=>Array.from({length:120},(_,i)=>event('10:'+String(59-i%60).padStart(2,'0'),'600519.SH','贵州茅台','limit_up'))},'ta_read_intraday').read({scope:'movers'},turn)
  assert.deepEqual([many.total,many.events.length],[120,40])
  for(const desk of [{},{movers:async()=>[]},{movers:async()=>{throw Error('down')}},{movers:async()=>null}])
    assert.equal((await tool(desk,'ta_read_intraday').read({scope:'movers'},turn)).available,false)
  // A read that failed is told as that, for the market and for given stocks: it is not an answer of none.
  for(const args of [{scope:'movers'},{scope:'movers',symbols:['600519.SH']}]){
    const down=await tool({movers:async()=>{throw Error('down')}},'ta_read_intraday').read(args,turn)
    assert.deepEqual([down.available,/could not be read just now.*do not say that nothing did/.test(down.note)],[false,true])
  }
  await assert.rejects(read.read({scope:'movers',symbols:['贵州茅台']},turn),/Invalid conversation arguments/)
  await assert.rejects(read.read({scope:'movers',symbols:'600519.SH'},turn),/Invalid conversation arguments/)
})

test('ta_read_intraday words each scope with its time, and has nothing outside a session',async()=>{
  const calls=[]
  const rows={indices:[quote('000001.SH','上证指数',0.52)],market:[{count:5321,median_pct:0.41,up_pct:62.4,trade_time:at}],
    boards:names.map((name,i)=>({board:name,count:30,median_pct:i-5,up_pct:50,trade_time:at})),
    members:[quote('600519.SH','贵州茅台',1.2),quote('000858.SZ','五粮液',-0.4)],watch:[quote('600519.SH','贵州茅台',1.2)]}
  const desk={spot:async(scope,arg)=>{calls.push([scope,arg]);return rows[scope]},watch:async codes=>{calls.push(['watch',codes]);return {rows:rows.watch}}}
  const read=tool(desk,'ta_read_intraday')
  assert.deepEqual(read.required,['scope'])
  const market=await read.read({scope:'market'},turn)
  assert.deepEqual(market.indices,['上证指数（000001.SH）：10.5，+0.52%，成交 12 亿元（10:31）'])
  assert.deepEqual(market.market,['全市场（5321 只）：涨跌中位数 +0.41%，上涨 62%（10:31）'])
  assert.match(market.note,/not closing figures/)
  const all=await read.read({scope:'boards'},turn)
  assert.equal(all.total,14)
  assert.equal(all.leading.length,12)
  assert.match(all.leading[0],/^储能（30 只）：涨跌中位数 \+8\.00%，上涨 50%（10:31）$/)
  assert.deepEqual(all.trailing.map(line=>line.slice(0,2)),['机器','算力'])
  const one=await read.read({scope:'board',board:' 白酒 '},turn)
  assert.equal(one.board,'白酒')
  assert.match(one.leading[0],/^贵州茅台/)
  const picked=await read.read({scope:'stocks',symbols:['600519.SH','600519.SH']},turn)
  assert.equal(picked.quotes.length,1)
  assert.deepEqual(calls.at(-1),['watch','600519.SH'])
  assert.deepEqual(calls.at(-2),['members','白酒'])
  for(const args of [{scope:'all'},{scope:'board'},{scope:'board',board:' '},{scope:'stocks'},{scope:'stocks',symbols:[]},{scope:'stocks',symbols:['茅台']},
    {scope:'stocks',symbols:Array(11).fill('600519.SH')}])await assert.rejects(read.read(args,turn),/Invalid conversation arguments/)
  for(const source of [async()=>[],async()=>{throw Error('down')},undefined]){
    const shut=tool({spot:source,watch:source},'ta_read_intraday')
    for(const args of [{scope:'market'},{scope:'boards'},{scope:'board',board:'白酒'},{scope:'stocks',symbols:['600519.SH']}]){
      const none=await shut.read(args,turn)
      assert.equal(none.available,false)
      assert.match(none.note,/Use the closed-session tool/)
    }
  }
})

test('live prices the day has none left of are told as that, never as a closed market',async()=>{
  const asked=['600519.SH','000858.SZ','300750.SZ']
  const read=(rows,left)=>tool({watch:async()=>({rows,...(left?{left}:{})})},'ta_read_intraday').read({scope:'stocks',symbols:asked},turn)
  const all=await read([],{count:3,signIn:true})
  assert.deepEqual([all.available,all.leftOut],[false,{count:3,symbols:asked,signingInRaises:true}])
  assert.equal(all.say,'今天能看的实时价用完了，问到的 3 只都没有实时价。登录后可以看更多，到右上角“设置 → 数据服务”登录；不登录的话明天恢复。')
  assert.match(all.note,/no sign that the market is closed/)
  assert.doesNotMatch(all.note,/closed-session tool/)
  const some=await read([quote('600519.SH','贵州茅台',1.2)],{count:2,signIn:false})
  assert.deepEqual([some.available,some.quotes.length,some.leftOut],[true,1,{count:2,symbols:['000858.SZ','300750.SZ'],signingInRaises:false}])
  assert.equal(some.say,'今天能看的实时价用完了，问到的 3 只里有 2 只没有实时价。明天恢复。')
  assert.match(some.note,/Give the time with every figure.*give no price for a stock left out/)
  // One more is missing for a reason of its own: which were left out is then not known, and not guessed.
  assert.deepEqual((await read([quote('600519.SH','贵州茅台',1.2)],{count:1,signIn:false})).leftOut,{count:1,signingInRaises:false})
  // Without a word of anything left out, nothing live is what it was: no session.
  assert.match((await read([])).note,/Use the closed-session tool/)
})

const items=[{id:'market-2026-12-25',summary:'日线行情'},{id:'bars-2026-12-25-1',summary:'逐日表'},{id:'val-2026-12-25',summary:'估值'},
  {id:'flow-2026-12-25',summary:'资金流向'},{id:'flow-days-2026-12-25',summary:'逐日资金'},{id:'chip-2026-12-25',summary:'筹码分布'},
  {id:'mkt-2026-12-25',summary:'全市场'},{id:'brd-1',summary:'概念一'},{id:'brd-2',summary:'概念二'},{id:'brd-3',summary:'概念三'},{id:'brd-4',summary:'概念四'},
  {id:'fin-1',summary:'年报'},{id:'fin-2',summary:'三季报'},{id:'fin-3',summary:'半年报'},
  ...Array.from({length:8},(_,i)=>({id:'notice-'+i,summary:'公告'+i})),...Array.from({length:9},(_,i)=>({id:'news-'+i,summary:'新闻'+i})),
  {id:'gap-2026-12-25',summary:'自动取证说明'},{id:'spot-1',summary:'盘中'},{id:'odd',summary:'无类'},{id:'val-x'}]

test('a stock\'s lines are a study\'s, less the tables and the whole market, the newest few of each',()=>{
  const lines=stockLines(items)
  assert.deepEqual(lines.map(line=>line.id),['market-2026-12-25','val-2026-12-25','flow-2026-12-25','chip-2026-12-25','brd-1','brd-2','brd-3','fin-1','fin-2',
    'notice-0','notice-1','notice-2','notice-3','notice-4','news-0','news-1','news-2','news-3','news-4','news-5','gap-2026-12-25'])
  assert.deepEqual(lines[3],{id:'chip-2026-12-25',text:'筹码分布'})
  // What does not fit is left out, and a shorter line after it may still go in.
  assert.deepEqual(stockLines([{id:'market-1',summary:'长'.repeat(100)},{id:'val-1',summary:'短'}],40).map(line=>line.id),['val-1'])
  assert.deepEqual(stockLines(undefined),[])
})

test('ta_read_stock reads the stock the message names, a few a message, and passes on a refusal',async()=>{
  const asked=[]
  const desk={resolve:async()=>[{symbol:'000858.SZ'}],stock:async symbol=>{asked.push(symbol);return {asOf:'2026-12-25',items}}}
  const read=tool(desk,'ta_read_stock')
  assert.deepEqual(read.required,['symbol'])
  const got=await read.read({symbol:'000858.SZ'},turn)
  assert.equal(got.available,true)
  assert.equal(got.asOf,'2026-12-25')
  assert.equal(got.evidence.length,21)
  assert.equal(got.source,undefined)
  assert.match(got.note,/This is no study/)
  // Another stock than the one the message names is not read, and spends nothing.
  const other=await read.read({symbol:'600519.SH'},turn)
  assert.equal(other.code,'UNRESOLVED_SECURITY')
  assert.deepEqual(asked,['000858.SZ'])
  await assert.rejects(read.read({symbol:'茅台'},turn),/Invalid security/)
  await assert.rejects(read.read({symbol:'830001.BJ'},turn),/Invalid security/)
  // A follow-up names no stock, so any may be read: three to a message, and one already read is no fourth.
  const open=tool({resolve:async()=>[],stock:desk.stock},'ta_read_stock')
  asked.length=0
  for(const symbol of ['600519.SH','000858.SZ','600036.SH','600519.SH'])assert.equal((await open.read({symbol},{text:'它们呢',turn:'rpc-2'})).available,true)
  const fourth=await open.read({symbol:'000001.SZ'},{text:'它们呢',turn:'rpc-2'})
  assert.equal(fourth.code,'TOO_MANY_STOCKS')
  assert.equal(asked.length,4)
  assert.equal((await open.read({symbol:'000001.SZ'},{text:'那这只呢',turn:'rpc-3'})).available,true)
  // More take the user's yes in a later message, and then there is an end too.
  const many=tool({resolve:async()=>[],stock:desk.stock},'ta_read_stock'), ask=(n,turn,agreed)=>many.read({symbol:String(600000+n)+'.SH',...(agreed?{agreed}:{})},{text:'它们呢',turn})
  for(let n=0;n<3;n++)assert.equal((await ask(n,'a',true)).available,true)
  assert.match((await ask(3,'a',true)).note,/each takes one unit, and ask whether to read them/)
  assert.equal((await ask(3,'a',true)).code,'TOO_MANY_STOCKS')
  for(let n=0;n<10;n++)assert.equal((await ask(n,'b',true)).available,true)
  assert.match((await ask(10,'b',true)).note,/10 stocks, the most one may\./)
  for(let n=0;n<3;n++)await ask(n,'c')
  assert.equal((await ask(3,'c',true)).code,'TOO_MANY_STOCKS')
  // A loose match is no claim that the message is about that stock.
  const loose=tool({resolve:async()=>[{symbol:'000858.SZ',loose:true}],stock:desk.stock},'ta_read_stock')
  assert.equal((await loose.read({symbol:'600519.SH'},turn)).available,true)
  for(const [code,say] of [['CLOUD_QUOTA_EXHAUSTED',/今天的数据额度用完了/],['CLOUD_AUTH_FAILED',/登录已失效/],['CLOUD_UNAVAILABLE',/暂时连不上/]]){
    const refused=await tool({stock:async()=>({code})},'ta_read_stock').read({symbol:'600519.SH'},turn)
    assert.equal(refused.available,false)
    assert.equal(refused.code,code)
    assert.match(refused.say,say)
    assert.doesNotMatch(refused.say,/研究/)
  }
  for(const source of [async()=>({}),async()=>({asOf:'2026-12-25',items:[]}),async()=>{throw Error('down')},undefined]){
    const none=await tool({stock:source},'ta_read_stock').read({symbol:'600519.SH'},turn)
    assert.equal(none.available,false)
    assert.match(none.note,/answer nothing about the stock from memory/)
  }
})

test('ta_read_watchlist lists the watched stocks and their latest study, and no stance',async()=>{
  const view={ok:true,watchlist:{max:30,items:[
    {symbol:'600519.SH',name:'贵州茅台',addedAt:'2026-12-01T02:03:04.000Z',last:{runId:'ta-'+'a'.repeat(32),asOf:'2026-12-20',stance:'bullish'},check:null},
    {symbol:'000858.SZ',name:'五粮液',addedAt:'2026-12-02T02:03:04.000Z',last:null,check:null,running:true}]}}
  const got=await tool({watchlist:async()=>view},'ta_read_watchlist').read({},turn)
  assert.deepEqual(got.stocks,[{symbol:'600519.SH',name:'贵州茅台',addedAt:'2026-12-01',lastStudy:{runId:'ta-'+'a'.repeat(32),asOf:'2026-12-20'}},
    {symbol:'000858.SZ',name:'五粮液',addedAt:'2026-12-02',studyUnderWay:true}])
  assert.equal(got.count,2)
  assert.doesNotMatch(JSON.stringify(got),/bullish|stance/)
  const empty=await tool({watchlist:async()=>({ok:true,watchlist:{items:[],max:30}})},'ta_read_watchlist').read({},turn)
  assert.equal(empty.count,0)
  assert.match(empty.note,/The watchlist is empty/)
  for(const source of [async()=>({ok:false,code:'DATA_NOT_CONFIGURED'}),async()=>{throw Error('down')},undefined])
    assert.equal((await tool({watchlist:source},'ta_read_watchlist').read({},turn)).available,false)
})

test('ta_read_watchlist answers which watched stock reports next, from the plans it read',async()=>{
  const item=(symbol,name,earnings)=>({symbol,name,addedAt:'2026-12-01T02:03:04.000Z',last:null,...(earnings?{earnings}:{})})
  const read=items=>tool({watchlist:async()=>({ok:true,watchlist:{max:30,items}})},'ta_read_watchlist').read({},turn)
  const got=await read([item('600519.SH','贵州茅台',{next:[{period:'2026-12-31',on:'2027-04-02'}]}),
    item('300750.SZ','宁德时代',{next:[{period:'2026-12-31',on:'2027-01-30'}],forecast:{period:'2026-12-31',published:'2026-12-20',type:'预增',change:{min:30,max:50}}}),item('000858.SZ','五粮液',{})])
  assert.deepEqual(got.reportsDue,['2027-01-30 宁德时代（300750.SZ）2026 年年报','2027-04-02 贵州茅台（600519.SH）2026 年年报'])
  assert.deepEqual(got.stocks[1].earnings,['2026 年年报：预约 2027-01-30 披露','2026 年年报业绩预告：预增，净利润同比 30%~50%（2026-12-20 公告）'])
  assert.equal(got.stocks[2].earnings,undefined)
  assert.match(got.today,/^\d{4}-\d{2}-\d{2}$/)
  assert.match(got.note,/A planned day is the company's plan and can move/)
  assert.doesNotMatch(got.note,/published none/)
  assert.match(got.note,/no upcoming date known/)
  assert.ok(got.stocks.every(s=>!s.earningsNotRead))
  // One added while the calendar could not be read is marked, beside others that have theirs.
  const partly=await read([item('600519.SH','贵州茅台',{next:[{period:'2026-12-31',on:'2027-04-02'}]}),item('000858.SZ','五粮液'),item('601318.SH','中国平安',{})])
  assert.deepEqual(partly.stocks.map(s=>s.earningsNotRead),[undefined,true,undefined])
  assert.match(partly.note,/earningsNotRead could not be read just now/)
  // Not read is not the same as nothing planned.
  const without=await read([item('600519.SH','贵州茅台')])
  assert.equal(without.reportsDue,undefined)
  assert.match(without.note,/could not be read just now/)
})

test('the tools are the seven, each with a waiting state, and the prompt forbids advice from them',()=>{
  const tools=conversationReads()
  assert.deepEqual(tools.map(t=>[t.name,t.phase]),[['ta_read_boards','boards'],['ta_read_news','news'],['ta_read_intraday','intraday'],
    ['ta_read_stock','stock'],['ta_read_watchlist','watchlist'],['ta_screen_fields','screen'],['ta_screen_stocks','screen']])
  for(const t of tools){
    assert.match(readsPrompt,new RegExp(t.name))
    assert.match(t.description,/[Dd]oes not enqueue work/)
  }
  assert.match(readsPrompt,/name no board or stock as one to buy, sell or watch, and forecast nothing/)
  assert.match(readsPrompt,/is a new study, never ta_read_stock/)
  assert.match(readsPrompt,/能不能买, 可以下手吗\): answer neither yes nor no, and start nothing yet/)
  assert.match(readsPrompt,/each marked 推测 and with the figure/)
  // What the model is told cites the service by the one name the Host gives it.
  assert.equal(conversationReads({boards:async()=>null},{source:'TradingAgents-AShare Cloud'}).length,7)
  // The book's tool is none of them and their prompt does not name it: it is made apart, for a licence that carries the book.
  assert.doesNotMatch(readsPrompt,/book/i)
  assert.doesNotMatch(JSON.stringify(conversationReads({book:{view:async()=>({ok:true,book:{accounts:[]}})}})),/book/i)
})

test('with the book, one more tool: the accounts, or one with its record, and no result called from few trades',async()=>{
  const tool=bookRead({view:async()=>({ok:true,book:{accounts:[]}}),read:async()=>({ok:false,code:'BOOK_NOT_FOUND'})})
  assert.deepEqual([tool.name,tool.phase,Object.keys(tool.properties)],['ta_read_book','book',['account']])
  assert.match(tool.description,/Does not enqueue work/)
  assert.match(bookPrompt,new RegExp(tool.name))
  assert.match(bookPrompt,/forecast nothing/)
  const none=await tool.read({})
  assert.deepEqual([none.available,none.count,none.accounts],[true,0,[]])
  assert.match(none.note,/No book has been opened/)
  // What could not be read is said so, never an empty book.
  for(const view of [async()=>{throw Error('down')},async()=>({ok:false,code:'DATA_NOT_CONFIGURED'})])
    assert.equal((await bookRead({view,read:view}).read({})).available,false)
  const base={id:'b',name:'策略',opened:'2026-03-02T12:00:00.000Z',settings:{capital:1000,names:2,hold:0,leave:false,stop:8,trail:0},cash:1000,equity:1000,marks:[],holdings:[],orders:[]}
  const states=await bookRead({view:async()=>({ok:true,book:{accounts:[{...base,id:'w',waiting:{session:'2026-03-03',since:'2026-03-03T08:05:00.000Z'}},{...base,id:'f',frozen:'CASH_NOT_REBUILT'},
    {...base,id:'c',closed:'2026-03-09T01:00:00.000Z',closedWhy:'strategy_removed'}]}}),read:async()=>{throw Error('down')}}).read({})
  // An account whose record could not be read is still listed, from the list.
  assert.deepEqual(states.accounts.map(a=>[a.id,a.state,a.why??a.session]),[['w','waiting for the figures of a session','2026-03-03'],['f','frozen','the cash does not add up from the trades'],['c','closed','the strategy was deleted']])
  assert.deepEqual(states.accounts[0].settings,{capital:1000,mostStocks:2,sellAfterSessions:'no limit',sellWhenItLeavesTheStrategy:false,stopPct:8,trailPct:'off'})
  assert.equal(states.accounts[0].figures.tooFewToJudge,true)
})
