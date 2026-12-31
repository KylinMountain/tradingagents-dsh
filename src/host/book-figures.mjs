// What a book's record adds up to, for the page and for the conversation alike: its line beside the equal-weight
// market from the day it began, and the figures of its trades. Numbers in, numbers out, in yuan as the Host's view
// gives them; nothing here calls a figure good or bad.

/** With fewer closed trades than this the figures are told with their count, and are no result. */
export const fewTrades=20
const number=value=>typeof value==='number'&&Number.isFinite(value)
const costs=trade=>trade.commission+trade.stamp+trade.transfer+trade.slippage

/**
 * The account and the equal-weight market, each as the change in percent since the account's first mark.
 * That mark is the close it began from, with its cash alone: the market's change of that day came before it.
 * marks: [{session,equity,ewPct}], the oldest first. A session without the market's figure leaves its line where it was.
 */
export function bookLine(marks,capital){
  let ew=1
  return marks.map(({session,equity,ewPct},i)=>{
    if(i&&number(ewPct))ew*=1+ewPct/100
    return {session,pct:(equity/capital-1)*100,ew:(ew-1)*100}
  })
}

/**
 * The trades that are over, each purchase with its sale: what was paid and what came back, every cost counted,
 * and the sessions it was held, the day it was bought being the first and the day it was sold not one.
 * trades: all of the account's, in the order they were done; sessions: the account's marked sessions.
 */
export function closedTrades(trades,sessions){
  const held=new Map(), closed=[]
  for(const trade of trades){
    if(trade.side==='buy'){held.set(trade.code,trade);continue}
    const bought=held.get(trade.code)
    if(!bought)continue
    held.delete(trade.code)
    const paid=bought.amount+costs(bought), back=trade.amount-costs(trade)
    closed.push({code:trade.code,name:trade.name,bought:bought.session,sold:trade.session,reason:trade.reason,paid,back,pct:(back/paid-1)*100,
      sessions:sessions.filter(session=>session>=bought.session&&session<trade.session).length})
  }
  return closed
}

/**
 * The figures of an account {settings:{capital},marks,trades}: all in percent but the counts.
 * excess is the account's change less the market's, in points; drawdown the furthest its equity stood under its own high.
 * gained and held are there only when a trade is over.
 */
export function bookFigures({settings,marks=[],trades=[]}){
  const line=bookLine(marks,settings.capital), last=line.at(-1), closed=closedTrades(trades,marks.map(mark=>mark.session))
  let high=settings.capital, drawdown=0
  for(const {equity} of marks){
    high=Math.max(high,equity)
    drawdown=Math.max(drawdown,(1-equity/high)*100)
  }
  const pct=last?.pct??0, ew=last?.ew??0
  return {sessions:marks.length,pct,ew,excess:pct-ew,drawdown,trades:trades.length,closed:closed.length,
    ...(closed.length?{gained:closed.filter(trade=>trade.back>trade.paid).length/closed.length*100,held:closed.reduce((all,trade)=>all+trade.sessions,0)/closed.length}:{}),
    few:closed.length<fewTrades}
}
