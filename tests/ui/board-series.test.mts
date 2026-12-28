import assert from 'node:assert/strict'
import test from 'node:test'
import {createSeriesClient,dayReading,parseBoardSeries,plot,trendFigures,trendGeometry,trendNote,type BoardSeries} from '../../src/ui/board-series.ts'
import {DataRefusal} from '../../src/ui/data-api.ts'

const series={board:'固态电池',date:'2026-12-21',kind:'concept',asOf:'2026-09-21',members:120,ret5:1.2,ret20:9.6,ret60:-4,days:[
  {date:'2026-12-17',index:100,pct:.8,upPct:60,count:118,amount:400},
  {date:'2026-12-18',index:98,pct:-2,upPct:20,count:120,amount:500},
  {date:'2026-12-21',index:100.94,pct:3,upPct:90.4,count:120,amount:250}]}
const live={...series,days:[...series.days,{date:'2026-12-22',index:99.93,pct:-1,upPct:35,count:119,amount:88.4,live:'10:32'}]}

test('a board\'s series is read strictly, and what cannot be drawn is none',()=>{
  assert.deepEqual(parseBoardSeries({ok:true,series}),series)
  assert.deepEqual(parseBoardSeries({ok:true,series:live}),live)
  // Out of order, without an index or a change, or with no member trading: not a session.
  const odd=parseBoardSeries({series:{...series,asOf:'x',ret60:null,days:[series.days[0],{...series.days[0],date:'2026-12-16'},{date:'2026-12-18',index:0,pct:1,count:3},
    {date:'2026-12-18',index:99,count:3},{date:'2026-12-18',index:99,pct:-1,count:0},{date:'2026-12-18',index:99,pct:-1,count:3,amount:'9'},'x']}})
  assert.deepEqual([odd?.asOf,odd?.ret60,odd?.days],[undefined,undefined,[series.days[0],{date:'2026-12-18',index:99,pct:-1,count:3}]])
  for(const raw of [null,{ok:true,series:null},{series:{...series,date:'x'}},{series:{...series,board:''}},{series:{...series,days:[series.days[0]]}}])assert.equal(parseBoardSeries(raw),null)
})

test('the figures are the newest session\'s and the windows\' up to the last close',()=>{
  assert.deepEqual(trendFigures(series as BoardSeries),[{label:'当日',value:'+3.00%',tone:'up'},{label:'5 日',value:'+1.20%',tone:'up'},
    {label:'20 日',value:'+9.60%',tone:'up'},{label:'60 日',value:'-4.00%',tone:'down'},{label:'当日上涨占比',value:'90.4%'}])
  // While a session is under way the day is the snapshot's, and the windows say which close they are of.
  assert.deepEqual(trendFigures(live as BoardSeries).map(s=>[s.label,s.value,s.note]),[['当日','-1.00%','盘中 10:32'],['5 日','+1.20%','12-21 收盘'],
    ['20 日','+9.60%','12-21 收盘'],['60 日','-4.00%','12-21 收盘'],['当日上涨占比','35.0%','盘中 10:32']])
  // A window the service cannot give is left out, not shown as nothing.
  assert.deepEqual(trendFigures({...series,ret20:undefined,ret60:undefined} as BoardSeries).map(s=>s.label),['当日','5 日','当日上涨占比'])
})

test('a session reads as its own figures, and the note says what the members and the line are',()=>{
  assert.deepEqual(dayReading(series.days[1]).map(s=>s.label+' '+s.value),['点位 98.00','当日 -2.00%','上涨 20%','成交 500 亿'])
  assert.deepEqual(dayReading(live.days[3]).map(s=>s.label+' '+s.value).at(-1),'截至快照成交 88 亿')
  assert.deepEqual(dayReading({date:'2026-12-18',index:99,pct:0,count:3,amount:2.34}).map(s=>s.value),['99.00','0.00%','2.3 亿'])
  const note=trendNote(series as BoardSeries)
  assert.match(note,/^按当前成分股回算，成分截至 2026-09-21，共 120 只。走势线从 12-17 的 100 起，每天按成分股涨跌的中位数连乘。5、20、60 日/)
  assert.match(trendNote({...series,kind:'industry',asOf:undefined,members:undefined,ret5:undefined,ret20:undefined,ret60:undefined} as BoardSeries),/^按当前成分股回算，成分按当前分类。走势线[^。]+。$/)
})

test('the line keeps to the upper part of the box and the turnover to the lower, on one axis',()=>{
  const g=trendGeometry(series.days)
  assert.ok(Math.abs(g.y(100.94)-plot.top)<1e-9)
  assert.ok(Math.abs(g.y(98)-(plot.top+plot.line))<1e-9&&g.y(98)<plot.bars)
  assert.equal(g.base,g.y(100))
  assert.deepEqual(g.bars,[400,500,250].map(v=>v/500*(100-plot.bars)))
  assert.match(g.path,/^M0\.00 .*L1\.00 .*L2\.00 /)
  // The scale is marked at the start, the highest and the lowest and the top of the columns, less an end that stands beside the start.
  assert.deepEqual(g.marks.map(m=>m.text),['100','100.9','98.0','500 亿'])
  const flat=trendGeometry([...series.days.slice(0,2),{...series.days[2],index:100.1}])
  assert.deepEqual(flat.marks.map(m=>m.text),['100','98.0','500 亿'])
  // No turnover known, and a board that has not moved: still a line, with no columns and no scale.
  const still=trendGeometry([{date:'2026-12-17',index:100,pct:0,count:3},{date:'2026-12-18',index:100,pct:0,count:3}])
  assert.deepEqual([still.bars,still.marks.map(m=>m.text)],[[0,0],['100']])
  assert.doesNotMatch(still.path,/NaN/)
})

test('the client asks for one board by name; none, a refusal and a failure are told apart',async()=>{
  const asked:string[]=[]
  const reply=(status:number,body:unknown)=>createSeriesClient((async(url:RequestInfo|URL)=>{asked.push(String(url));return new Response(JSON.stringify(body),{status})}) as typeof fetch)
  assert.deepEqual(await reply(200,{ok:true,series})('固态电池'),series)
  assert.deepEqual(asked,['/api/tradingagents/data?boardSeries='+encodeURIComponent('固态电池')])
  assert.equal(await reply(200,{ok:true,series:null})('固态电池'),null)
  await assert.rejects(reply(403,{ok:false})('固态电池'),DataRefusal)
  await assert.rejects(reply(503,{ok:false,code:'CLOUD_UNAVAILABLE'})('固态电池'),/暂时读不到这个板块的走势/)
})
