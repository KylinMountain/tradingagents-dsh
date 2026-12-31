import { check, deadline, decide, defaultCosts, defaultSettings, inTime, mayHaveClosed, readSettings, settle } from './book-rules.mjs'
import { bookStore } from './book-store.mjs'
import { dayOf, shiftDay } from './market-days.mjs'
import { wireRule } from './screen-rule.mjs'

// A paper account for a saved strategy, kept on this computer. Each evening the list the strategy found is recorded, and
// the rules (book-rules.mjs) trade by it at the next open. The service is asked for prices alone: it is told the codes,
// never an account, an order or a holding. Sessions the computer slept through are caught up with from their prices;
// what the strategy found on them is not, for nobody recorded it when it could still have been acted on.
export const bookActions=['book_open','book_close']
// Asked about when nothing is held, so that the sessions and their marks are still told.
const anyCode='000001.SZ'
// The service takes a span of 40 sessions; as many days of the calendar are fewer.
const span=40
const yuan=value=>value/100
const exact=(value,...keys)=>Object.keys(value).sort().join()===['action',...keys].sort().join()

/**
 * @param directory                    private data directory; the books are book.sqlite in it
 * @param screens                      the strategies: view()
 * @param bars(codes,from,to,signal)   -> {sessions,bars,completeTo?} (book-rules readBars); throws with a code
 * @param screen(rule,signal)          -> the service's result for a rule as it is sent; throws with a code
 * @param watched()                    -> the symbols on the watchlist
 * @param entitled()                   -> whether this installation keeps books
 */
export function createBook({directory,screens,bars,screen,watched,entitled=async()=>false,clock=Date.now}={}){
  const store=bookStore(directory)
  let looking
  // The session each account waits for the figures of, and since when it was first found not whole.
  const waiting=new Map()
  const now=()=>new Date(clock()).toISOString()

  /** Which of the stocks named still meet the rule: {date,codes}, date being the session answered for, nothing when no session needs asking. */
  async function meeting(rule,codes,signal){
    const sent=wireRule(rule,rule.scope.watchlist?await watched?.()??[]:[])
    const within=sent.scope.codes?codes.filter(code=>sent.scope.codes.includes(code)):codes
    // None of them is among the stocks the rule looks at: no session makes that otherwise, and an empty list would be read as every stock.
    if(!within.length)return {codes:new Set()}
    const result=await screen({...sent,scope:{...sent.scope,codes:within}},signal)
    if(result.total>result.rows.length)throw Error('BOOK_LIST_CUT')
    return {date:result.date,codes:new Set(result.rows.map(([code])=>code))}
  }
  /** After a run: what must hold, or the account stops where it is. */
  function verify(account){
    const why=check(account,{positions:store.positions(account.id),trades:store.trades(account.id),mark:store.state(account.id).last})
    if(why)store.freeze(account.id,why)
    return !why
  }
  /** The orders of the newest mark. False while they wait: for the list, or for an answer that can still come in time. */
  async function order(account,item,state,signal){
    const {session}=state.last, list=store.list(account.id,session), before=clock()<deadline(session)
    if(!list&&before)return false
    let meets
    const judged=state.holdings.filter(holding=>holding.traded).map(holding=>holding.code)
    // What the screening says of a session counts for as long as its list does.
    if(account.settings.leave&&before&&judged.length){
      const got=await meeting(item.rule,judged,signal)
      if(got.date===undefined||got.date===session)meets=got.codes
      else if(got.date<session)return false
    }
    store.decide(account.id,session,decide(account,state,{session,list,meets}))
    return true
  }
  /** One account as far as the prices go: each session settled, then decided on, in turn. */
  async function advance(account,item,signal){
    // What was last asked is read again while it covers the stocks: a long sleep is caught up with in few calls.
    let kept
    for(let turn=0;turn<200&&!signal.aborted;turn++){
      const state=store.state(account.id,account.settings.capital), {last}=state
      if(last&&!last.decided){
        if(!await order(account,item,state,signal))return
        if(!verify(account))return
        continue
      }
      if(last&&!mayHaveClosed(last.session,clock()))return
      const codes=[...new Set([...state.holdings,...state.orders].map(one=>one.code))], opened=dayOf(Date.parse(account.opened)), today=dayOf(clock())
      // Only a session whose figures are whole is settled. It begins at the newest there was when it was opened, with its cash alone.
      const pick=got=>{
        const known=got.sessions.filter(row=>got.completeTo&&row.date<=got.completeTo)
        return last?known.find(row=>row.date>last.session):known.filter(row=>row.date<=opened).at(-1)
      }
      let got=kept&&codes.every(code=>kept.codes.includes(code))?kept.got:undefined, next=got&&pick(got)
      if(!next){
        // Asked from the oldest session still needed: the service says how far the figures are whole from there on.
        const from=last?.session??shiftDay(opened,-14), asked=codes.length?codes:[anyCode]
        got=await bars(asked,from,[shiftDay(from,span),today].sort()[0],signal)
        kept={codes:asked,got}
        next=pick(got)
      }
      // No session since, or its figures are not whole yet: looked for again later, and said meanwhile.
      if(!next){
        const due=last?got.sessions.find(row=>row.date>last.session)?.date:got.sessions.filter(row=>row.date<=opened).at(-1)?.date
        if(!due)waiting.delete(account.id)
        else if(waiting.get(account.id)?.session!==due)waiting.set(account.id,{session:due,since:now()})
        return
      }
      waiting.delete(account.id)
      const day=Object.fromEntries(codes.map(code=>[code,got.bars[code]?.find(bar=>bar.date===next.date)]))
      store.settle(account.id,last?.session,settle(account,state,{session:next.date,bars:day,ewPct:next.ewPct}))
      if(!verify(account))return
    }
  }
  // The newest list is all the screening keeps; here every one is kept, with when it came.
  const record=(id,{rule,result})=>result&&store.recordList(id,{session:result.date,recordedAt:now(),late:!inTime(now(),result.date),rule,stocks:result.rows.map(([code,name])=>[code,name])})
  async function look(signal){
    if(!store.configured||!await entitled())return
    const open=store.accounts().filter(account=>!account.closed&&!account.frozen)
    if(!open.length)return
    // The strategies cannot be read: nothing is taken for gone, and nothing is decided without them.
    const seen=await Promise.resolve(screens.view()).catch(()=>undefined)
    if(!seen?.ok)return
    for(const account of open){
      const item=seen.screens.items.find(one=>one.id===account.strategy)
      // The strategy is gone: its book is closed, and kept.
      if(!item){store.closeAccount(account.id,now(),'strategy_removed');continue}
      record(account.id,item)
      try{await advance(account,item,signal)}
      catch(error){
        // Too many calls in a minute, or the book is off: nothing more is asked this time.
        if(error?.code==='CLOUD_RATE_LIMITED'||error?.code==='BOOK_NOT_GRANTED')return
        /* else the next look goes on from where this one stopped */
      }
    }
  }

  const summary=account=>{
    const {cash,last,holdings,orders}=store.state(account.id,account.settings.capital)
    const {id,strategy,name,rule,settings,costs,opened,closed,closedWhy,frozen}=account
    return {id,strategy,name,rule,settings,costs,opened,...(closed?{closed,closedWhy}:{}),...(frozen?{frozen}:{}),...(waiting.has(id)&&!closed&&!frozen?{waiting:waiting.get(id)}:{}),
      cash:yuan(cash),value:yuan(last?.value??0),equity:yuan(last?.equity??cash),...(last?{session:last.session}:{}),
      marks:store.marks(id).map(({session,cash,value,equity,ewPct,stale})=>({session,cash:yuan(cash),value:yuan(value),equity:yuan(equity),ewPct,stale})),
      holdings:holdings.map(({code,name,shares,cost,bought,held,high,last,traded})=>({code,name,shares,cost,bought,held,high,last,traded})),
      orders:orders.map(orderView)}
  }
  const orderView=({id,side,code,name,decided,reason,budget,state,why})=>({id,side,code,name,decided,reason,state,...(why?{why}:{}),...(budget==null?{}:{budget:yuan(budget)})})
  /** One account with all of its record: every order and trade, and the lists of its last sessions with what became of each stock. */
  function detail(account){
    const orders=store.orders(account.id), lists=store.lists(account.id)
    return {...summary(account),orders:orders.map(orderView),
      trades:store.trades(account.id).map(({order,session,side,code,name,price,shares,amount,commission,stamp,transfer,slippage,cash,reason,decided})=>
        ({order,session,side,code,name,price,shares,amount:yuan(amount),commission:yuan(commission),stamp:yuan(stamp),transfer:yuan(transfer),slippage:yuan(slippage),cash:yuan(cash),reason,decided})),
      lists:lists.map(({session,recordedAt,late,rule,stocks},i)=>{
        const before=lists[i+1]
        return {session,recordedAt,late,...(before&&JSON.stringify(before.rule)!==JSON.stringify(rule)?{ruleChanged:rule}:{}),
          stocks:stocks.map(([code,name])=>{
            const made=orders.find(one=>one.side==='buy'&&one.decided===session&&one.code===code)
            return {code,name,...(made?{state:made.state,...(made.why?{why:made.why}:{})}:{})}
          })}
      })}
  }
  const view=()=>({ok:true,book:{defaults:{settings:defaultSettings,costs:defaultCosts},accounts:store.accounts().map(summary)}})

  const book={
    /** Every account, each with its marks, what it holds and the orders that wait. */
    async view(){return store.configured?view():{ok:false,code:'DATA_NOT_CONFIGURED'}},
    async read(id){
      if(!store.configured)return {ok:false,code:'DATA_NOT_CONFIGURED'}
      const account=store.account(id)
      return account?{ok:true,account:detail(account)}:{ok:false,code:'BOOK_NOT_FOUND'}
    },
    /** Looks what there is to record, settle and decide. Never rejects, and never runs beside itself: asked for while it looks, it is that look. */
    tick(signal=new AbortController().signal){
      return looking??=look(signal).catch(()=>{/* the next look tries again */}).finally(()=>{looking=undefined})
    },
    /** {action:'book_open',strategy,settings?} opens the book of a strategy that runs daily; {action:'book_close',id} closes one, which is kept. */
    async change(input){
      if(!store.configured)return {ok:false,code:'DATA_NOT_CONFIGURED'}
      const invalid={ok:false,code:'INVALID_INPUT'}
      if(input?.action==='book_close'){
        if(!exact(input,'id')||typeof input.id!=='string')return invalid
        return store.closeAccount(input.id,now(),'owner')?view():{ok:false,code:'BOOK_NOT_FOUND'}
      }
      if(input?.action!=='book_open'||typeof input.strategy!=='string'||!(exact(input,'strategy')||exact(input,'strategy','settings')))return invalid
      const settings=readSettings(input.settings)
      if(!settings)return invalid
      const seen=await screens.view()
      if(!seen?.ok)return {ok:false,code:seen?.code??'DATA_UNAVAILABLE'}
      const item=seen.screens.items.find(one=>one.id===input.strategy)
      if(!item)return {ok:false,code:'SCREEN_NOT_FOUND'}
      if(!item.auto)return {ok:false,code:'BOOK_NEEDS_DAILY'}
      const opened=store.openAccount({strategy:item.id,name:item.name,rule:item.rule,settings,costs:defaultCosts,opened:now()})
      if(!opened)return {ok:false,code:'BOOK_OPEN_ALREADY'}
      record(opened,item)
      void book.tick()
      return {...view(),opened}
    },
    /** Once soon after starting, for the sessions missed, then every ten minutes: the prices of a session come in some while after its list. */
    start({first=20_000,every=600_000}={}){
      const stop=new AbortController(), look=()=>void book.tick(stop.signal)
      const soon=setTimeout(look,first), timer=setInterval(look,every)
      soon.unref();timer.unref()
      return ()=>{stop.abort();clearTimeout(soon);clearInterval(timer);store.close()}
    },
    close:()=>store.close(),
  }
  return book
}
