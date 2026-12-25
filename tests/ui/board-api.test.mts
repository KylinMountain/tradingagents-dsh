import assert from 'node:assert/strict'
import test from 'node:test'
import {basisNote,boardSizes,createBoardClient,findMembers,kindWord,liveBoards,liveMembers,parseBoards,parseMembers,signedPct,signedYi,sortBoards,studyRequest,tone} from '../../src/ui/board-api.ts'
import {DataRefusal} from '../../src/ui/data-api.ts'

const boards={date:'2026-12-21',sessions:20,kind:'concept',asOf:'2026-09-21',boards:[
  {name:'固态电池',count:120,upPct:88.3,medianPct:2.1,upBig:6,median5:1.2,median20:9.6,rank5:40,rank20:1,mainNet5:-32000,mainRank:300,mainUp:40,mainCount:120,mainTop:-41000,mainTopName:'宁德时代',peMedian:38.2,pbMedian:3.1},
  {name:'白酒概念',code:'885001.TI',count:47,medianPct:-0.4,median5:3.3,median20:4.4,mainNet5:52000},
  {name:'新题材',count:9},
  {name:'',count:5},{name:'坏的'},'x']}

test('boards from the host are read strictly and keep the service\'s order',()=>{
  const view=parseBoards({ok:true,boards})
  assert.deepEqual([view?.date,view?.sessions,view?.kind,view?.asOf,view?.boards.length],['2026-12-21',20,'concept','2026-09-21',3])
  assert.deepEqual(view?.boards[0],{name:'固态电池',count:120,upPct:88.3,medianPct:2.1,upBig:6,median5:1.2,median20:9.6,rank5:40,rank20:1,
    mainNet5:-32000,mainRank:300,mainUp:40,mainCount:120,mainTop:-41000,peMedian:38.2,pbMedian:3.1,mainTopName:'宁德时代'})
  assert.deepEqual(view?.boards[1],{name:'白酒概念',code:'885001.TI',count:47,medianPct:-0.4,median5:3.3,median20:4.4,mainNet5:52000})
  assert.deepEqual(view?.boards[2],{name:'新题材',count:9})
  // No boards for the day, or something that is not a list of them.
  for(const raw of [{ok:true,boards:null},{ok:true},{ok:true,boards:{date:'x',boards:[]}},null])assert.equal(parseBoards(raw),null)
  assert.equal(parseBoards({boards:{date:'2026-12-21',kind:'weird',boards:[]}})?.kind,'industry')
})

test('a board\'s members are read strictly',()=>{
  const view=parseMembers({ok:true,board:{date:'2026-12-21',sessions:20,kind:'concept',asOf:'2026-09-21',board:{name:'固态电池'},members:[
    {symbol:'300750.SZ',name:'宁德时代',pct:1.5,ret5:0.46,ret20:-8.18,rank20:118,mainNet5:-41000,pe:21.3,pb:4.2},
    {symbol:'002594.SZ'},{symbol:'830799.BJ',name:'北交所'},{name:'无代码'}]}})
  assert.deepEqual(view?.board,{name:'固态电池'})
  assert.deepEqual(view?.members,[{symbol:'300750.SZ',name:'宁德时代',pct:1.5,ret5:0.46,ret20:-8.18,rank20:118,mainNet5:-41000,pe:21.3,pb:4.2},
    {symbol:'002594.SZ',name:'002594.SZ'}])
  for(const raw of [{ok:true,board:null},{board:{date:'2026-12-21',members:[]}},{board:{date:'2026-12-21',board:{},members:[]}}])assert.equal(parseMembers(raw),null)
})

test('live figures are laid over the closed day; what has none stays, with nothing for the day',()=>{
  const closed=[{symbol:'300750.SZ',name:'宁德时代',pct:1.5,ret5:.4},{symbol:'002594.SZ',name:'停牌股',pct:-2,ret5:3}]
  const quote={ts_code:'300750.SZ',name:'宁德时代',pct_chg:4}
  assert.deepEqual(liveMembers(closed,[quote,{ts_code:'600000.SH',name:'新成员',pct_chg:1}]),[
    {symbol:'300750.SZ',name:'宁德时代',pct:4,ret5:.4},{symbol:'002594.SZ',name:'停牌股',pct:undefined,ret5:3},{symbol:'600000.SH',name:'新成员',pct:1}])
  assert.deepEqual(findMembers(liveMembers(closed,[quote]),'002594').map(m=>m.name),['停牌股'])
  assert.equal(liveMembers(closed,[]),closed)
  const boards=[{name:'甲',count:9,medianPct:1,upPct:50,upBig:2,median20:7,amount:80},{name:'乙',count:4,medianPct:2,median20:5,amount:60}]
  const now=liveBoards(boards,[{board:'甲',count:10,median_pct:-1,up_pct:20,amount_yi:30}])
  assert.deepEqual(now.map(b=>[b.name,b.count,b.medianPct,b.upPct,b.median20,b.amount]),[['甲',10,-1,20,7,30],['乙',4,undefined,undefined,5,undefined]])
  // Measured by the boards that have a turnover; the one without takes no room.
  const size=boardSizes(now.filter(b=>b.name==='甲'))
  assert.deepEqual([size.area,...now.map(size.weight)],['成交额',30,0])
  assert.equal(liveBoards(boards,[]),boards)
})

test('boards sort by the chosen figure, those without it last, and filter by name',()=>{
  const list=parseBoards({boards})!.boards
  const names=(by:Parameters<typeof sortBoards>[1],filter?:string)=>sortBoards(list,by,filter).map(b=>b.name)
  assert.deepEqual(names('ret20'),['固态电池','白酒概念','新题材'])
  assert.deepEqual(names('ret5'),['白酒概念','固态电池','新题材'])
  assert.deepEqual(names('day'),['固态电池','白酒概念','新题材'])
  assert.deepEqual(names('flow'),['白酒概念','固态电池','新题材'])
  assert.deepEqual(names('ret20',' 白酒 '),['白酒概念'])
  assert.deepEqual(names('ret20','没有'),[])
  // Equal figures keep the order the service sent.
  assert.deepEqual(sortBoards([{name:'甲',count:5,median20:1},{name:'乙',count:5,median20:1}],'ret20').map(b=>b.name),['甲','乙'])
})

test('figures are worded as what happened, and a study request is a plain message',()=>{
  assert.deepEqual([signedPct(2.126),signedPct(-0.4),signedPct(0),signedPct(undefined)],['+2.13%','-0.40%','0.00%','—'])
  assert.deepEqual([signedYi(52000),signedYi(-41000),signedYi(undefined)],['+5.20 亿','-4.10 亿','—'])
  assert.deepEqual([tone(1),tone(-1),tone(0),tone(undefined)],['up','down',undefined,undefined])
  assert.deepEqual([kindWord('concept'),kindWord('industry')],['概念','行业'])
  assert.equal(basisNote({date:'2026-12-21',sessions:20,kind:'concept',asOf:'2026-09-21'}),'2026-12-21 收盘的统计，窗口 20 个交易日。概念成分截至 2026-09-21。')
  assert.equal(basisNote({date:'2026-12-21',kind:'industry'}),'2026-12-21 收盘的统计，窗口 20 个交易日。行业按当前分类。')
  assert.equal(studyRequest({symbol:'300750.SZ',name:'宁德时代'}),'分析一下 宁德时代 300750')
  assert.equal(studyRequest({symbol:'300750.SZ',name:'300750.SZ'}),'分析一下 300750.SZ')
})

test('the client asks the data route and reports a refusal as one',async()=>{
  const seen:string[]=[]
  const client=createBoardClient(async url=>{
    seen.push(String(url))
    return new Response(JSON.stringify(String(url).includes('boards=1')?{ok:true,boards}:{ok:true,board:null}),{status:200})
  })
  assert.equal((await client.boards())?.boards.length,3)
  assert.equal(await client.members('数据中心(AIDC)'),null)
  assert.deepEqual(seen,['/api/tradingagents/data?boards=1','/api/tradingagents/data?board=%E6%95%B0%E6%8D%AE%E4%B8%AD%E5%BF%83%28AIDC%29'])
  const refused=createBoardClient(async()=>new Response(JSON.stringify({ok:false,code:'CLOUD_QUOTA_EXHAUSTED'}),{status:503}))
  await assert.rejects(refused.boards(),DataRefusal)
  const forbidden=createBoardClient(async()=>new Response('{}',{status:403}))
  await assert.rejects(forbidden.members('x'),DataRefusal)
  const broken=createBoardClient(async()=>new Response('oops',{status:500}))
  await assert.rejects(broken.boards(),/暂时读不到板块数据/)
})

test('a stock is found by the name people type, however the exchange pads it',()=>{
  const members=[{symbol:'000858.SZ',name:'五 粮 液'},{symbol:'000002.SZ',name:'万 科Ａ'},{symbol:'600519.SH',name:'贵州茅台'}]
  const found=(search:string)=>findMembers(members,search).map(m=>m.symbol)
  assert.deepEqual(['五粮液','五 粮 液','万科a','000858','600519.sh',' 茅台 ','宁德时代'].map(found),
    [['000858.SZ'],['000858.SZ'],['000002.SZ'],['000858.SZ'],['600519.SH'],['600519.SH'],[]])
  assert.equal(found('').length,3)
})

test('boards are sized by turnover only when every one has it, never some by money and some by count',()=>{
  const chips={name:'芯片概念',count:881,amount:4184}, reform={name:'国企改革',count:1434,amount:3073}
  const money=boardSizes([chips,reform])
  assert.deepEqual([money.area,money.weight(chips)>money.weight(reform)],['成交额',true])
  const count=boardSizes([chips,{name:'国企改革',count:1434}])
  assert.deepEqual([count.area,count.weight(chips)],['成分股数',881])
  assert.equal(parseBoards({ok:true,boards:{date:'2026-12-25',kind:'concept',boards:[chips]}})?.boards[0].amount,4184)
})
