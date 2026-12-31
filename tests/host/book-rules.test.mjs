import assert from 'node:assert/strict'
import test from 'node:test'
import { cents, check, costsOf, deadline, decide, defaultCosts, defaultSettings, inTime, limitsOf, readBars, readSettings, settle } from '../../src/host/book-rules.mjs'

const names={'600001.SH':'甲','600002.SH':'乙','688003.SH':'丙','600004.SH':'丁','600005.SH':'戊','300006.SZ':'己','600007.SH':'ST庚'}, [A,B,C,D,E,F,G]=Object.keys(names)
// 2026-03-02 is a Monday.
const [d2,d3,d4,d5,d6,d9,d10]=['2026-03-02','2026-03-03','2026-03-04','2026-03-05','2026-03-06','2026-03-09','2026-03-10']
const bar=(open,close=open,more={})=>({open,close,preClose:null,upLimit:null,downLimit:null,adj:1,...more})
const listed=(session,...codes)=>({recordedAt:session+'T16:20:00+08:00',stocks:codes.map(code=>[code,names[code]])})

/** An account under the rules alone, evening by evening, with all that came of it kept as the store keeps it. */
function ledger(settings){
  const account={settings:readSettings(settings),costs:defaultCosts}, orders=new Map()
  const l={account,state:{cash:cents(account.settings.capital),holdings:[],orders:[]},trades:[],sold:[],marks:[],orders}
  /** A session's open and close by its bars, then the orders its close makes. */
  l.evening=(session,bars={},extra={})=>{
    const done=settle(account,l.state,{session,bars})
    for(const {id,state,why} of done.orders)Object.assign(orders.get(id),{state,why})
    const made=decide(account,done.state,{session,...extra}).map(order=>({...order,id:orders.size+1,state:'waiting'}))
    for(const order of made)orders.set(order.id=orders.size+1,order)
    l.trades.push(...done.trades.map(trade=>({...trade,decided:orders.get(trade.order).decided})))
    l.sold.push(...done.sold)
    l.marks.push(done.mark)
    l.state={...done.state,orders:[...done.state.orders,...made]}
    assert.equal(l.audit(),undefined,session)
    return {...done,made}
  }
  l.audit=()=>check(account,{positions:[...l.sold,...l.state.holdings],trades:l.trades,mark:l.marks.at(-1)})
  l.states=()=>[...orders.values()].map(order=>[order.side,names[order.code],order.reason,order.state+(order.why?' '+order.why:'')].join(' '))
  return l
}

test('settings are the defaults unless given, and what is not a setting is refused',()=>{
  assert.deepEqual(readSettings(),defaultSettings)
  assert.deepEqual(readSettings({names:5,stop:8,leave:false}),{...defaultSettings,names:5,stop:8,leave:false})
  for(const bad of [null,[],{names:0},{names:51},{names:2.5},{hold:-1},{capital:9999},{capital:'1000000'},{stop:-1},{trail:51},{leave:1},{fee:1}])assert.equal(readSettings(bad),undefined,JSON.stringify(bad))
})

test('a stock on the list is bought at the next open and sold at the open after its time, every cost to the cent',()=>{
  const l=ledger({hold:1})
  // Decided on Monday's close: an equal share of the equity, a tenth of a million.
  assert.deepEqual(l.evening(d2,{},{list:listed(d2,A)}).made,[{side:'buy',code:A,name:'甲',decided:d2,reason:'list',budget:10_000_000,id:1,state:'waiting'}])
  assert.deepEqual(l.marks[0],{session:d2,cash:100_000_000,value:0,equity:100_000_000,ewPct:null,stale:0})
  // 100000 / 10.01 = 9990.0, in hundreds 9900 shares: 99,099.00, commission 29.73, transfer 0.99, slippage 49.55.
  const bought=l.evening(d3,{[A]:bar(10.01,10.5)},{list:listed(d3,A)})
  assert.deepEqual(bought.trades,[{order:1,session:d3,side:'buy',code:A,name:'甲',price:10.01,shares:9900,amount:9_909_900,commission:2973,stamp:0,transfer:99,slippage:4955,cash:90_082_073}])
  assert.deepEqual(bought.mark,{session:d3,cash:90_082_073,value:10_395_000,equity:100_477_073,ewPct:null,stale:0})
  const [held]=l.state.holdings
  assert.deepEqual([held.shares,held.bought,held.held,held.high,held.last,cents(held.cost*9900)],[9900,d3,1,10.5,10.5,9_917_927])
  // Held one session, so it goes; held, it is not bought a second time though it is on the list again.
  assert.deepEqual(bought.made,[{side:'sell',code:A,name:'甲',decided:d3,reason:'hold',id:2,state:'waiting'}])
  // 9900 x 11.00 = 108,900.00, commission 32.67, stamp duty 54.45, transfer 1.09, slippage 54.45.
  const sold=l.evening(d4,{[A]:bar(11,11.2)})
  assert.deepEqual(sold.trades,[{order:2,session:d4,side:'sell',code:A,name:'甲',price:11,shares:9900,amount:10_890_000,commission:3267,stamp:5445,transfer:109,slippage:5445,cash:100_957_807}])
  assert.deepEqual([sold.mark.cash,sold.mark.value,sold.mark.equity,l.state.holdings.length,l.sold[0].sold],[100_957_807,0,100_957_807,0,d4])
  assert.deepEqual(l.states(),['buy 甲 list done','sell 甲 hold done'])
})

test('the smallest commission is charged, and an order is cut to what the cash allows',()=>{
  assert.deepEqual(costsOf(defaultCosts,1_000_000,false),{commission:500,stamp:0,transfer:10,slippage:500})
  assert.deepEqual(costsOf(defaultCosts,1_000_000,true),{commission:500,stamp:500,transfer:10,slippage:500})
  const l=ledger({capital:10_000,names:1,hold:0})
  l.evening(d2,{},{list:listed(d2,A)})
  // 1000 shares at 10.00 with their costs are more than there is: 900 are bought.
  const {trades:[trade]}=l.evening(d3,{[A]:bar(10)})
  assert.deepEqual([trade.shares,trade.amount,trade.commission,trade.transfer,trade.slippage,trade.cash],[900,900_000,500,9,450,99_041])
})

test('a purchase that cannot be made at the open is cancelled and not carried over',()=>{
  const l=ledger({capital:100_000,names:7,hold:0})
  assert.equal(l.evening(d2,{},{list:listed(d2,A,B,C,D,E,F,G)}).made.length,7)
  l.evening(d3,{
    // A did not trade. B opened at its upper limit, worked out from the close before.
    [B]:bar(11,11,{preClose:10}),
    // The STAR board takes 200 at the least, and 14,285 buys 100 of C; of D it buys none.
    [C]:bar(100),[D]:bar(150),
    // Under the limit the exchange gave; the growth board's is 20%; a name with ST has 5%.
    [E]:bar(10.9,10.9,{preClose:10,upLimit:11}),[F]:bar(11.5,11.5,{preClose:10}),[G]:bar(10.5,10.5,{preClose:10})})
  assert.deepEqual(l.states(),['buy 甲 list cancelled no_trade','buy 乙 list cancelled limit','buy 丙 list cancelled lot','buy 丁 list cancelled lot','buy 戊 list done','buy 己 list done','buy ST庚 list cancelled limit'])
  assert.deepEqual(l.state.holdings.map(held=>[held.code,held.shares]),[[E,1300],[F,1200]])
  assert.deepEqual(l.state.orders,[])
  // Still on the list the next evening, it is ordered anew.
  assert.deepEqual(l.evening(d4,{[E]:bar(11),[F]:bar(11.5)},{list:listed(d4,E,A)}).made.map(order=>[order.code,order.decided]),[[A,d4]])
})

test('limit prices are the exchange\'s, else the close before by the board, half a cent rounded up',()=>{
  assert.deepEqual(limitsOf({preClose:9.95,upLimit:null,downLimit:null},A,'甲'),{up:10.95,down:8.96})
  assert.deepEqual(limitsOf({preClose:9.95,upLimit:10.9,downLimit:9},A,'甲'),{up:10.9,down:9})
  assert.deepEqual(limitsOf({preClose:10},F,'己'),{up:12,down:8})
  assert.deepEqual(limitsOf({preClose:10},C,'丙'),{up:12,down:8})
  assert.deepEqual(limitsOf({preClose:10},G,'ST庚'),{up:10.5,down:9.5})
  assert.deepEqual(limitsOf({preClose:10},'920001.BJ','辛'),{up:13,down:7})
  assert.deepEqual(limitsOf({preClose:null},A,'甲'),{up:Infinity,down:-Infinity})
})

test('a sale waits while the stock does not trade or opens at its lower limit, and is then done at the open',()=>{
  const l=ledger({names:1,hold:1})
  l.evening(d2,{},{list:listed(d2,A)})
  assert.deepEqual(l.evening(d3,{[A]:bar(10)}).made.map(order=>order.reason),['hold'])
  // Not traded: the order waits, the holding keeps its last close and is counted as stale; no second order is made for it.
  const idle=l.evening(d4)
  assert.deepEqual([idle.trades,idle.made,idle.mark.stale,idle.mark.value,l.state.orders.length],[[],[],1,99_900_000,1])
  // Shut at the lower limit, 10% under the close before.
  const shut=l.evening(d5,{[A]:bar(9,9,{preClose:10})})
  assert.deepEqual([shut.trades,shut.orders,l.state.orders.length],[[],[{id:2,state:'blocked',why:'limit'}],1])
  const out=l.evening(d6,{[A]:bar(8.5,8.4,{preClose:9,downLimit:8.1})})
  assert.deepEqual([out.trades[0].price,out.trades[0].shares,l.state.orders,l.state.holdings],[8.5,99_900,[],[]])
  assert.deepEqual(l.states(),['buy 甲 list done','sell 甲 hold done'])
})

test('each reason to sell, the first that applies, and none for a stock that did not trade',()=>{
  const holding=(code,more)=>({code,name:names[code],lot:100,shares:100,cost:10,bought:d2,held:3,high:12,last:11,adj:1,adj0:1,traded:true,...more})
  const state=holdings=>({cash:0,holdings,orders:[]})
  const reasons=(settings,holdings,extra={})=>decide({settings:readSettings(settings)},state(holdings),{session:d5,...extra}).map(order=>names[order.code]+' '+order.reason)
  // 8% under what it cost; 10% under its highest close; held its sessions; no longer met.
  assert.deepEqual(reasons({stop:8,hold:0},[holding(A,{last:9.2}),holding(B,{last:9.21})]),['甲 stop'])
  assert.deepEqual(reasons({trail:10,hold:0},[holding(A,{last:10.7}),holding(B,{last:10.9})]),['甲 trail'])
  assert.deepEqual(reasons({hold:3},[holding(A),holding(B,{held:2})]),['甲 hold'])
  assert.deepEqual(reasons({hold:0},[holding(A),holding(B)],{meets:new Set([B])}),['甲 leave'])
  // Whether it is still met could not be asked, or the owner does not sell by it: nothing leaves.
  assert.deepEqual(reasons({hold:0},[holding(A)]),[])
  assert.deepEqual(reasons({hold:0,leave:false},[holding(A)],{meets:new Set()}),[])
  // One reason an order, in the order of the design.
  const all={stop:8,trail:10,hold:3}, none=new Set()
  assert.deepEqual(reasons(all,[holding(A,{last:9}),holding(B,{last:10.5}),holding(C),holding(D,{held:1}),holding(E,{held:1,traded:false,last:1})],{meets:none}),['甲 stop','乙 trail','丙 hold','丁 leave'])
  // A place being sold is free, and one ordered or held is not.
  const full=decide({settings:readSettings({names:2,hold:3})},{cash:1_000_000,holdings:[holding(A),holding(B,{held:1})],orders:[]},{session:d5,list:listed(d5,A,B,C,D)})
  assert.deepEqual(full.map(order=>[order.side,order.code,order.budget]),[['sell',A,undefined],['buy',C,610_000]])
})

test('an ex-date is not a loss: the shares grow as the price fell, and the levels with them',()=>{
  const l=ledger({hold:0,stop:10,trail:10,leave:false})
  l.evening(d2,{},{list:listed(d2,A)})
  l.evening(d3,{[A]:bar(10,10,{adj:1.7})})
  // The factor goes from 1.7 to 1.75: the close falls to 9.70 for much the same worth, and neither level is reached.
  const ex=l.evening(d4,{[A]:bar(9.71,9.7,{adj:1.75})})
  const [held]=l.state.holdings
  assert.ok(Math.abs(held.shares-10_000*1.75/1.7)<1e-9&&!Number.isInteger(held.shares))
  assert.deepEqual([ex.made,cents(held.cost*held.shares),ex.mark.value],[[],10_008_100,cents(held.shares*9.7)])
  assert.ok(Math.abs(held.high-10*1.7/1.75)<1e-12)
  // A fall of its own from there is one: 10% under the adjusted cost.
  assert.deepEqual(l.evening(d5,{[A]:bar(8.7,8.7,{adj:1.75})}).made.map(order=>order.reason),['stop'])
  // The whole holding is sold in one piece, fraction and all.
  const {trades:[sale]}=l.evening(d6,{[A]:bar(8.8,8.8,{adj:1.75})})
  assert.deepEqual([sale.shares,sale.amount,l.state.holdings],[held.shares,cents(held.shares*8.8),[]])
  // A stock the day's factors left out is counted from the first factor it has.
  const late=ledger({hold:0,leave:false})
  late.evening(d2,{},{list:listed(d2,B)})
  late.evening(d3,{[B]:bar(10,10,{adj:null})})
  late.evening(d4,{[B]:bar(10,10,{adj:2})})
  late.evening(d5,{[B]:bar(5,5,{adj:4})})
  assert.deepEqual([late.state.holdings[0].shares,late.marks.at(-1).value],[20_000,10_000_000])
})

test('a suspension across the holding limit: sessions are counted, and it is sold at the first open after it trades again',()=>{
  const l=ledger({hold:3,leave:false})
  l.evening(d2,{},{list:listed(d2,A)})
  assert.deepEqual(l.evening(d3,{[A]:bar(10)}).made,[])
  assert.deepEqual(l.evening(d4,{[A]:bar(10)}).made,[])
  // Its third and fourth sessions held it did not trade: nothing is judged without a close.
  assert.deepEqual([l.evening(d5).made,l.evening(d6).made,l.state.holdings[0].held,l.marks.at(-1).stale],[[],[],4,1])
  assert.deepEqual(l.evening(d9,{[A]:bar(9.5)}).made.map(order=>[order.reason,order.decided]),[['hold',d9]])
  assert.deepEqual(l.evening(d10,{[A]:bar(9.6)}).trades.map(trade=>[trade.side,trade.session,trade.price]),[['sell',d10,9.6]])
})

test('only what could have been known: a list recorded at 09:15 of the next session or later buys nothing',()=>{
  const at=text=>new Date(Date.parse(text.replace(' ','T')+':00+08:00')).toISOString()
  const account={settings:readSettings({hold:1})}, state={cash:100_000_000,orders:[],holdings:[{code:B,name:'乙',lot:100,shares:100,cost:10,bought:d2,held:1,high:10,last:10,adj:1,adj0:1,traded:true}]}
  const made=(recorded,next)=>decide(account,state,{session:d2,next,list:{recordedAt:at(recorded),stocks:[[A,'甲']]}}).map(order=>order.side+' '+order.code)
  assert.deepEqual(made('2026-03-02 16:20',d3),['sell '+B,'buy '+A])
  assert.deepEqual(made('2026-03-03 09:14',d3),['sell '+B,'buy '+A])
  // What rests on prices alone is decided all the same.
  assert.deepEqual(made('2026-03-03 09:15',d3),['sell '+B])
  assert.deepEqual(made('2026-03-03 20:00',d3),['sell '+B])
  // While the next session is not known it is taken for the next weekday, over a weekend too.
  assert.deepEqual([made('2026-03-03 09:14'),made('2026-03-03 09:15')],[['sell '+B,'buy '+A],['sell '+B]])
  assert.equal(deadline(d6),Date.parse('2026-03-09T09:15:00+08:00'))
  assert.deepEqual([inTime(at('2026-03-08 23:00'),d6),inTime(at('2026-03-09 09:15'),d6)],[true,false])
  // Known to be later, a holiday between does not make a list late.
  assert.deepEqual([inTime(at('2026-03-09 12:00'),d6,d10),inTime(at('2026-03-10 09:15'),d6,d10)],[true,false])
})

test('the checks say what does not add up',()=>{
  const l=ledger({hold:1})
  l.evening(d2,{},{list:listed(d2,A,B)})
  l.evening(d3,{[A]:bar(10),[B]:bar(20)})
  l.evening(d4,{[A]:bar(11),[B]:bar(21)})
  const good={positions:[...l.sold,...l.state.holdings],trades:l.trades,mark:l.marks.at(-1)}, {account}=l
  assert.equal(check(account,good),undefined)
  const changed=(key,index,more)=>({...good,[key]:good[key].map((row,i)=>i===index?{...row,...more}:row)})
  assert.equal(check(account,changed('trades',0,{session:d2})),'TRADE_BEFORE_ORDER')
  assert.equal(check(account,changed('trades',1,{commission:0})),'CASH_NOT_REBUILT')
  assert.equal(check(account,changed('positions',0,{shares:1})),'SHARES_NOT_REBUILT')
  assert.equal(check(account,changed('positions',0,{sold:undefined})),'SHARES_NOT_REBUILT')
  assert.equal(check(account,{...good,trades:good.trades.slice(0,3)}),'SHARES_NOT_REBUILT')
  assert.equal(check(account,{...good,mark:{...good.mark,equity:good.mark.equity+2}}),'EQUITY_NOT_REBUILT')
  assert.equal(check(account,{...good,mark:{...good.mark,value:5}}),'EQUITY_NOT_REBUILT')
  assert.equal(check({settings:{...account.settings,capital:100}},good),'CASH_NOT_REBUILT')
})

test('the service\'s bars are read as they traded, and what is not an answer is none',()=>{
  const got=readBars({sessions:[{date:'20260303',ew_pct:0.31234,stocks:5098},{date:'20260302',ew_pct:null},{date:'x'}],complete_to:null,
    bars:{[A]:[{date:'20260302',open:10.01,high:10.2,low:9.95,close:10.1,pre_close:10,up_limit:11,down_limit:9,adj:12.345},{date:'20260303',open:10.1,close:10.2,pre_close:10.1,up_limit:null,down_limit:null,adj:null},{date:'20260304',open:0,close:1}],[B]:'x'}})
  assert.deepEqual(got,{sessions:[{date:d2,ewPct:null},{date:d3,ewPct:0.31234}],bars:{[A]:[{date:d2,open:10.01,close:10.1,preClose:10,upLimit:11,downLimit:9,adj:12.345},{date:d3,open:10.1,close:10.2,preClose:10.1,upLimit:null,downLimit:null,adj:null}]}})
  assert.equal(readBars({sessions:[],bars:{},complete_to:'20260303'}).completeTo,d3)
  for(const bad of [null,{},{sessions:[]},{sessions:{},bars:{}},{sessions:[],bars:[]}])assert.equal(readBars(bad),undefined)
})
