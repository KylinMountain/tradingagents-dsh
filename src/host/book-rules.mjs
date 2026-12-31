import { shiftDay, validDay } from './market-days.mjs'

/**
 * The rules of a strategy's paper book. Every trade is decided on the figures
 * of a session's close and done at the next session's open; no model chooses
 * anything. It reads no file, asks nobody and has no clock: given an account,
 * what it holds and has ordered, and a session's bars or list, it returns the
 * trades, the orders and the mark. Money is counted in cents, whole numbers.
 *
 * account  {settings:{capital,names,hold,leave,stop,trail},costs:{commission,least,stamp,transfer,slippage}}
 * state    {cash,holdings:[holding],orders:[order]}, the orders being those not yet over
 * holding  {code,name,lot,shares,cost,bought,held,high,last,adj,adj0,traded}; lot is what was bought, cost is a share's with what buying it cost
 * order    {id,side,code,name,decided,reason,budget?}
 * bar      {open,close,preClose,upLimit,downLimit,adj}, as traded; a stock that did not trade has none
 */
export const defaultSettings={capital:1_000_000,names:10,hold:20,leave:true,stop:0,trail:0}
/** Rates of the amount traded; least is the smallest commission, in yuan. Kept with an account when it is opened. */
export const defaultCosts={commission:0.0003,least:5,stamp:0.0005,transfer:0.00001,slippage:0.0005}
export const maxNames=50
const lot=100

const record=value=>value!==null&&typeof value==='object'&&!Array.isArray(value)
const number=value=>typeof value==='number'&&Number.isFinite(value)
/** Half a cent and more is a cent, whatever the arithmetic of halves did to it. */
export const cents=value=>Math.round(Number((value*100).toPrecision(12)))
const part=(amount,rate)=>Math.round(Number((amount*rate).toPrecision(12)))

/** The settings of an account, what is left out being the default; nothing when they are not settings. stop and trail are a percentage, 0 being off. */
export function readSettings(value={}){
  if(!record(value)||!Object.keys(value).every(key=>Object.hasOwn(defaultSettings,key)))return undefined
  const s={...defaultSettings,...value}, whole=(v,least,most)=>Number.isSafeInteger(v)&&v>=least&&v<=most, percent=v=>v===0||number(v)&&v>0&&v<=50
  return number(s.capital)&&s.capital>=10_000&&s.capital<=1_000_000_000&&whole(s.names,1,maxNames)&&whole(s.hold,0,250)&&typeof s.leave==='boolean'&&percent(s.stop)&&percent(s.trail)
    ?{...s,capital:cents(s.capital)/100}:undefined
}

const weekdayAfter=day=>{do day=shiftDay(day,1);while([0,6].includes(new Date(day+'T00:00:00Z').getUTCDay()));return day}
/** Until when what a session's figures say may still be acted on: 09:15 of the session after it, taken for the next weekday while none is known. */
export const deadline=(session,next)=>Date.parse((next??weekdayAfter(session))+'T09:15:00+08:00')
/** Whether a list of a session was recorded while it could still have been known: later, it makes no orders. */
export const inTime=(recordedAt,session,next)=>Date.parse(recordedAt)<deadline(session,next)
/** Whether a session after this one may have closed by now. */
export const mayHaveClosed=(session,now)=>now>=Date.parse(weekdayAfter(session)+'T15:00:00+08:00')

// Beijing 30%, the growth and the STAR board 20%, and on the main board 5% for a name with ST, else 10%.
const band=(code,name)=>/\.BJ$/.test(code)?0.3:/^(?:30|68)/.test(code)?0.2:/ST/i.test(name??'')?0.05:0.1
/** The prices a stock cannot open beyond: the exchange's, else worked out from the close before. */
export function limitsOf(bar,code,name){
  const made=sign=>number(bar.preClose)?cents(bar.preClose*(1+sign*band(code,name)))/100:sign*Infinity
  return {up:number(bar.upLimit)?bar.upLimit:made(1),down:number(bar.downLimit)?bar.downLimit:made(-1)}
}
// The STAR board takes no order under 200 shares.
const least=code=>/^68/.test(code)?2*lot:lot

/** What a trade costs, each part by itself. */
export function costsOf(costs,amount,sale){
  return {commission:Math.max(part(amount,costs.commission),cents(costs.least)),stamp:sale?part(amount,costs.stamp):0,transfer:part(amount,costs.transfer),slippage:part(amount,costs.slippage)}
}
const sum=({commission,stamp,transfer,slippage})=>commission+stamp+transfer+slippage
export const valueOf=holdings=>holdings.reduce((all,holding)=>all+cents(holding.shares*holding.last),0)

/**
 * A session: what was ordered before it is done at its open, sales first so
 * that their cash can buy, and what is held is marked at its close.
 * -> {state, trades, orders:[{id,state,why?}], sold:[holding], mark}
 */
export function settle({costs},state,{session,bars,ewPct=null}){
  let cash=state.cash
  const trades=[], moved=[], sold=[], open=[]
  // An ex-date first: the shares grow as the price fell, and what is measured from the price shrinks with it.
  let holdings=state.holdings.map(holding=>{
    const bar=bars[holding.code]
    if(!bar||!number(bar.adj)||bar.adj===holding.adj)return holding
    // Bought on a day the factors left it out: they are counted from the first there is.
    if(!number(holding.adj))return {...holding,adj:bar.adj,adj0:bar.adj}
    const ratio=bar.adj/holding.adj
    return {...holding,shares:holding.lot*bar.adj/holding.adj0,cost:holding.cost/ratio,high:holding.high/ratio,last:holding.last/ratio,adj:bar.adj}
  })
  const trade=(order,price,shares,sale)=>{
    const amount=cents(price*shares), paid=costsOf(costs,amount,sale)
    cash+=sale?amount-sum(paid):-amount-sum(paid)
    trades.push({order:order.id,session,side:order.side,code:order.code,name:order.name,price,shares,amount,...paid,cash})
    moved.push({id:order.id,state:'done'})
    return amount+sum(paid)
  }
  for(const order of state.orders.filter(order=>order.side==='sell')){
    const held=holdings.find(holding=>holding.code===order.code), bar=bars[order.code]
    if(!held)moved.push({id:order.id,state:'cancelled',why:'not_held'})
    // Not traded, or shut at the lower limit: it waits for the next session.
    else if(!bar)open.push(order)
    else if(bar.open<=limitsOf(bar,order.code,order.name).down){moved.push({id:order.id,state:'blocked',why:'limit'});open.push(order)}
    else{
      trade(order,bar.open,held.shares,true)
      holdings=holdings.filter(holding=>holding!==held)
      sold.push({...held,sold:session})
    }
  }
  for(const order of state.orders.filter(order=>order.side==='buy')){
    const bar=bars[order.code], cancel=why=>moved.push({id:order.id,state:'cancelled',why})
    if(!bar){cancel('no_trade');continue}
    if(holdings.some(holding=>holding.code===order.code)){cancel('held');continue}
    if(bar.open>=limitsOf(bar,order.code,order.name).up){cancel('limit');continue}
    const wanted=Math.floor(order.budget/100/bar.open/lot)*lot
    let shares=wanted
    while(shares>=least(order.code)&&cents(bar.open*shares)+sum(costsOf(costs,cents(bar.open*shares),false))>cash)shares-=lot
    if(shares<least(order.code)){cancel(wanted<least(order.code)?'lot':'cash');continue}
    const paid=trade(order,bar.open,shares,false)
    holdings.push({code:order.code,name:order.name,lot:shares,shares,cost:paid/100/shares,bought:session,held:0,high:0,last:bar.open,adj:number(bar.adj)?bar.adj:null,adj0:number(bar.adj)?bar.adj:null,traded:true})
  }
  // One that did not trade keeps its last close, and is counted as held all the same.
  holdings=holdings.map(holding=>{
    const bar=bars[holding.code]
    return {...holding,held:holding.held+1,traded:!!bar,...(bar?{last:bar.close,high:Math.max(holding.high,bar.close)}:{})}
  })
  const value=valueOf(holdings)
  return {state:{cash,holdings,orders:open},trades,orders:moved,sold,
    mark:{session,cash,value,equity:cash+value,ewPct:number(ewPct)?ewPct:null,stale:holdings.filter(holding=>!holding.traded).length}}
}

/**
 * The orders a session's close makes, to be done at the next open. list: what
 * the strategy found for the session, {recordedAt,stocks:[[code,name]]} in its
 * order; one recorded when the next session (next, when it is known) was
 * about to open or later buys nothing, for it could not have been acted on.
 * meets: the held stocks that still meet the strategy, a Set, and nothing
 * when that could not be asked in time. What rests on prices alone is decided
 * either way.
 */
export function decide({settings},state,{session,list,next,meets}){
  const selling=new Set(state.orders.filter(order=>order.side==='sell').map(order=>order.code)), orders=[]
  for(const {code,name,traded,last,cost,high,held} of state.holdings){
    // Being sold already, or not traded: there is no close to judge it by.
    if(selling.has(code)||!traded)continue
    const reason=settings.stop&&last<=cost*(1-settings.stop/100)?'stop':settings.trail&&last<=high*(1-settings.trail/100)?'trail'
      :settings.hold&&held>=settings.hold?'hold':settings.leave&&meets&&!meets.has(code)?'leave':undefined
    if(!reason)continue
    orders.push({side:'sell',code,name,decided:session,reason})
    selling.add(code)
  }
  const taken=new Set([...state.holdings,...state.orders].map(one=>one.code))
  let free=settings.names-state.holdings.length-state.orders.filter(order=>order.side==='buy').length+selling.size
  const budget=Math.floor((state.cash+valueOf(state.holdings))/settings.names)
  for(const [code,name] of list&&inTime(list.recordedAt,session,next)?list.stocks:[]){
    if(free<=0)break
    if(taken.has(code))continue
    orders.push({side:'buy',code,name,decided:session,reason:'list',budget})
    taken.add(code)
    free--
  }
  return orders
}

/**
 * What must hold of an account after every run, or why it does not.
 * positions: every holding there was, one sold with its day; trades: all of them, each with the day its order was decided.
 */
export function check({settings},{positions,trades,mark}){
  const near=(a,b)=>Math.abs(a-b)<=1e-6*Math.max(1,Math.abs(b))
  let cash=cents(settings.capital)
  for(const trade of trades){
    cash+=(trade.side==='sell'?trade.amount:-trade.amount)-sum(trade)
    if(!validDay(trade.decided)||trade.session<=trade.decided)return 'TRADE_BEFORE_ORDER'
    if(trade.cash!==cash)return 'CASH_NOT_REBUILT'
  }
  if(cash<0)return 'CASH_NEGATIVE'
  for(const held of positions){
    const of=side=>trades.filter(trade=>trade.side===side&&trade.code===held.code&&trade.session===(side==='buy'?held.bought:held.sold))
    const [bought]=of('buy'), ended=of('sell')
    if(!bought||bought.shares!==held.lot||!near(held.shares,number(held.adj0)?held.lot*held.adj/held.adj0:held.lot))return 'SHARES_NOT_REBUILT'
    if(held.sold?ended.length!==1||!near(ended[0].shares,held.shares):ended.length)return 'SHARES_NOT_REBUILT'
  }
  if(trades.length!==positions.length+positions.filter(held=>held.sold).length)return 'SHARES_NOT_REBUILT'
  if(mark){
    const value=valueOf(positions.filter(held=>!held.sold))
    if(mark.cash!==cash||Math.abs(mark.value-value)>1||mark.equity!==mark.cash+mark.value)return 'EQUITY_NOT_REBUILT'
  }
  return undefined
}

const dashed=value=>typeof value==='string'&&/^\d{8}$/.test(value)?value.slice(0,4)+'-'+value.slice(4,6)+'-'+value.slice(6):undefined
/**
 * The service's answer for the book, or nothing when it is not one:
 * {sessions:[{date,ewPct}], bars:{code:[{date,…bar}]}, completeTo?}. A session a stock has no bar for, it did not trade.
 */
export function readBars(data){
  if(!Array.isArray(data?.sessions)||!record(data.bars))return undefined
  const price=value=>number(value)&&value>0, known=value=>number(value)?value:null
  return {sessions:data.sessions.flatMap(row=>dashed(row?.date)?[{date:dashed(row.date),ewPct:known(row.ew_pct)}]:[]).sort((a,b)=>a.date<b.date?-1:1),
    bars:Object.fromEntries(Object.entries(data.bars).filter(([,rows])=>Array.isArray(rows)).map(([code,rows])=>[code,rows.flatMap(row=>dashed(row?.date)&&price(row.open)&&price(row.close)
      ?[{date:dashed(row.date),open:row.open,close:row.close,preClose:known(row.pre_close),upLimit:known(row.up_limit),downLimit:known(row.down_limit),adj:price(row.adj)?row.adj:null}]:[])])),
    ...(dashed(data.complete_to)?{completeTo:dashed(data.complete_to)}:{})}
}
