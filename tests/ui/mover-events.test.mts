import assert from 'node:assert/strict'
import test from 'node:test'
import {filterMovers,latestMovers,moverClock,moverCounts,moverMark,moverText,moverTone,parseMovers,sessionMinute} from '../../src/ui/mover-events.ts'

const day='2026-12-28'
const at=(clock:string)=>day+'T'+clock+':00+08:00'
const row=(clock:string,ts_code:string,kind:string,more:Record<string,unknown>={})=>({trade_time:at(clock),ts_code,name:'名'+ts_code.slice(0,6),kind,price:10.25,pct_chg:2.5,...more})
const rows=[
  row('10:03','600001.SH','surge',{change_pct:2.5,window_min:3}),
  row('10:07','600002.SH','plunge',{change_pct:-3.12,window_min:4.4,pct_chg:-4.1}),
  row('10:05','600003.SH','volume',{window_min:3,volume_ratio:6,amount_yi:1.8}),
  row('10:01','600005.SH','limit_up',{pct_chg:10}),
  row('10:09','600005.SH','limit_open',{pct_chg:8}),
  row('10:02','600006.SH','limit_down',{pct_chg:-10}),
]

test('movers are parsed newest first, and a row that cannot be worded is left out',()=>{
  const parsed=parseMovers([...rows,
    rows[0],                                                   // the same event twice
    row('10:10','600007.SH','surge'),                          // a fast move without its size
    row('10:10','600008.SH','volume',{window_min:3}),          // a burst without its ratio
    row('10:10','600009.SH','breakout',{change_pct:9}),        // a kind this panel does not know
    row('10:10','贵州茅台','limit_up'),
    {...row('10:10','600010.SH','limit_up'),trade_time:'2026-12-25T10:10:00+08:00'},   // another day's
    {...row('10:10','600011.SH','limit_up'),price:'10.25'},
    null,'text'],day)
  assert.deepEqual(parsed.map(m=>moverClock(m)+' '+m.symbol+' '+m.kind),[
    '10:09 600005.SH limit_open','10:07 600002.SH plunge','10:05 600003.SH volume','10:03 600001.SH surge','10:02 600006.SH limit_down','10:01 600005.SH limit_up'])
  assert.deepEqual(parsed[3],{at:at('10:03'),symbol:'600001.SH',name:'名600001',kind:'surge',price:10.25,pct:2.5,change:2.5,window:3})
  assert.deepEqual(parseMovers(undefined,day),[])
  assert.deepEqual(parseMovers({rows},day),[])
})

test('an event is worded as what happened, with its figures',()=>{
  const [open,plunge,volume,surge,down,up]=parseMovers(rows,day)
  assert.equal(moverText(surge),'3 分钟内上涨 2.50%')
  assert.equal(moverText(plunge),'4 分钟内下跌 3.12%')
  assert.equal(moverText(volume),'3 分钟成交 1.80 亿元，约为当日此前平均速度的 6.0 倍')
  assert.deepEqual([up,down,open].map(moverText),['触及涨停','触及跌停','涨停打开'])
  assert.deepEqual([surge,up,plunge,down,volume,open].map(moverTone),['up','up','down','down',undefined,undefined])
  // No word of what follows: nothing a reader could take for advice.
  for(const m of [open,plunge,volume,surge,down,up])assert.doesNotMatch(moverText(m),/买|卖|机会|信号|建议|看多|看空|有望|警惕|关注/)
})

test('the list is narrowed to the watched stocks and to a kind, and counts follow the scope',()=>{
  const all=parseMovers(rows,day), watched=new Set(['600005.SH','600003.SH'])
  assert.equal(filterMovers(all,{watched:false,kind:'all'},watched).length,6)
  assert.deepEqual(filterMovers(all,{watched:true,kind:'all'},watched).map(m=>m.symbol+' '+m.kind),['600005.SH limit_open','600003.SH volume','600005.SH limit_up'])
  assert.deepEqual(filterMovers(all,{watched:true,kind:'volume'},watched).map(m=>m.symbol),['600003.SH'])
  assert.deepEqual(filterMovers(all,{watched:true,kind:'plunge'},watched),[])
  assert.deepEqual(moverCounts(all),{all:6,surge:1,plunge:1,volume:1,limit_up:1,limit_down:1,limit_open:1})
  assert.equal(moverCounts(filterMovers(all,{watched:true,kind:'all'},watched)).all,3)
  // The badge beside a watched stock is its newest event.
  assert.equal(latestMovers(all).get('600005.SH')?.kind,'limit_open')
  assert.equal(latestMovers(all).get('600519.SH'),undefined)
})

test('the mark above the pages counts the day, and calls new only what a watched stock did since it was last looked at',()=>{
  const all=parseMovers(rows,day), watched=new Set(['600005.SH','600003.SH'])
  assert.deepEqual(moverMark(all,new Set(),''),{total:6,mine:0,fresh:0})
  const first=moverMark(all,watched,'')
  assert.deepEqual([first.total,first.mine,first.fresh,first.newest?.kind],[6,3,3,'limit_open'])
  const later=moverMark(all,watched,at('10:05'))
  assert.deepEqual([later.mine,later.fresh,later.newest?.kind],[3,1,'limit_open'])
  assert.deepEqual(moverMark(all,watched,at('10:09')),{total:6,mine:3,fresh:0})
  assert.deepEqual(moverMark([],watched,''),{total:0,mine:0,fresh:0})
})

test('the list is asked for while a session is under way and for minutes after each half, not over lunch or at a weekend',()=>{
  const at=(clock:string,date='2026-12-28')=>Date.parse(date+'T'+clock+':00+08:00')   // a Monday
  for(const [clock,want] of [['09:29',false],['09:30',true],['11:30',true],['11:34',true],['11:35',false],['12:59',false],['13:00',true],['15:00',true],['15:04',true],['15:05',false],['20:00',false]] as const)
    assert.equal(sessionMinute(at(clock)),want,clock)
  assert.equal(sessionMinute(at('10:00','2026-12-26')),false)   // a Saturday
  assert.equal(sessionMinute(at('10:00','2026-12-27')),false)
})
