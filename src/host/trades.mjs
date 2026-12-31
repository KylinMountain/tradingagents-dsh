import { dayOf, validBaoSymbol } from './market-days.mjs'
import { recordProblems, rowProblems, tradeSources } from './trade-rebuild.mjs'
import { tradeStore, tradesMost } from './trade-store.mjs'

// The record of the trades a person really made, kept on this computer, with what the rows alone say: what is held,
// the trades that are closed, and what is wrong with a row. No price of the market is asked for it. The rows leave
// this computer only when the person asks for the review, and then as trade-review.mjs sends them.
export const tradeActions=['trade_add','trade_edit','trade_delete','trade_review']
const only=(value,keys)=>value!==null&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).every(key=>keys.includes(key))
const text=value=>typeof value==='string'&&value.trim()?value.trim():undefined

/**
 * @param directory             private data directory; the record is trades.sqlite in it
 * @param resolve(query)        -> [{symbol,name,loose?}] the stocks a text names
 * @param review(rows,signal)   -> what trade-review.mjs answers
 */
export function createTrades({directory,resolve,review,clock=Date.now}={}){
  const store=tradeStore(directory)
  const today=()=>dayOf(clock()).replaceAll('-','')
  const now=()=>new Date(clock()).toISOString()

  /** The one stock a name or a code means: {code,name}, or the refusal, with the candidates when there are several. */
  async function stockOf(asked){
    const query=text(asked)
    if(!query||query.length>80)return {ok:false,code:'TRADE_UNKNOWN_STOCK'}
    const matches=(await Promise.resolve().then(()=>resolve?.(query)).catch(()=>undefined)??[]).filter(row=>validBaoSymbol(row?.symbol))
    if(validBaoSymbol(query))return {code:query,name:matches.find(row=>row.symbol===query)?.name??query}
    const sure=matches.filter(row=>!row.loose), known=sure.length?sure:matches
    if(!known.length)return {ok:false,code:'TRADE_UNKNOWN_STOCK'}
    if(known.length>1)return {ok:false,code:'TRADE_AMBIGUOUS',matches:known.slice(0,8).map(({symbol,name})=>({symbol,name:name??symbol}))}
    return {code:known[0].symbol,name:known[0].name??known[0].symbol}
  }
  /** A trade as it was given, made into a row: {row}, or the refusal. Nothing is written. */
  async function understand(given,source){
    if(!only(given,['date','stock','side','price','shares','fees','note']))return {ok:false,code:'INVALID_INPUT'}
    const stock=await stockOf(given.stock)
    if(stock.ok===false)return stock
    const note=text(given.note), fees=given.fees===null||given.fees===0?undefined:given.fees
    const row={date:given.date,code:stock.code,name:stock.name,side:given.side,price:given.price,shares:given.shares,...(fees===undefined?{}:{fees}),...(note?{note}:{}),source}
    const problems=rowProblems(row,today())
    return problems.length?{ok:false,code:'TRADE_INVALID',problems}:{row}
  }
  function view(extra={}){
    const rows=store.all(), {problems,held,closed,figures}=recordProblems(rows,today())
    return {ok:true,trades:{rows:rows.map(({addedAt:_,changedAt:__,...row})=>({...row,...(problems.has(row.id)?{problems:problems.get(row.id)}:{})})),held,closed,figures,max:tradesMost},...extra}
  }

  return {
    /** Every row with what is wrong with it, what is held and the closed trades. */
    async view(){return store.configured?view():{ok:false,code:'DATA_NOT_CONFIGURED'}},
    /**
     * What a trade would be and what the record would say of it, nothing written: {ok:true,row,same?,short?}.
     * For a trade said in the conversation, shown to the person before it is kept.
     */
    async weigh(given,source='said'){
      if(!store.configured)return {ok:false,code:'DATA_NOT_CONFIGURED'}
      const made=await understand(given,source)
      if(!made.row)return made
      const rows=store.all(), id=-1, {problems}=recordProblems([...rows,{...made.row,id}],today())
      const short=[...problems].flatMap(([row,list])=>list.filter(one=>one.kind==='SHORT').map(one=>({...one,name:row===id?made.row.name:rows.find(kept=>kept.id===row)?.name})))
      const same=problems.get(id)?.find(one=>one.kind==='DUPLICATE')?.same
      return {ok:true,row:made.row,...(same?{same}:{}),...(short.length?{short}:{})}
    },
    /**
     * {action:'trade_add',trade:{date,stock,side,price,shares,fees?,note?},again?} adds a row, `again` when one that says the same is meant;
     * {action:'trade_edit',id,trade} writes one over; {action:'trade_delete',id} takes one out; {action:'trade_review'} asks the service for the review.
     */
    async change(input,signal,source='typed'){
      if(!store.configured)return {ok:false,code:'DATA_NOT_CONFIGURED'}
      const invalid={ok:false,code:'INVALID_INPUT'}
      if(!tradeSources.includes(source)||!tradeActions.includes(input?.action))return invalid
      if(input.action==='trade_review'){
        if(!only(input,['action']))return invalid
        const rows=store.all()
        // A row wrong in itself is not sent; one only flagged is the person's to judge.
        const sound=rows.filter(row=>!rowProblems(row,today()).length)
        return review(sound,signal)
      }
      if(input.action==='trade_delete'){
        if(!only(input,['action','id'])||!Number.isSafeInteger(input.id))return invalid
        return store.remove(input.id)?view():{ok:false,code:'TRADE_NOT_FOUND'}
      }
      if(input.action==='trade_edit'){
        if(!only(input,['action','id','trade'])||!Number.isSafeInteger(input.id))return invalid
        const made=await understand(input.trade,source)
        if(!made.row)return made
        // A stock named by its code alone keeps the name it was entered under.
        const old=store.all().find(row=>row.id===input.id)
        if(old?.code===made.row.code&&made.row.name===made.row.code)made.row.name=old.name
        return store.edit(input.id,made.row,now())?view():{ok:false,code:'TRADE_NOT_FOUND'}
      }
      if(!only(input,['action','trade','again'])||!(input.again===undefined||input.again===true))return invalid
      const made=await understand(input.trade,source)
      if(!made.row)return made
      const kept=store.add(made.row,now(),input.again===true)
      return kept.same?{ok:false,code:'TRADE_DUPLICATE',same:kept.same}:kept.full?{ok:false,code:'TRADE_FULL'}:view({added:kept.id})
    },
    close:()=>store.close(),
  }
}
