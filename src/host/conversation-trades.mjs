// The conversation's two tools for the trades a person really made: one reads the record as trades.mjs keeps it, one
// adds a trade the person states. Nothing is kept on the first call: the Host words what was understood, the model
// shows it, and the row is written when the same call comes again for a later message of the person's, their yes.
// The record says what was done. Neither tool judges a trade or says anything of what a stock will do.
const day=date=>date.slice(0,4)+'-'+date.slice(4,6)+'-'+date.slice(6)
const money=value=>value.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2})
const twoPlaces=value=>Number(value.toFixed(2))
const sideWord={buy:'买入',sell:'卖出'}
/** A trade in the person's language, as it is shown to them before it is kept. */
export const tradeLine=row=>day(row.date)+' '+sideWord[row.side]+' '+row.name+'（'+row.code+'）'+row.shares+' 股，每股 '+row.price+' 元，金额 '+money(row.price*row.shares)+' 元'+
  (row.fees?'，费用 '+money(row.fees)+' 元':'')+(row.note?'；备注：'+row.note:'')
const wrong={DATE:'date is no day of the calendar: give it as YYYYMMDD',FUTURE:'the date is after today',WEEKEND:'the date is a Saturday or a Sunday, when nothing trades',SIDE:'side is buy or sell',
  STOCK:'the stock is not a Shanghai or Shenzhen A share',PRICE:'the price is a number above 0, in yuan a share',SHARES:'shares is a whole number above 0',
  LOT:'a purchase is of whole lots: a multiple of 100 shares, or 200 and more on the STAR market',FEES:'fees is a number of yuan, 0 or more',NOTE:'the note is at most 300 characters'}
const shortLine=one=>(one.name??'a stock')+': '+one.shares+' more shares sold on '+day(one.before)+' than the rows before it hold, so a purchase is missing '+(one.after?'between '+day(one.after)+' and '+day(one.before):'before '+day(one.before))
const flagged=(problem,row)=>problem.kind==='DUPLICATE'?'entered '+(problem.same.length+1)+' times: the same day, stock, side, price and shares'
  :problem.kind==='SHORT'?shortLine({...problem,name:row.name}):wrong[problem.kind]??problem.kind
const readNote='The user\'s own record of trades they made, kept on this computer; a row is as they entered it. gainPct and gain are of the entered prices and fees alone, a purchase paired with the oldest shares still held; daysHeld are days of the calendar. Nothing here is a price of the market: what a holding is worth now is not known from it. Report what the user did and the figures. Say nothing of whether a trade was right or wrong, of what to do with a holding, or of what any stock will do. A row with flagged has something wrong with it: say what, as it is given.'
const key=row=>JSON.stringify([row.date,row.code,row.side,row.price,row.shares,row.fees??null,row.note??null])

/**
 * @param trades  the Host's record: view(), weigh(trade) and change(input,signal,source)
 * @returns the two tools, each as conversation-reads.mjs makes its own
 */
export function tradeTools(trades){
  // What a message showed the user of a trade, for a later one to keep: the yes is the user's own message.
  const shown=new Map()
  return [
    {name:'ta_read_trades',phase:'trades',properties:{},
      description:'Read the user\'s own record of the trades they really made (持仓分析, 我的交易, 实盘): what is held with its cost, the closed trades with their gain from the entered prices and fees, and the rows as entered, each with what is wrong with it. Kept on this computer; reads no market data. Does not enqueue work.',
      async read(){
        const view=await Promise.resolve().then(()=>trades.view()).catch(()=>undefined)
        if(!view?.ok)return {available:false,note:'The record of trades could not be read just now. Say so.'}
        const {rows,held,closed,figures}=view.trades
        if(!rows.length)return {available:true,count:0,note:'No trade has been entered. One is entered on the 持仓分析 page, or said here as it was made: the day, the stock, bought or sold, the price and the shares.'}
        return {available:true,count:rows.length,figures:{held:figures.held,costOfHeld:figures.cost,closedTrades:figures.closed,closedThatGained:figures.gained,gainOfClosed:figures.gain},
          held:held.map(h=>({code:h.code,name:h.name,shares:h.shares,costPerShare:twoPlaces(h.each),cost:h.cost,since:day(h.since)})),
          closed:closed.slice(-60).map(c=>({code:c.code,name:c.name,bought:day(c.bought),buyPrice:c.buyPrice,sold:day(c.sold),sellPrice:c.sellPrice,shares:c.shares,daysHeld:c.days,gain:c.gain,gainPct:twoPlaces(c.pct)})),
          ...(closed.length>60?{closedShown:60}:{}),
          rows:rows.slice(-100).map(r=>({date:day(r.date),side:r.side,code:r.code,name:r.name,price:r.price,shares:r.shares,...(r.fees?{fees:r.fees}:{}),...(r.note?{note:r.note}:{}),
            ...(r.problems?{flagged:r.problems.map(problem=>flagged(problem,r))}:{})})),
          ...(rows.length>100?{rowsShown:100}:{}),note:readNote}
      }},
    {name:'ta_add_trade',phase:'trades',required:['date','stock','side','price','shares'],
      properties:{date:{type:'string',description:'The day of the trade as YYYYMMDD. With no year said, the latest such day that is not after today.'},
        stock:{type:'string',description:'The stock as the user named it: its name or its code.'},side:{type:'string',enum:['buy','sell']},
        price:{type:'number',description:'Yuan a share, as the user said.'},shares:{type:'integer',description:'Shares; 一手 is 100.'},
        fees:{type:'number',description:'Only when the user said what the trade cost in fees, in yuan.'},note:{type:'string',description:'Only when the user said why they bought or sold: their own words, at most 300 characters.'}},
      description:'Add a trade the user says they really made to their own record on this computer. The first call keeps nothing: it answers what was understood, for the user to confirm; the same call again after their yes keeps it. Reads no market data. Does not enqueue work.',
      async read(given,{turn,check,signal}={}){
        const refused=note=>({state:'refused',saved:false,note})
        const weighed=await Promise.resolve().then(()=>trades.weigh(given)).catch(()=>undefined)
        if(weighed?.code==='TRADE_AMBIGUOUS')return {...refused('More than one stock fits. Ask which is meant, naming these, and call again with its code.'),candidates:weighed.matches.map(m=>m.name+'（'+m.symbol+'）')}
        if(weighed?.code==='TRADE_UNKNOWN_STOCK')return refused('No Shanghai or Shenzhen A share of that name or code is known here. Ask the user for the code; guess none.')
        if(weighed?.code==='TRADE_INVALID')return {...refused('Not kept. Put right what you got wrong; ask the user for what they did not say, and put no number of your own in its place.'),wrong:weighed.problems.map(kind=>wrong[kind]??kind)}
        if(!weighed?.ok)return refused('The record of trades could not be written just now. Say so.')
        const {row}=weighed, understood=tradeLine(row), offer=shown.get(key(row))
        const flags=[...(weighed.same?['the record already has a row of the same day, stock, side, price and shares: ask whether this is a second trade']:[]),...(weighed.short??[]).map(shortLine)]
        if(!offer||offer.turn===turn){
          if(!offer&&shown.size>=32)shown.delete(shown.keys().next().value)
          shown.set(key(row),{turn,same:!!weighed.same})
          return {state:'asked',saved:false,understood,...(flags.length?{flagged:flags}:{}),
            note:'Nothing is kept yet. Show understood to the user as it is'+(flags.length?', say what is flagged':'')+', and ask them to confirm. After their yes, make this same call again. If they correct it, call with what they then say.'}
        }
        // Nothing is written for a message that ended meanwhile.
        check?.()
        const kept=await Promise.resolve().then(()=>trades.change({action:'trade_add',trade:given,...(offer.same?{again:true}:{})},signal,'said')).catch(()=>undefined)
        if(kept?.code==='TRADE_DUPLICATE'){
          shown.set(key(row),{turn,same:true})
          return {state:'asked',saved:false,understood,flagged:['the record already has a row of the same day, stock, side, price and shares'],note:'Nothing is kept yet: say that such a row is there already, and ask whether this is a second trade. After their yes, make this same call again.'}
        }
        if(!kept?.ok)return refused(kept?.code==='TRADE_FULL'?'The record holds as many rows as it can. Say so.':'The record of trades could not be written just now. Say so.')
        shown.delete(key(row))
        return {state:'saved',saved:true,understood,...(flags.length?{flagged:flags}:{}),note:'Kept on this computer. Say so in a sentence, with anything flagged; it can be changed or removed on the 持仓分析 page. Say nothing of whether the trade was a good one.'}
      }},
  ]
}

/** The prompt's rule for the two. */
export const tradesPrompt='ta_read_trades and ta_add_trade: the trades the user really made (我的交易, 实盘, 持仓分析, 我买了, 我卖了), their own record on this computer. ta_read_trades reads it: report what they did and the figures, each as what it is, and say nothing of whether a trade was right, of what to do with a holding, or of what a stock will do. '+
  'When the user states a trade they made (12月3日买入宁德时代200股，380元), call ta_add_trade with what they said and nothing else: no price, share count, fee or reason of yours, and when the day, the side, the price or the shares is missing, ask for that one. Its first call keeps nothing: show understood as it is, say what is flagged, and ask them to confirm; after their yes make the same call again. A trade they only think of making is none: record nothing, and do not say whether to make it.'
