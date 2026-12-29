import { validBaoSymbol, validDay } from './market-days.mjs'

// Who traded a stock, as the exchanges publish it (protocol 6.19): its days on
// the list of unusual trading (龙虎榜) with the seats named there, its block
// trades (大宗交易) and its margin balances (融资融券). First the service's
// table as one row, then that row as evidence. Every figure stands with its
// day. What a figure or a seat's name might mean is not said.

const num=value=>typeof value==='number'&&Number.isFinite(value)?value:undefined
const has=(...values)=>values.every(Number.isFinite)
const dayOf8=value=>typeof value==='string'&&/^\d{8}$/.test(value)?value.slice(0,4)+'-'+value.slice(4,6)+'-'+value.slice(6):undefined
const known=row=>Object.fromEntries(Object.entries(row).filter(([,value])=>value!==undefined))
// The marks an item's text is put together with are taken out of what is quoted in it.
// Nor is one cut inside its brackets, which would leave them open to the end of the item.
const quoted=(value,max)=>typeof value==='string'?value.replace(/<[^>]*>/g,'').replace(/[；;：「」\s]+/g,' ').trim().slice(0,max).replace(/（[^）]*$/,''):''
const maxSeats=5

/**
 * The service's rows of one stock as {date, list?, block?, margin?}, each kind
 * with the sessions looked at (`from`, `to`, `sessions`) and what they had, the
 * newest first. A kind with none is there with nothing in it; one the service
 * did not look at is left out. Yuan, shares and percent. null when the answer
 * has nothing of the stock by the research date.
 */
export function tradingFactsRow(rows,symbol,asOf){
  if(!validBaoSymbol(symbol)||!validDay(asOf))return null
  const own=(Array.isArray(rows)?rows:[]).flatMap(r=>{
    const date=dayOf8(r?.trade_date)
    return date&&date<=asOf&&r.ts_code===symbol?[{r,date}]:[]
  })
  const of=kind=>own.filter(({r})=>r.kind===kind)
  const looked=name=>{
    const found=of('window').find(({r})=>r.of===name), from=dayOf8(found?.r.start_date), sessions=num(found?.r.sessions)
    return from&&sessions>0?{from,to:found.date,sessions,isMargin:found.r.is_margin}:undefined
  }
  const [list,block,margin]=['list','block','margin'].map(looked)
  const seats=of('seat').flatMap(({r,date})=>{
    const name=quoted(r.seat,60), rank=num(r.rank)
    return name&&(r.side==='buy'||r.side==='sell')&&rank>=1&&rank<=maxSeats?[{date,reason:quoted(r.reason,120),side:r.side,...known({rank,name,buy:num(r.buy),sell:num(r.sell),net:num(r.net)})}]:[]
  })
  const listed=of('list').map(({r,date})=>{
    const reason=quoted(r.reason,120)
    return known({date,reason,close:num(r.close),pct:num(r.pct_change),buy:num(r.buy),sell:num(r.sell),net:num(r.net),netRate:num(r.net_rate),
      instBuy:num(r.inst_buy),instSell:num(r.inst_sell),
      seats:seats.filter(s=>s.date===date&&s.reason===reason).map(({date:_,reason:__,...seat})=>seat)})
  })
  const trades=of('block').flatMap(({r,date})=>num(r.price)>0?[known({date,price:num(r.price),close:num(r.close),premium:num(r.premium_pct),
    vol:num(r.vol),amount:num(r.amount),buyer:quoted(r.buyer,60)||undefined,seller:quoted(r.seller,60)||undefined})]:[])
  const balances=of('margin').flatMap(({r,date})=>num(r.fin_balance)===undefined?[]:[known({date,balance:num(r.fin_balance),buy:num(r.fin_buy),repay:num(r.fin_repay),
    lent:num(r.sec_balance),total:num(r.total_balance),change5:num(r.fin_change_5d),changePct5:num(r.fin_change_pct_5d),change20:num(r.fin_change_20d),changePct20:num(r.fin_change_pct_20d)})])
  if(!listed.length&&!trades.length&&!balances.length)return null
  const kind=(window,rows,more)=>window&&{from:window.from,to:window.to,sessions:window.sessions,...more,rows}
  return known({date:own.map(({date})=>date).sort().at(-1),list:kind(list,listed),block:kind(block,trades),
    // Without a balance and without the service's word on it, nothing is known of the stock's margin trading.
    margin:balances.length||margin?.isMargin===0?kind(margin,balances,margin?.isMargin===0?{off:true}:{}):undefined})
}

const pct=value=>(value>=0?'+':'')+value.toFixed(2)+'%'
const yuan=value=>{
  const size=Math.abs(value), sign=value<0?'-':''
  return sign+(size>=1e8?(size/1e8).toFixed(2)+' 亿元':size>=1e6?(size/1e4).toFixed(0)+' 万元':size>=1e4?(size/1e4).toFixed(2)+' 万元':size.toFixed(0)+' 元')
}
const signed=value=>(value>=0?'+':'')+yuan(value)
const seriesStep=5
// An item of evidence may be 1,200 characters. These are four of the forty or so a study has room for, and a stock on the
// list every other day would push its boards and news out: they keep to this much, and the boards to theirs.
const maxSummary=480
/** The facts that fit an item, the first ones kept. A figure is never cut: what does not fit goes whole, and `rest` says how many went. */
function fitted(head,fixed,rows,rest=()=>''){
  for(let shown=rows.length;shown>=0;shown--){
    const text=head+'：'+[...fixed,...rows.slice(0,shown),shown<rows.length&&rest(rows.length-shown)].filter(Boolean).join('；')+'。'
    if(text.length<=maxSummary||!shown)return text
  }
}

/**
 * That row as evidence: an item for each kind looked at, one more for the
 * seats of the newest day on the list. They go with the money flow (`flow-`).
 * A kind without rows is an item that says so: that it was looked for and was
 * not there is a fact too.
 */
export function tradingFactItems(row,source){
  if(!row||!validDay(row.date))return []
  const from=source?'，'+source:'', items=[]
  const add=(name,publishedOn,summary)=>items.push({id:'flow-'+name+'-'+publishedOn,publishedOn,summary})
  const head=(name,kind)=>name+'（'+kind.from+' 至 '+kind.to+'，'+kind.sessions+' 个交易日'+from+'）'
  const {list,block,margin}=row
  if(list){
    const days=new Set(list.rows.map(r=>r.date)).size, newest=list.rows.find(r=>r.seats?.length)
    add('list',list.rows[0]?.date??list.to,fitted(head('龙虎榜',list),[list.rows.length?'上榜 '+days+' 天':'没有上榜'],list.rows.map(r=>r.date+' 「'+(r.reason||'未注明原因')+'」'
      +[has(r.close)&&'收盘 '+r.close.toFixed(2)+(has(r.pct)?'（'+pct(r.pct)+'）':''),has(r.buy,r.sell)&&'席位合计买入 '+yuan(r.buy)+'、卖出 '+yuan(r.sell),
        has(r.net)&&'净额 '+signed(r.net)+(has(r.netRate)?'（占成交额 '+pct(r.netRate)+'）':''),
        has(r.instBuy,r.instSell)&&'买入前五中机构专用 '+r.instBuy+' 席、卖出前五中机构专用 '+r.instSell+' 席'].filter(Boolean).map(fact=>'，'+fact).join('')),
      left=>'其余 '+left+' 条略'))
    if(newest){
      // As many of each side as there is room for, so that neither is told without the other.
      const upTo=most=>'龙虎榜席位（'+newest.date+'，「'+newest.reason+'」，买卖双方各前 '+most+' 名'+from+'）：'+newest.seats.filter(s=>s.rank<=most).map(s=>(s.side==='buy'?'买':'卖')+'方第 '+s.rank+' '+s.name
        +[has(s.buy)&&'买入 '+yuan(s.buy),has(s.sell)&&'卖出 '+yuan(s.sell)].filter(Boolean).map(fact=>'，'+fact).join('')).join('；')+'。'
      let most=Math.max(...newest.seats.map(s=>s.rank))
      while(most>1&&upTo(most).length>maxSummary)most--
      add('seats',newest.date,upTo(most))
    }
  }
  if(block){
    // By the prices themselves: a cent under a close of a thousand yuan is under it, though it rounds to nothing in percent.
    const side=t=>has(t.close)?Math.sign(Math.round((t.price-t.close)*100)):undefined
    const against=t=>{
      if(!has(t.close,t.premium))return ''
      const share=Math.abs(t.premium).toFixed(2)
      return '，当日收盘 '+t.close.toFixed(2)+'，'+(side(t)===0?'与收盘持平':(side(t)<0?'折价':'溢价')+(share==='0.00'?'不足 0.01%':' '+share+'%'))
    }
    const total=block.rows.every(t=>has(t.amount))&&block.rows.reduce((sum,t)=>sum+t.amount,0)
    const count=(word,sign)=>{const n=block.rows.filter(t=>has(t.premium)&&side(t)===sign).length;return n&&word+' '+n+' 笔'}
    add('block',block.rows[0]?.date??block.to,fitted(head('大宗交易',block),block.rows.length?['共 '+block.rows.length+' 笔'+(total?'，合计 '+yuan(total):''),
      [count('折价',-1),count('溢价',1),count('与收盘持平',0)].filter(Boolean).join('、')]:['没有大宗交易'],
    block.rows.map(t=>t.date+' 成交价 '+t.price.toFixed(2)+against(t)+(has(t.amount)?'，成交 '+yuan(t.amount):'')+(has(t.vol)?'（'+(t.vol/1e4).toFixed(2)+' 万股）':'')
      +(t.buyer?'，买方 '+t.buyer:'')+(t.seller?'，卖方 '+t.seller:'')),left=>'其余 '+left+' 笔略'))
  }
  if(margin){
    const [now]=margin.rows
    const moved=(n,change,share)=>has(change)&&'较 '+n+' 个交易日前 '+signed(change)+(has(share)?'（'+pct(share)+'）':'')
    // One session in five, counted back from the newest: enough to see how the balance went.
    const series=margin.rows.filter((_,i)=>i%seriesStep===0).reverse()
    add('margin',now?.date??margin.to,head('融资融券',margin)+'：'+(now?[
      margin.off&&'截至 '+margin.to+' 已不是融资融券标的，以下为此前最后的余额',
      ['融资余额 '+yuan(now.balance)+'（'+now.date+'）',moved(5,now.change5,now.changePct5),moved(20,now.change20,now.changePct20)].filter(Boolean).join('，'),
      has(now.buy,now.repay)&&'当日融资买入 '+yuan(now.buy)+'、偿还 '+yuan(now.repay),
      has(now.lent)&&'融券余额 '+yuan(now.lent)+(has(now.total)?'，融资融券余额合计 '+yuan(now.total):''),
      series.length>2&&'每隔 '+seriesStep+' 个交易日的融资余额由远到近为 '+series.map(b=>b.date+' '+yuan(b.balance)).join('、'),
    ].filter(Boolean).join('；'):'不是融资融券标的，没有余额')+'。')
  }
  return items
}
