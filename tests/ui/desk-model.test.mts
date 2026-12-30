import assert from 'node:assert/strict'
import test from 'node:test'
import {chips,closeLine,coverFacts,answerPieces,citedFamilies,dayMoves,deskStudy,families,familyOf,flowAmounts,flowDays,flowItem,gatheredFamilies,holders,movingAverage,presentFamilies,priceTicks,readsOf,results,risers,studyAnswer,teamThreads,uncitedFamilies,valuation,workingFamilies} from '../../src/ui/desk-model.ts'
import {teamFlow} from '../../src/ui/research-activity.ts'
import type {TerminalRun} from '../../src/ui/terminal-model.ts'
// The items are built by the Host's own writers, so a change of wording there fails here.
import {chipItem,evidenceFor,holderItems,marketContextItem,marketSummary,moneyflowDayItems,moneyflowItem,valuationItem} from '../../src/host/auto-evidence.mjs'
import {holderRow,tableRows} from '../../src/host/cloud.mjs'
import {counts,holderFields,holderList,holderTable} from '../host/holders-fixture.mjs'

const held=(items:unknown[])=>holderItems(holderRow(tableRows({code:0,data:{fields:holderFields,items}}),'600519.SH','2026-12-21'),source)
const source='TradingAgents-AShare Cloud', at='2026-12-21T08:00:00.000Z'
const bars=Array.from({length:70},(_,i)=>({date:new Date(Date.UTC(2026,8,1+i)).toISOString().slice(0,10),open:100+i,high:102+i,low:99+i,close:101+i,volume:1e6}))
const market=marketSummary({symbol:'600519.SH',asOf:'2026-12-21',source,adjustment:'unadjusted',bars})!
const flow=moneyflowItem(Array.from({length:20},(_,i)=>({date:'2026-12-'+String(21-i).padStart(2,'0'),extraLarge:3200,large:-9680,medium:3000,small:3480})),source)!
const val=valuationItem([{date:'2026-12-21',peTtm:22.84,pb:6.92,totalMv:187956000,turnover:.22},...[18.97,20,21,23.46].map(peTtm=>({date:'2026-12-18',peTtm}))],source)!
const day=marketContextItem({date:'2026-12-21',sessions:20,market:{count:5216,upPct:84.2,medianPct:1.62}},source)!
const fin=[{id:'fin-2026-09-30',summary:'2026 年三季报（截至 2026-09-30，2026-10-28 披露）：营业总收入 1334.77 亿元，同比 +1.96%；归母净利润 644.66 亿元，同比 -0.25%；毛利率 89.58%。'},
  {id:'fin-2026-06-30',summary:'2026 年半年报（截至 2026-06-30，2026-08-15 披露）：归母净利润 445.20 亿元，同比 -1.95%。'}]
const news={id:'news-a1',summary:'新闻（2026-12-20，某报）：动销观察。'}, notice={id:'notice-AN1',summary:'公告（2026-12-20，重大事项）：关于回购的公告'}
const evidence=[market,flow,val,day,...fin,news,notice,...held(holderTable),{id:'gap-2026-12-21',summary:'自动取证说明：无。'}]
const label=(role:string)=>role
const analysts=['market_analyst','fundamentals_analyst','news_analyst','smart_money_analyst']
const run=(extra:Partial<TerminalRun>={}):TerminalRun=>({runId:'ta-x',status:'running',stage:'analyst',mode:'standard',symbol:'600519.SH',evidence,
  analysts:analysts.map(role=>({role,status:'completed'})),products:[],timeline:[],...extra})
const product=(role:string,evidenceIds:string[])=>({role,stage:'analyst' as const,title:'',text:'结论',evidenceIds})

test('evidence falls into the desk\'s kinds, and what is missing is not one',()=>{
  assert.deepEqual(evidence.map(item=>familyOf(item.id)),['market','flow','val','brd','fin','fin','news','news','hold','hold',undefined])
  assert.deepEqual(presentFamilies({evidence}),families.map(f=>f.id))
  assert.deepEqual(presentFamilies({}),[])
})

test('each analyst is shown reading the kinds the Host hands it',()=>{
  for(const role of ['market_analyst','volume_price_analyst','smart_money_analyst','fundamentals_analyst','news_analyst','social_media_analyst','macro_analyst','bull_researcher'])
    assert.deepEqual([...readsOf(role,evidence)],presentFamilies({evidence:evidenceFor(role,evidence)}),role)
  // With none of its own kinds a seat is handed all there is.
  assert.deepEqual([...readsOf('news_analyst',[flow,val])],['flow','val'])
})

test('an answer is cut at the figures the evidence states, and says which kinds they are from',()=>{
  const text='截至 2026-12-21，主力净流出 12.96 亿元，市盈率 22.84，另有 77.77% 没有出处，近 5 日看不出方向。'
  const pieces=answerPieces(text,evidence)
  assert.equal(pieces.map(piece=>piece.text).join(''),text)
  assert.deepEqual(pieces.filter(piece=>piece.evidenceIds).map(piece=>[piece.text,piece.family]),[['12.96 亿元','flow'],['22.84','val']])
  assert.deepEqual(citedFamilies(pieces),['flow','val'])
  assert.deepEqual(answerPieces('没有数字',evidence),[{text:'没有数字'}])
  // Digits inside a longer number are left alone.
  assert.deepEqual(answerPieces('比 122.84 低，为 22.84',evidence).filter(p=>p.evidenceIds).length,1)
  assert.equal(answerPieces('比 122.84 低，为 22.84',evidence).at(-1)!.text,'22.84')
  assert.deepEqual(answerPieces('收 22.845，前值 22.84。',evidence).map(p=>[p.text,!!p.evidenceIds]),[['收 22.845，前值 ',false],['22.84',true],['。',false]])
})

test('a figure of a text that says what it rests on is one of those items\' own, number and unit',()=>{
  const chip={id:'chip-2026-12-28',summary:'筹码分布：280.00 至 320.00 3.8%、320.00 以上 9.1%。'}, index={id:'mkt-idx-2026-12-28',summary:'主要指数：低于 60 日均值 2.66%。'}
  const holder={id:'hold-list-2026-09-30',summary:'前十大流通股东：2 香港中央结算有限公司，持 1.06 亿股，占流通股 11.73%，较上期 +320.00 万股。'}
  const listed={id:'flow-list-2026-12-16',summary:'龙虎榜：2026-12-16 「日涨幅偏离值」，收盘 55.55（+8.12%），净额 +2.66 亿元（占成交额 +6.65%）。'}
  const all=[chip,index,holder,listed], from=(text:string,...cited:string[])=>answerPieces(text,all,cited).filter(piece=>piece.evidenceIds).map(piece=>[piece.text,piece.family,piece.evidenceIds!.join()])
  assert.deepEqual(from('香港中央结算有限公司占流通股 11.73%，较上期增加 320.00 万股。',holder.id),[['11.73%','hold',holder.id],['320.00 万','hold',holder.id]])
  assert.deepEqual(from('12 月 16 日上榜，净额 +2.66 亿元。',listed.id),[['+2.66 亿元','flow',listed.id]])
  // Among the items cited an equal number of another unit is no source either; the same amount in another unit is.
  assert.deepEqual(from('较上期增加 320.00 万股。',chip.id,holder.id),[['320.00 万','hold',holder.id]])
  assert.deepEqual(from('净额 +2.66 亿元。',index.id,listed.id),[['+2.66 亿元','flow',listed.id]])
  assert.deepEqual(from('净额 26600.0 万元，收盘 55.55 元。',listed.id).map(([text])=>text),['26600.0 万元','55.55 元'])
  // What the cited items do not state is not marked as if they did.
  assert.deepEqual(from('较上期增加 320.00 万股。',listed.id),[])
  // Citing nothing, a text has its figures looked for in all there is, as an answer has.
  assert.deepEqual(from('较上期增加 320.00 万股。'),[['320.00 万','market',chip.id+','+holder.id]])
})

test('the desk shows the newest study that can be read',()=>{
  const turn=(requestId:string,extra={})=>({requestId,text:'问',status:'answered' as const,...extra})
  const rows=[turn('a',{runId:'r1'}),turn('b',{runId:'r2'}),turn('c',{runId:'r3',code:'RESEARCH_RECEIPT_UNREADABLE'}),turn('d'),{requestId:'e',text:'问',status:'sending' as const}]
  assert.equal(deskStudy(rows)?.runId,'r2')
  assert.equal(deskStudy([]),undefined)
  assert.equal(studyAnswer(run()),undefined)
  assert.equal(studyAnswer(run({report:{kind:'published',outcome:'approved',synthesis:product('research_manager',[])}})),'结论')
})

test('threads carry what a seat has before it, then only what it cited',()=>{
  const waiting=run({analysts:analysts.map(role=>({role,status:'pending'}))})
  assert.ok(teamThreads(waiting,teamFlow(waiting,label)).every(thread=>thread.state==='idle'))
  const live=run({products:[product('market_analyst',[market.id]),product('fundamentals_analyst',[fin[0].id,val.id])],
    timeline:[{id:'1',kind:'role_claimed',at,role:'bull_researcher',stage:'research'}]})
  const threads=teamThreads(live,teamFlow(live,label))
  const between=(from:string,to:string)=>threads.filter(t=>t.from===from&&t.to===to).map(t=>t.family+' '+t.state)
  assert.deepEqual(threads.filter(t=>t.to==='market_analyst').map(t=>t.from+' '+t.state),['market done'])
  assert.deepEqual(between('fundamentals_analyst','bull_researcher'),['fin flowing','val flowing'])
  assert.deepEqual(between('fundamentals_analyst','bear_researcher'),['fin idle','val idle'])
  // A kind that every analyst has left out is named as such, and only once they are all through.
  const kinds=presentFamilies(live), through=run({analysts:[],products:[product('market_analyst',[market.id])]}), flow=teamFlow(through,label)
  const one={columns:[{...flow.columns[0],nodes:[{role:'market_analyst',label:'',stage:'analyst',state:'done'}]}]} as typeof flow
  assert.deepEqual(uncitedFamilies(kinds,one,[{family:'market',from:'market',to:'market_analyst',state:'done'}]),kinds.filter(f=>f!=='market'))
  assert.deepEqual(uncitedFamilies(kinds,teamFlow(live,label),threads),[])
  // What the seats before it left out still comes to a seat that cited it, from the evidence itself.
  const ruled=run({status:'completed',analysts:[{role:'market_analyst',status:'completed'}],
    products:[...['market_analyst','bull_researcher','bear_researcher'].map(role=>product(role,[market.id])),product('research_manager',[market.id,val.id])]}), late=teamThreads(ruled,teamFlow(ruled,label))
  assert.deepEqual(late.filter(t=>t.to==='research_manager'&&t.family==='val').map(t=>t.from+' '+t.state),['val done'])
  // A quick study has the director alone, who reads everything.
  const quick=run({mode:'quick',analysts:[]})
  assert.equal(teamThreads(quick,teamFlow(quick,label)).length,families.length)
})

test('while a study runs the desk points at what came in, then at what the seats at work read',()=>{
  const gathering=run({evidence:[],analysts:[],timeline:[{id:'1',kind:'evidence_collected',at,category:'valuation',outcome:'ok',count:1},
    {id:'2',kind:'evidence_collected',at,category:'moneyflow',outcome:'ok',count:1},{id:'3',kind:'evidence_collected',at,category:'news',outcome:'none',count:0}]})
  assert.deepEqual(gatheredFamilies(gathering),['val','flow'])
  assert.deepEqual(workingFamilies(gathering,teamFlow(gathering,label)),['flow'])
  const working=run({analysts:[{role:'news_analyst',status:'running'}]})
  assert.deepEqual(workingFamilies(working,teamFlow(working,label)),['news'])
})

test('panels read their figures from the Host\'s wording',()=>{
  assert.deepEqual(flowAmounts(flow).map(row=>[row.name,row.text,row.value]),[['主力','-12.96 亿元',-12.96],['特大单','+6.40 亿元',6.4],['大单','-19.36 亿元',-19.36],
    ['中小单','+12.96 亿元',12.96],['主力近 5 日','-3.24 亿元',-3.24]])
  assert.deepEqual(flowAmounts({id:'flow-x',summary:'换了写法。'}),[])
  const read=valuation(val)!
  assert.deepEqual([read.pe,read.low,read.high,read.days],[22.84,18.97,23.46,'5'])
  assert.deepEqual(read.facts,[{name:'市盈率 TTM',value:'22.84'},{name:'市净率',value:'6.92'},{name:'总市值',value:'18795.60 亿元'},{name:'换手率',value:'0.22%'}])
  assert.equal(valuation(undefined),null)
  assert.deepEqual(results({evidence}),[{id:'fin-2026-06-30',name:'26 半年报',revenue:undefined,profit:-1.95},{id:'fin-2026-09-30',name:'26 三季报',revenue:1.96,profit:-.25}])
  assert.equal(risers({evidence}),84.2)
  assert.deepEqual(dayMoves({evidence}).map(move=>move.name),['近 5 日','近 20 日','近 60 日'])
  assert.equal(dayMoves({evidence})[0].pct,'+'+((170/165-1)*100).toFixed(2)+'%')
})

test('the money flow is read from the item that adds it up, a day of the table never passing for the sum',()=>{
  const rows=Array.from({length:3},(_,i)=>({date:'2026-12-'+(21-i),extraLarge:-5000,large:20000+i,medium:-9000,small:-6000}))
  const [sum,table]=[moneyflowItem(rows,source)!,moneyflowDayItems(rows,source)[0]]
  // In the order the analyst read them, the table may come first or alone.
  assert.equal(flowItem({evidence:[table,sum]})!.id,sum.id)
  assert.equal(flowItem({evidence:[table]})!.id,table.id)
  assert.equal(flowItem({evidence:[]}),undefined)
  assert.deepEqual(flowAmounts(table),[])
  assert.deepEqual(flowDays(table).map(day=>[day.name,day.text]),[['12-21','+1.50 亿元'],['12-20','+1.50 亿元'],['12-19','+1.50 亿元']])
  assert.deepEqual([flowDays(sum),flowDays(undefined)],[[],[]])
})

test('averages begin once there are enough bars, and price marks are round',()=>{
  assert.deepEqual(movingAverage(bars.slice(0,4),3),[undefined,undefined,102,103])
  assert.deepEqual(priceTicks(1384,1562),[1400,1450,1500,1550])
  assert.deepEqual(priceTicks(5,5),[5])
})

test('a report opens with figures its evidence states, and leaves out what it does not',()=>{
  const evidence=[
    {id:'market-1',summary:'日线（不复权）；最新收盘 3.88（2026-12-24）；近 5 日 +0.52%，近 20 日 -4.90%；20 日均线 4.02。'},
    {id:'val-1',summary:'估值（2026-12-24）：市盈率 TTM 11.58，市净率 0.83，总市值 62.45 亿元。'}]
  assert.deepEqual(coverFacts({evidence}),[{name:'12-24 收盘',text:'3.88 元'},{name:'近 5 日',text:'+0.52%',value:.52},{name:'近 20 日',text:'-4.90%',value:-4.9},
    {name:'市盈率 TTM',text:'11.58'},{name:'总市值',text:'62.45 亿元'}])
  // With a snapshot of the session the price is the snapshot's, not the last close.
  assert.deepEqual(coverFacts({evidence,spot:{at:'2026-12-25T10:02:59+08:00',price:3.9,pct:.52}}).slice(0,2),[{name:'盘中 10:02',text:'3.9 元'},{name:'较昨收',text:'+0.52%',value:.52}])
  assert.deepEqual(coverFacts({evidence:[]}),[])
})

test('the closes are drawn in a box of a hundred, the highest at the top',()=>{
  const bars=[10,12,11].map((close,i)=>({date:'2026-12-0'+(i+1),open:close,high:close,low:close,close,volume:1}))
  assert.deepEqual(closeLine(bars),{path:'M0 100L50 0L100 50',end:50})
  assert.equal(closeLine(bars.slice(0,1)),null)
  assert.equal(closeLine([bars[0],bars[0]])!.end,50)
})

test('the chip item is read back as its readings and its picture by price',()=>{
  const item=chipItem({date:'2026-12-21',from:'2023-12-22',sessions:728,coverage:86.42,close:12.5,avgCost:11.8,profitPct:62.31,peak:11.6,
    band90:{low:10.2,high:13.9,concentration:15.35},band70:{low:10.9,high:13.1,concentration:9.17},earlier:[{sessions:5,avgCost:11.75,profitPct:58.02}],
    bands:[{high:10,pct:1},{low:10,high:11,pct:20},{low:11,high:12,pct:38},{low:12,high:13,pct:25.5},{low:13,high:14,pct:14.5},{low:14,pct:1}]},source)!
  assert.equal(familyOf(item.id),'market')
  assert.deepEqual(chips(item),{close:12.5,avgCost:11.8,profit:62.31,
    bands:[{high:10,pct:1},{low:10,high:11,pct:20},{low:11,high:12,pct:38},{low:12,high:13,pct:25.5},{low:13,high:14,pct:14.5},{low:14,pct:1}],
    facts:[{name:'获利盘',value:'62.31%'},{name:'平均成本',value:'11.80'},{name:'最密集价位',value:'11.60'},
      {name:'90% 成本区间',value:'10.20 – 13.90'},{name:'90% 集中度',value:'15.35%'},{name:'70% 成本区间',value:'10.90 – 13.10'},{name:'70% 集中度',value:'9.17%'}]})
  // The daily item stays the one the moves are read from, with chips beside it.
  assert.deepEqual(dayMoves({evidence:[item,market]}),dayMoves({evidence:[market]}))
  for(const role of ['market_analyst','volume_price_analyst','smart_money_analyst','news_analyst'])
    assert.deepEqual([...readsOf(role,[...evidence,item])],presentFamilies({evidence:evidenceFor(role,[...evidence,item])}),role)
  assert.equal(chips({id:'chip-1',summary:'筹码分布：另一种写法。'}),null)
  assert.equal(chips(undefined),null)
})

test('the holder items are read back as a table and a series of counts',()=>{
  const value=holders({evidence:held(holderTable)})!
  assert.deepEqual([value.when,value.top,value.scaled,value.rows.length],['截至 2026-09-30，2026-10-28 公告',{ratio:75.14,move:'+0.17 个百分点'},false,11])
  assert.deepEqual(value.rows.slice(0,3),[{name:'甲子控股集团有限公司',ratio:'45.78%',change:'不变'},{name:'香港中央结算有限公司',ratio:'11.73%',change:'+320.00 万股',mark:'增'},
    {name:'乙丑产业投资基金合伙企业（有限合伙）',ratio:'5.17%',change:'-250.00 万股',mark:'减'}])
  assert.deepEqual([value.rows[7],value.rows[10]],[{name:'某银行股份有限公司－新能源混合型证券投资基金',ratio:'1.20%',change:'',mark:'新进'},
    {name:'某保险股份有限公司－传统－普通保险产品',ratio:'1.22%',change:'',mark:'退出'}])
  assert.deepEqual(value.counts.map(count=>count.num),[185000,178700,172400,166100])
  assert.deepEqual([value.countWhen,value.countNote],['截至 2026-09-30，2026-10-28 公告','-3.65%'])
  // Two who left, one with brackets in the name; no period before; the counts alone; other wording.
  const two=held([...holderList('float','20260930','20261028',[['甲',2e8,20,0,'unchanged']],20,-3,1.4),...holderList('float','20260630','20260828',[['甲',2e8,20],['乙（有限合伙）',2e6,2,null,'gone'],['丙',1e6,1,null,'gone']],23)])
  assert.deepEqual(holders({evidence:two})!.rows.map(row=>[row.name,row.mark]),[['甲',undefined],['乙（有限合伙）','退出'],['丙','退出']])
  assert.equal(holders({evidence:two})!.scaled,true)
  const first=holders({evidence:held(holderList('float','20260930','20261028',[['甲',2e8,20]],20))})!
  assert.deepEqual([first.rows,first.top,first.counts],[[{name:'甲',ratio:'20.00%',change:''}],{ratio:20},[]])
  assert.deepEqual([holders({evidence:held(counts)})!.rows,holders({evidence:held(counts)})!.counts.length],[[],4])
  assert.equal(holders({evidence:[{id:'hold-1',summary:'股东结构：另一种写法。'}]}),null)
  assert.equal(holders({}),null)
})
