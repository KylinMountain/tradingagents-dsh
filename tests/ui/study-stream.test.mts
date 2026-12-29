import assert from 'node:assert/strict'
import test from 'node:test'
import {actsOf,askedFor,boardRows,cardNames,cardOf,cardsOf,gatheredRun,indexRows,marketFacts,newsOrder,originalsOf,readingsOf,seenRun,unreadCards} from '../../src/ui/study-stream.ts'
import {parseGathered} from '../../src/ui/client-api.ts'
import {teamFlow} from '../../src/ui/research-activity.ts'
import {workingFamilies} from '../../src/ui/desk-model.ts'
import type {TerminalProduct,TerminalRun} from '../../src/ui/terminal-model.ts'
// The items are built by the Host's own writers, so a change of wording there fails here.
import {boardItems,indexItem,marketContextItem} from '../../src/host/auto-evidence.mjs'

const source='TradingAgents-AShare Cloud', at='2026-12-21T08:00:00.000Z', label=(role:string)=>role
const boards=[{name:'白酒概念',count:47,median20:-1.2,rank5:9,rank20:300,total:379},{name:'量子科技',count:210,median20:8.4,rank5:3,rank20:5,total:379}]
const row={date:'2026-12-21',sessions:20,kind:'concept',market:{count:5216,upPct:84.2,medianPct:1.62,upBig:92,downBig:3},stock:{},boards,
  indices:[{name:'上证指数',date:'2026-12-21',close:3533.79,pct:.83,ret5:1.12,ret20:-2.31,ret60:6.2},{name:'科创50',date:'2026-12-18',close:980.1,pct:-.4}]}
const day=marketContextItem(row,source)!, index=indexItem(row,source)!, board=boardItems(row,source)
const item=(id:string)=>({id,summary:id})
const evidence=[item('market-1'),item('val-1'),item('flow-1'),day,index,...board,item('fin-1'),item('news-1'),item('gap-1')]
const chart={symbol:'600519.SH',asOf:'2026-12-21',source,adjustment:'unadjusted',bars:[{date:'2026-12-21',open:1,high:2,low:1,close:2,volume:3}]}
const analysts=['market_analyst','fundamentals_analyst']
const run=(extra:Partial<TerminalRun>={}):TerminalRun=>({runId:'ta-x',status:'running',stage:'analyst',mode:'standard',evidence,
  analysts:analysts.map(role=>({role,status:'pending'})),products:[],timeline:[],...extra})
const product=(role:string,stage:TerminalProduct['stage'],claims?:[string,string[]][]):TerminalProduct=>({role,stage,title:role,text:role+'的结论',
  evidenceIds:['val-1'],...(claims?{claims:claims.map(([text,evidenceIds])=>({text,evidenceIds}))}:{})})
const working=(...roles:string[])=>roles.map((role,i)=>({id:'c'+i,kind:'role_claimed',at,role}))

test('cards follow the evidence in the order it came, the bars first; a gap is not a card',()=>{
  assert.deepEqual(cardsOf(run()),['chart','val','flow','index','board','fin','news'])
  assert.deepEqual(cardsOf({evidence:[item('news-1'),item('val-1')],chart}),['chart','news','val'])
  assert.deepEqual(cardsOf({}),[])
  assert.equal(cardOf('notice-1'),'news')
  assert.equal(cardOf('memo-1'),undefined)
  // The chips are worked out from the bars, and are a card of their own beside them.
  assert.equal(cardOf('chip-1'),'chip')
  // So are the holders, the list of the ten with what is said of it.
  assert.deepEqual([cardOf('hold-1'),cardOf('hold-list-1'),cardNames.hold.family],['hold','hold','hold'])
  assert.deepEqual(cardsOf({evidence:[item('market-1'),item('chip-1'),item('val-1')],chart}),['chart','chip','val'])
})

test('where the analyst reads on demand, a card comes when it reads that kind',()=>{
  const before=run({reading:{handed:['market-1','val-1','fin-1','gap-1'],read:[]}})
  assert.deepEqual(cardsOf(seenRun(before)),['chart','val','fin'])
  assert.deepEqual(unreadCards(before),['flow','index','board','news'])
  // In the order it read them, whatever the order they were gathered in; an id the study does not have is passed over.
  const after=run({reading:{handed:['market-1','val-1','fin-1','gap-1'],read:['news-1',index.id,'nope']}})
  assert.deepEqual(cardsOf(seenRun(after)),['chart','val','fin','news','index'])
  assert.deepEqual([...askedFor(after)],['news','index'])
  assert.deepEqual(unreadCards(after),['flow','board'])
  // What the seats at work have before them is that, not all the study holds.
  const desk={...before,analysts:[{role:'desk_analyst',status:'running'}],timeline:working('desk_analyst')}
  assert.deepEqual(workingFamilies(seenRun(desk),teamFlow(desk,label)),['market','fin','val'])
  // A study whose seats are handed everything has all of it from the start.
  assert.deepEqual(seenRun(run()),run())
  assert.deepEqual([unreadCards(run()),[...askedFor(run())]],[[],[]])
})

test('a study being gathered has its cards before it has a record',()=>{
  const got=parseGathered({symbol:'600519.SH',asOf:'2026-12-21',chart,kinds:[{kind:'market',items:[]},{kind:'valuation',items:[item('val-1'),{id:3}]},{kind:'news',items:[item('news-1')]},'bad']})!
  assert.deepEqual(got.kinds,[{kind:'market',items:[]},{kind:'valuation',items:[item('val-1')]},{kind:'news',items:[item('news-1')]}])
  // What the analyst will be handed is drawn; the rest is named until it is read.
  assert.deepEqual(cardsOf(seenRun(gatheredRun(got))),['chart','val'])
  assert.deepEqual(unreadCards(gatheredRun(got)),['news'])
  assert.equal(gatheredRun(got).runId,'')
  for(const bad of [null,{},{symbol:'x',asOf:'2026-12-21',kinds:[]},{symbol:'600519.SH',asOf:'soon',kinds:[]}])assert.equal(parseGathered(bad),null)
})

test('a claim stands beside the first evidence it cites, a draft beside the seat\'s own subject',()=>{
  const study=run({products:[product('market_analyst','analyst',[['大盘上涨',[index.id,'val-1']],['估值居中',['gap-1','val-1']]])],timeline:working('fundamentals_analyst')})
  const flow=teamFlow(study,label), seats=[{runId:'ta-x',role:'fundamentals_analyst',phase:'writing' as const,text:'营收'}]
  const readings=readingsOf(study,flow,seats)
  assert.deepEqual([...readings].map(([kind,list])=>[kind,list.map(r=>[r.role,r.text,r.phase])]),[
    ['index',[['market_analyst','大盘上涨',undefined]]],['val',[['market_analyst','估值居中',undefined]]],['fin',[['fundamentals_analyst','营收','writing']]]])
  // Nothing said yet, and a product without claims.
  assert.equal(readingsOf(study,flow,[]).get('fin')![0].phase,'reading')
  assert.equal(readingsOf(run({products:[product('market_analyst','analyst')]}),flow,[]).get('chart')![0].text,'market_analyst的结论')
  // The one analyst who reads every kind writes under the last card, and its claims keep their horizon.
  const desk=run({analysts:[{role:'desk_analyst',status:'running'}],timeline:working('desk_analyst')})
  assert.equal(readingsOf(desk,teamFlow(desk,label),[]).get('news')![0].role,'desk_analyst')
  const said={...product('desk_analyst','analyst'),claims:[{text:'资金流出',evidenceIds:['flow-1'],horizon:'short' as const}]}
  assert.equal(readingsOf(run({products:[said]}),flow,[]).get('flow')![0].horizon,'short')
  // A subject that was not gathered: the reading still has a place.
  assert.equal(readingsOf(run({evidence:[item('news-1')],products:[product('market_analyst','analyst')]}),flow,[]).get('news')!.length,2)
})

test('a card nobody spoke to takes a claim that cites its kind from a card that keeps another',()=>{
  const at=(claims:[string,string[]][])=>{
    const study=run({products:[product('desk_analyst','analyst',claims)]})
    return Object.fromEntries([...readingsOf(study,teamFlow(study,label),[])].map(([kind,list])=>[kind,list.map(r=>r.text)]))
  }
  // As a study on 600519 cited: the market and the news only ever second.
  assert.deepEqual(at([['走势',['market-1',index.id]],['相对大盘',['market-1',day.id]],['量能与批价',['market-1','bars-1','news-1','news-2']],['市盈率',['val-1']]]),
    {chart:['走势'],index:['相对大盘'],news:['量能与批价'],val:['市盈率']})
  // The last claim of a card stays, and a kind no claim cites has none.
  assert.deepEqual(at([['走势',['market-1','news-1']]]),{chart:['走势']})
  // The claim that rests on the kind the most goes.
  assert.deepEqual(at([['批价',['market-1','news-1','news-2']],['走势',['market-1','bars-1','news-1']]]),{chart:['走势'],news:['批价']})
})

test('news shows what the team cited first, then news and announcements in turn',()=>{
  const items=['notice-1','notice-2','notice-3','news-1','news-2'].map(item)
  assert.deepEqual(newsOrder(run({evidence:[item('val-1'),...items]})).map(i=>i.id),['news-1','notice-1','news-2','notice-2','notice-3'])
  assert.deepEqual(newsOrder(run({evidence:items,products:[product('desk_analyst','analyst',[['批价',['news-2','notice-3']]])]})).map(i=>i.id),
    ['notice-3','news-2','news-1','notice-1','notice-2'])
})

test('after the analysts come the rounds of the debate, then each later seat',()=>{
  const study=run({products:[product('bear_researcher','research'),product('bull_researcher','research'),product('bull_researcher','research')],timeline:working('bear_researcher')})
  const acts=actsOf(study,teamFlow(study,label),[{runId:'ta-x',role:'bear_researcher',phase:'writing',text:'反驳'}])
  assert.deepEqual(acts.map(act=>[act.id,act.seats.map(seat=>[seat.role,seat.draft])]),[
    ['debate-1',[['bull_researcher',undefined],['bear_researcher',undefined]]],['debate-2',[['bull_researcher',undefined],['bear_researcher','反驳']]]])
  // The study broke off on the bull side: it is said to have stopped, not to be writing.
  const broken=run({status:'failed',products:[product('bear_researcher','research')],timeline:working('bull_researcher')})
  assert.deepEqual(actsOf(broken,teamFlow(broken,label),[]).map(act=>act.seats.map(seat=>[seat.role,seat.stopped,seat.draft])),[[['bull_researcher',true,undefined],['bear_researcher',undefined,undefined]]])
  const later=run({products:[product('research_manager','trader'),product('reviewer','risk')]})
  assert.deepEqual(actsOf(later,teamFlow(later,label),[]).map(act=>[act.kind,act.seats[0].role]),[['seat','research_manager'],['seat','reviewer']])
  // A full study's risk seats are not its analysts, whatever they are called.
  const risk=run({products:[product('neutral_analyst','risk')]})
  assert.deepEqual(actsOf(risk,teamFlow(risk,label),[]).map(act=>act.seats[0].role),['neutral_analyst'])
  assert.equal(readingsOf(risk,teamFlow(risk,label),[]).size,0)
})

test('indices and boards are read from the Host\'s wording',()=>{
  assert.deepEqual(indexRows(index).map(r=>[r.name,r.close,r.moves.map(m=>m?.text)]),[
    ['上证指数','3533.79',['+0.83%','+1.12%','-2.31%','+6.20%']],['科创50','980.10',['-0.40%',undefined,undefined,undefined]]])
  assert.deepEqual(indexRows(undefined),[])
  assert.deepEqual(boardRows(board).map(r=>[r.name,r.text,r.rank]),[['白酒概念','-1.20%','300/379'],['量子科技','+8.40%','5/379']])
  // Too many boards to detail: the line that names them all.
  const many=boardItems({...row,boards:Array.from({length:40},(_,i)=>({...boards[0],name:'概念'+i,rank20:i+1}))},source)
  assert.ok(many[0].id.startsWith('brd-all-'))
  assert.equal(boardRows(many).length,40)
  assert.deepEqual(boardRows([item('brd-1')]),[])
  // A name with brackets of its own is a name like any other.
  const named=boardItems({...row,boards:Array.from({length:40},(_,i)=>({...boards[0],name:i%3?'概念'+i:'国企改革（央企'+i+'）',rank20:i+1}))},source)
  assert.deepEqual(boardRows(named).slice(0,2).map(r=>[r.name,r.rank]),[['国企改革（央企0）','1/379'],['概念1','2/379']])
  assert.equal(boardRows(named).length,40)
  assert.equal(marketFacts(day)[0],'涨幅不低于 9.8% 的 92 只、跌幅不低于 9.8% 的 3 只')
})

test('the text beside a card is all it was drawn from, and of a list the one picked',()=>{
  const study=run({evidence:['market-1','bars-1','val-1','flow-1','flow-days-1','fin-2026-06-30','fin-2026-09-30','fin-2025-12-31','news-1','notice-1'].map(id=>item(id))})
  const ids=(...args:[Parameters<typeof originalsOf>[1],string?])=>originalsOf(study,...args).map(i=>i.id)
  assert.deepEqual(ids('chart'),['market-1'])
  assert.deepEqual(ids('val'),['val-1'])
  assert.deepEqual(ids('flow'),['flow-1','flow-days-1'])
  assert.deepEqual([ids('fin'),ids('fin','fin-2025-12-31')],[['fin-2026-09-30'],['fin-2025-12-31']])
  // One picked and no longer there gives way to the first.
  assert.deepEqual([ids('news'),ids('news','notice-1'),ids('news','news-9')],[['news-1'],['notice-1'],['news-1']])
  assert.deepEqual(ids('board'),[])
})
