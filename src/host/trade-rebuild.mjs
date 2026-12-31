import { validBaoSymbol } from './market-days.mjs'

// The trades a person really made, as they entered them, and what follows from the rows alone: what is wrong with a
// row, which rows say the same thing twice, where a trade must be missing, and the purchases paired with the sales first
// in, first out. Nothing here reads a price of the market: the figures are of the entered prices and fees only.
export const tradeSides=['buy','sell']
export const tradeSources=['typed','said']
export const noteMost=300

const day=text=>Date.UTC(Number(text.slice(0,4)),Number(text.slice(4,6))-1,Number(text.slice(6,8)))
/** A day of the calendar as YYYYMMDD. */
export const validTradeDate=value=>typeof value==='string'&&/^\d{8}$/.test(value)&&new Date(day(value)).toISOString().slice(0,10).replaceAll('-','')===value
export const daysHeld=(bought,sold)=>Math.round((day(sold)-day(bought))/86_400_000)
const cents=value=>Math.round(value*100)/100
// A purchase is of whole lots of 100; on the STAR market of 200 or more, by the share.
const wholeLots=(code,shares)=>code.startsWith('688')?shares>=200:shares%100===0

/**
 * What is wrong with one row by itself, as codes: DATE, WEEKEND, FUTURE, SIDE, STOCK, PRICE, SHARES, LOT, FEES, NOTE.
 * @param today  the day in Beijing, YYYYMMDD
 */
export function rowProblems(row,today){
  const wrong=[]
  if(!validTradeDate(row?.date))wrong.push('DATE')
  else if(row.date>today)wrong.push('FUTURE')
  // No calendar of the exchange is kept here: a weekend is all that can be told from the date.
  else if([0,6].includes(new Date(day(row.date)).getUTCDay()))wrong.push('WEEKEND')
  if(!tradeSides.includes(row?.side))wrong.push('SIDE')
  if(!validBaoSymbol(row?.code))wrong.push('STOCK')
  if(!(typeof row?.price==='number'&&Number.isFinite(row.price)&&row.price>0&&row.price<1_000_000))wrong.push('PRICE')
  const whole=Number.isSafeInteger(row?.shares)&&row.shares>0&&row.shares<=1_000_000_000
  if(!whole)wrong.push('SHARES')
  else if(row.side==='buy'&&validBaoSymbol(row.code)&&!wholeLots(row.code,row.shares))wrong.push('LOT')
  if(!(row?.fees===undefined||typeof row.fees==='number'&&Number.isFinite(row.fees)&&row.fees>=0&&row.fees<1_000_000_000))wrong.push('FEES')
  if(!(row?.note===undefined||typeof row.note==='string'&&row.note.length<=noteMost))wrong.push('NOTE')
  return wrong
}

const sameKey=row=>[row.date,row.code,row.side,row.price,row.shares].join('|')
/** The rows that say what this one says: the same day, stock, side, price and shares. */
export const sameRows=(rows,row)=>rows.filter(one=>one.id!==row.id&&sameKey(one)===sameKey(row))

/**
 * The record rebuilt from its rows, each {id,date,code,name,side,price,shares,fees?}.
 * A sale is paired with the oldest purchases still held. On one day the sales come first: what is bought on a day cannot
 * be sold on it. A sale of more than is held is paired as far as it goes, and the rest is told as short: {id,code,name,
 * shares,after?,before}, a purchase being missing after the day `after` (the stock's row before it, if any) and before `before`.
 * @returns {held,closed,short,figures}
 */
export function rebuild(rows){
  const sorted=[...rows].sort((a,b)=>a.date<b.date?-1:a.date>b.date?1:a.side!==b.side?(a.side==='sell'?-1:1):a.id-b.id)
  const lots=new Map(), seen=new Map(), names=new Map(), closed=[], short=[]
  for(const row of sorted){
    const queue=lots.get(row.code)??[], days=seen.get(row.code)??[], each=(row.fees??0)/row.shares
    lots.set(row.code,queue);seen.set(row.code,days);names.set(row.code,row.name)
    if(row.side==='buy')queue.push({id:row.id,date:row.date,price:row.price,fee:each,left:row.shares})
    else{
      let left=row.shares
      while(left>0&&queue.length){
        const lot=queue[0], shares=Math.min(left,lot.left), cost=shares*(lot.price+lot.fee), got=shares*(row.price-each)
        closed.push({buy:lot.id,sell:row.id,code:row.code,name:row.name,bought:lot.date,buyPrice:lot.price,sold:row.date,sellPrice:row.price,shares,days:daysHeld(lot.date,row.date),
          fees:cents(shares*(lot.fee+each)),gain:cents(got-cost),pct:(got/cost-1)*100})
        lot.left-=shares;left-=shares
        if(!lot.left)queue.shift()
      }
      if(left>0){
        const after=days.findLast(date=>date<row.date)
        short.push({id:row.id,code:row.code,name:row.name,shares:left,...(after?{after}:{}),before:row.date})
      }
    }
    if(days.at(-1)!==row.date)days.push(row.date)
  }
  const held=[...lots].filter(([,queue])=>queue.length).map(([code,queue])=>{
    const shares=queue.reduce((sum,lot)=>sum+lot.left,0), cost=queue.reduce((sum,lot)=>sum+lot.left*(lot.price+lot.fee),0)
    return {code,name:names.get(code),shares,cost:cents(cost),each:cost/shares,since:queue[0].date}
  }).sort((a,b)=>a.since<b.since?-1:a.since>b.since?1:a.code.localeCompare(b.code))
  const gained=closed.filter(one=>one.gain>0).length
  return {held,closed,short,figures:{rows:rows.length,held:held.length,cost:cents(held.reduce((sum,one)=>sum+one.cost,0)),closed:closed.length,gained,gain:cents(closed.reduce((sum,one)=>sum+one.gain,0))}}
}

/**
 * Everything that is wrong in a record, by the id of the row it concerns: each row by itself, the rows entered twice
 * ({kind:'DUPLICATE',same:[ids]}) and the sales of more than was held ({kind:'SHORT',shares,after?,before}).
 * Rows wrong in themselves are left out of the rebuilding.
 */
export function recordProblems(rows,today){
  const problems=new Map(), add=(id,problem)=>problems.set(id,[...(problems.get(id)??[]),problem])
  const sound=rows.filter(row=>{
    const wrong=rowProblems(row,today)
    for(const kind of wrong)add(row.id,{kind})
    return !wrong.some(kind=>kind!=='FUTURE'&&kind!=='WEEKEND'&&kind!=='LOT'&&kind!=='NOTE')
  })
  for(const row of rows){
    const same=sameRows(rows,row)
    if(same.length)add(row.id,{kind:'DUPLICATE',same:same.map(one=>one.id)})
  }
  const built=rebuild(sound)
  for(const {id,shares,after,before} of built.short)add(id,{kind:'SHORT',shares,...(after?{after}:{}),before})
  return {problems,...built}
}
