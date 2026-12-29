import { withLink } from './article.mjs'
import { refusalCodes } from './allowance.mjs'
import { createHash, randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises'
import { isAbsolute, join } from 'node:path'
import { dayOf, shiftDay, validBaoSymbol, validDay } from './market-days.mjs'
import { tradingFactItems } from './trading-facts.mjs'

// Research evidence gathered on demand when a study starts, so a symbol alone
// is enough. Each kind is fetched separately; one that fails or returns
// nothing is named in a "gap" item instead of stopping the study. Results are
// cached per symbol and research date. Imported packets still win.
//
// Item ids carry their kind (market-, bars-, val-, flow-, chip-, mkt-, brd-,
// fin-, hold-, notice-, news-, gap-) so a seat can be given the kinds it works with.
// The main indices are a second market item (mkt-idx-) and go where it goes;
// the day-by-day money flow (flow-days-) goes with the money flow, and so do the
// facts on who traded the stock (flow-list-, flow-seats-, flow-block-, flow-margin-);
// the list of the largest holders (hold-list-) goes with the holders.
const kinds=['valuation','moneyflow','trading','chips','context','fundamentals','holders','announcements','news']
const kindNames={market:'日线行情',valuation:'估值',moneyflow:'资金流向',trading:'龙虎榜、大宗交易和两融',chips:'筹码分布',context:'市场与板块',fundamentals:'财务业绩',holders:'股东结构',announcements:'公司公告',news:'新闻'}
// The kinds that came after the others. The evidence is whole without them: what was gathered stands when one could not
// be read, and is not fetched again for its sake, which would cost a unit and could lose what is kept. That a service from
// before a kind, or evidence kept from before it, has none is no gap in a study; nor that a stock has no trading facts,
// as many have not. That nothing was disclosed of a stock's holders is one.
const laterKinds=new Set(['trading','holders'])
const stands=(kind,state)=>state?.ok||laterKinds.has(kind)&&!refusalCodes.has(state?.code)
const absent=(kind,state)=>laterKinds.has(kind)&&(!state||state.code==='CLOUD_NOT_OFFERED'||state.ok&&kind==='trading')
// How long after one failed it is asked for again: the service goes on with a slow read by itself for under two minutes.
const retryMs=2*60_000
const freshMs=60*60_000
// Evidence with a gap that is a refusal is this moment's: it is never kept, nor used again where an earlier version kept it.
const refusalIn=row=>Object.values(row?.kinds??{}).find(state=>refusalCodes.has(state?.code))?.code
// So is a gap from a service that could not be reached: the kind is asked for again at the next gathering. One the
// service does not offer, or not on this plan, is no such gap.
export const passingCodes=new Set(['CLOUD_UNAVAILABLE','CLOUD_RATE_LIMITED'])
const cutOffIn=row=>Object.entries(row?.kinds??{}).flatMap(([kind,state])=>passingCodes.has(state?.code)?[kind]:[])
const listMaxAgeMs=7*24*60*60_000
const noticeDays=90, newsDays=30
const maxResults=4, maxNotices=10, maxNews=8
// A flash item is short: nearly all are whole at this length, so nobody needs to open the link to read one.
const maxNewsText=480, newsRoom=700

const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex')
const safeId=value=>String(value).replace(/[^A-Za-z0-9_-]/g,'').slice(0,80)
const clip=(text,max)=>text.length>max?text.slice(0,max-1)+'…':text
const pct=value=>(value>=0?'+':'')+value.toFixed(2)+'%'
const yi=value=>(value/1e8).toFixed(2)+' 亿元'

/**
 * The move in percent from bars[from] to bars[to], allowing for the ex-rights
 * days between them. Unadjusted closes on either side of such a day are not
 * comparable: the exchange restates the previous close (`preClose`) for the
 * dividend or the new shares, so the earlier close is scaled the same way.
 * @param exRights  [{date,preClose}], or nothing when they are not known
 */
export function movePct(bars,from,to,exRights) {
  let base=bars[from].close
  for(const day of Array.isArray(exRights)?exRights:[]){
    const at=bars.findIndex(bar=>bar.date===day?.date)
    if(at>from&&at<=to&&day.preClose>0&&bars[at-1].close>0)base*=day.preClose/bars[at-1].close
  }
  return (bars[to].close/base-1)*100
}

/**
 * A short, factual summary of the daily bars a study is pinned to. With the
 * ex-rights days of unadjusted bars it states the moves across them the way
 * the board items do, and says which prices are still as traded.
 */
export function marketSummary(chart,exRights) {
  const bars=chart?.bars
  if(!Array.isArray(bars)||bars.length<2)return null
  const last=bars.at(-1), close=last.close
  const known=chart.adjustment==='unadjusted'&&Array.isArray(exRights)?exRights:[]
  const change=n=>bars.length>n?pct(movePct(bars,bars.length-1-n,bars.length-1,known)):undefined
  // The ex-rights days inside the longest window stated below.
  const inWindow=known.flatMap(day=>{
    const at=bars.findIndex(bar=>bar.date===day?.date)
    return at>0&&at>=bars.length-60&&day.preClose>0?[day.date+'（前收盘由 '+bars[at-1].close+' 调整为 '+day.preClose+'）']:[]
  })
  const mean=values=>values.reduce((a,b)=>a+b,0)/values.length
  const ma=n=>bars.length>=n?mean(bars.slice(-n).map(b=>b.close)):undefined
  const recent=bars.slice(-60)
  const high=Math.max(...recent.map(b=>b.high)), low=Math.min(...recent.map(b=>b.low))
  const vol20=mean(bars.slice(-20).map(b=>b.volume))
  const range20=mean(bars.slice(-20).map(b=>(b.high-b.low)/b.low*100))
  const parts=[
    '日线（'+chart.source+'，'+(chart.adjustment==='unadjusted'?'不复权':chart.adjustment)+'，'+bars[0].date+' 至 '+last.date+'，共 '+bars.length+' 根）',
    '最新收盘 '+close+'（'+last.date+'）',
    [['近 5 日',change(5)],['近 20 日',change(20)],['近 60 日',change(60)]].filter(([,v])=>v).map(([k,v])=>k+' '+v).join('，'),
    inWindow.length&&'其间 '+inWindow.slice(-3).join('、')+'除权除息，以上涨跌幅已按此折算，价格、均线和最高最低仍是不复权的成交价',
    [ma(20)&&'20 日均线 '+ma(20).toFixed(2),ma(60)&&'60 日均线 '+ma(60).toFixed(2)].filter(Boolean).join('，'),
    '近 '+recent.length+' 个交易日最高 '+high+'、最低 '+low,
    '近 20 日日均成交 '+(vol20/1e4).toFixed(0)+' 万股，日均振幅 '+range20.toFixed(2)+'%',
  ].filter(Boolean)
  return {id:'market-'+last.date,publishedOn:last.date,summary:parts.join('；')+'。'}
}

const fixed=(value,digits=2)=>Number.isFinite(value)?value.toFixed(digits):undefined
const wan=value=>Math.abs(value)>=1e4?(value/1e4).toFixed(2)+' 亿元':value.toFixed(0)+' 万元'
const signedWan=value=>(value>=0?'+':'-')+wan(Math.abs(value))

/** Valuation on the last trading day at or before the research date, and its recent range. */
export function valuationItem(rows,source) {
  const latest=rows[0]
  if(!latest)return null
  const facts=[
    latest.peTtm!==undefined?'市盈率 TTM '+fixed(latest.peTtm):latest.pe!==undefined?'市盈率 '+fixed(latest.pe):'市盈率为负或无意义（亏损）',
    latest.pb!==undefined&&'市净率 '+fixed(latest.pb),
    latest.psTtm!==undefined&&'市销率 TTM '+fixed(latest.psTtm),
    latest.dividendTtm!==undefined&&'股息率 TTM '+fixed(latest.dividendTtm)+'%',
    latest.totalMv!==undefined&&'总市值 '+wan(latest.totalMv),
    latest.circMv!==undefined&&'流通市值 '+wan(latest.circMv),
    latest.turnover!==undefined&&'换手率 '+fixed(latest.turnover)+'%',
    latest.volumeRatio!==undefined&&'量比 '+fixed(latest.volumeRatio),
  ].filter(Boolean)
  const pes=rows.map(r=>r.peTtm).filter(Number.isFinite)
  const range=pes.length>=5?'；近 '+rows.length+' 个交易日市盈率 TTM 在 '+fixed(Math.min(...pes))+' 到 '+fixed(Math.max(...pes))+' 之间':''
  return {id:'val-'+latest.date,publishedOn:latest.date,summary:'估值（'+latest.date+(source?'，'+source:'')+'）：'+facts.join('，')+range+'。'}
}

/** Net money flow by order size over the last 20 trading days, in plain amounts. */
export function moneyflowItem(rows,source) {
  const window=rows.slice(0,20).filter(r=>Number.isFinite(r.large)||Number.isFinite(r.extraLarge))
  if(!window.length)return null
  const sum=(list,f)=>list.reduce((a,r)=>a+(Number.isFinite(f(r))?f(r):0),0)
  const main=r=>(r.large??0)+(r.extraLarge??0)
  const mainNet=sum(window,main), restNet=sum(window,r=>(r.medium??0)+(r.small??0))
  // Each trade is counted once as a buy and once as a sell, each by its own
  // order size, so the sizes net to zero: the small orders mirror the main
  // ones and are not a second signal. The source's own net inflow figure is
  // measured another way and is left out, so the item does not seem to
  // contradict itself.
  const mirrored=Math.abs(mainNet+restNet)<=window.length
  const facts=[
    '主力（大单 + 特大单）净流入 '+signedWan(mainNet)+'，其中特大单 '+signedWan(sum(window,r=>r.extraLarge))+'、大单 '+signedWan(sum(window,r=>r.large)),
    window.length+' 个交易日中 '+window.filter(r=>main(r)>0).length+' 天主力净流入',
    '中小单净流入 '+signedWan(restNet)+(mirrored?'（各档按挂单金额划分，净额相加为零，所以与主力相抵）':''),
    window.length>=5&&'最近 5 个交易日主力净流入 '+signedWan(sum(window.slice(0,5),main))+'，其中 '+window.slice(0,5).filter(r=>main(r)>0).length+' 天净流入',
  ].filter(Boolean)
  return {id:'flow-'+window[0].date,publishedOn:window[0].date,
    summary:'资金流向（近 '+window.length+' 个交易日，'+window.at(-1).date+' 至 '+window[0].date+(source?'，'+source:'')+'）：'+facts.join('；')+'。'}
}

const has=(...values)=>values.every(Number.isFinite)

// Day-by-day tables. A summary item says what a stretch of sessions adds up to; a table gives each
// session, for a seat whose question turns on which day something happened. The newest session is
// first. An item is at most 1,200 characters, so a table that is longer goes on in a second item.
const tableDays=20, maxSummary=1200
function tableItems(id,publishedOn,head,rows,line) {
  const items=[]
  for(let from=0;from<rows.length;){
    let to=rows.length
    const text=()=>head(rows.slice(from,to),items.length)+'：'+rows.slice(from,to).map(line).join('；')+'。'
    while(to-from>1&&text().length>maxSummary)to--
    items.push({id:id+(items.length?'-'+(items.length+1):''),publishedOn,summary:clip(text(),maxSummary)})
    from=to
  }
  return items
}

/**
 * The last 20 sessions of the chart, a session each: open, high, low, close, the change on the
 * session before and the volume. The change allows for an ex-rights day the way the summary does,
 * and the row of such a day says so; the prices are as traded.
 */
export function barDayItems(chart,exRights) {
  const bars=chart?.bars
  if(!Array.isArray(bars)||bars.length<2)return []
  const known=chart.adjustment==='unadjusted'&&Array.isArray(exRights)?exRights.filter(day=>day?.preClose>0):[]
  const from=Math.max(0,bars.length-tableDays)
  const rows=bars.slice(from).map((bar,i)=>({bar,change:from+i>0?pct(movePct(bars,from+i-1,from+i,known)):'—',
    exRight:from+i>0&&known.some(day=>day.date===bar.date)})).reverse()
  const last=bars.at(-1).date
  return tableItems('bars-'+last,last,
    (part,i)=>'逐日行情（'+(i?'续 '+(i+1)+'，':'')+part.at(-1).bar.date+' 至 '+part[0].bar.date+'，'+part.length+' 个交易日，'+chart.source+'，'
      +(chart.adjustment==='unadjusted'?'不复权':chart.adjustment)+'；由近到远，每日为开盘、最高、最低、收盘、涨跌幅、成交量）',
    rows,({bar,change,exRight})=>[bar.date,bar.open,bar.high,bar.low,bar.close,change,(bar.volume/1e4).toFixed(0)+' 万股'].join(' ')
      +(exRight?'（除权除息日，涨跌幅按调整后的前收盘计）':''))
}

/** The sessions the money flow item adds up, a session each: the main orders' net inflow and its two sizes. */
export function moneyflowDayItems(rows,source) {
  const window=rows.slice(0,tableDays).filter(r=>Number.isFinite(r.large)||Number.isFinite(r.extraLarge))
  if(window.length<2)return []
  return tableItems('flow-days-'+window[0].date,window[0].date,
    (part,i)=>'资金流向逐日（'+(i?'续 '+(i+1)+'，':'')+part.at(-1).date+' 至 '+part[0].date+'，'+part.length+' 个交易日'+(source?'，'+source:'')+'；由近到远，主力为大单与特大单净流入之和）',
    window,r=>r.date+' 主力 '+signedWan((r.large??0)+(r.extraLarge??0))+(has(r.large,r.extraLarge)?'（特大单 '+signedWan(r.extraLarge)+'、大单 '+signedWan(r.large)+'）':''))
}

/** Adjacent bands in pairs, for a picture that has to be told in fewer words; the two open ends stay. */
const halved=bands=>bands.length<5?bands:[bands[0],...Array.from({length:Math.ceil((bands.length-2)/2)},(_,i)=>{
  const a=bands[1+2*i], b=bands[2+2*i]
  return 2+2*i<bands.length-1?{low:a.low,high:b.high,pct:a.pct+b.pct}:a
}),bands.at(-1)]
/**
 * Where the stock's float was last bought, as the source worked it out from
 * the sessions and their turnover: the average cost, the share that cost
 * less than the close, the ranges most of it lies in and the picture by
 * price. An estimate, and the item says so and how far back it reaches.
 * Facts only: it calls no level support or pressure.
 */
export function chipItem(row,source) {
  if(!row||!validDay(row.date)||!has(row.close,row.avgCost,row.profitPct)||!(row.avgCost>0))return null
  const gap=(row.close/row.avgCost-1)*100
  const band=(share,b)=>has(b?.low,b?.high,b?.concentration)&&share+'% 的筹码成本在 '+fixed(b.low)+' 到 '+fixed(b.high)+' 之间，集中度 '+fixed(b.concentration)+'%'
  const facts=bands=>[
    '收盘 '+fixed(row.close)+'，平均成本 '+fixed(row.avgCost)+'，收盘'+(gap>=0?'高于':'低于')+'平均成本 '+fixed(Math.abs(gap))+'%',
    '获利盘 '+fixed(row.profitPct)+'%（成本低于收盘的筹码占比）',
    band(90,row.band90),band(70,row.band70),
    has(row.peak)&&'筹码最密集的价位约 '+fixed(row.peak),
    ...(Array.isArray(row.earlier)?row.earlier:[]).filter(e=>has(e?.sessions,e.avgCost,e.profitPct))
      .map(e=>e.sessions+' 个交易日前平均成本 '+fixed(e.avgCost)+'、获利盘 '+fixed(e.profitPct)+'%'),
    bands.length>2&&'各价位的筹码占比由低到高为 '+bands.map(b=>(has(b.low)?has(b.high)?fixed(b.low)+' 至 '+fixed(b.high):fixed(b.low)+' 以上':fixed(b.high)+' 以下')+' '+fixed(b.pct,1)+'%').join('、'),
    has(row.coverage)&&'这些交易日的换手累计覆盖流通筹码的 '+fixed(row.coverage,1)+'%，更早买入而其间没有换手的不在估算之内',
    '估算方法是每个交易日换手的筹码按当日价格区间计入、原有筹码按比例减少，集中度为区间上下沿之差除以两者之和（越小越集中），除权除息前的成本已折算到最新价格，这不是登记结算的持仓数据',
  ].filter(Boolean)
  const summary=bands=>'筹码分布（'+row.date+'，按'+(validDay(row.from)?' '+row.from+' 起':'')+(has(row.sessions)?' '+row.sessions+' 个交易日的':'')+'日线与换手率估算'+(source?'，'+source:'')+'）：'+facts(bands).join('；')+'。'
  let bands=(Array.isArray(row.bands)?row.bands:[]).filter(b=>has(b?.pct)&&(has(b.low)||has(b.high)))
  // A figure is never cut: a picture too long for an item is told in wider bands.
  while(bands.length>4&&summary(bands).length>maxSummary)bands=halved(bands)
  return {id:'chip-'+row.date,publishedOn:row.date,summary:clip(summary(bands),maxSummary)}
}

const sessionsOf=row=>Number.isFinite(row.sessions)?row.sessions:20

/** The market item's facts, one to an entry, in the order they are stated. Empty when the service sent no market. */
export function marketFacts(row) {
  const m=row?.market
  if(!m||!has(m.count,m.upPct))return []
  const n=sessionsOf(row)
  const yiOf=value=>fixed(value,0)+' 亿元'
  const facts=[
    '上涨 '+fixed(m.upPct)+'%'+(has(m.medianPct)?'，涨跌中位数 '+pct(m.medianPct):''),
    has(m.advances,m.declines,m.flat)&&'上涨 '+m.advances+' 只、下跌 '+m.declines+' 只、平盘 '+m.flat+' 只',
    has(m.upBig,m.downBig)&&'涨幅不低于 9.8% 的 '+m.upBig+' 只、跌幅不低于 9.8% 的 '+m.downBig+' 只',
    has(m.amount)&&['两市成交额 '+yiOf(m.amount),
      [has(m.amountAvg5)&&'近 5 个交易日日均 '+yiOf(m.amountAvg5),has(m.amountAvg20)&&'近 '+n+' 个交易日日均 '+yiOf(m.amountAvg20)].filter(Boolean).join('、')].filter(Boolean).join('，'),
    // The price limit differs by board and by stock, so these are not the 9.8% counts above.
    has(m.limitUp,m.limitDown)&&'收盘涨停 '+m.limitUp+' 只、跌停 '+m.limitDown+' 只'
      +(has(m.limitUpPrev,m.limitDownPrev)?'（前一交易日涨停 '+m.limitUpPrev+' 只、跌停 '+m.limitDownPrev+' 只）':'')
      +(has(m.limitBroken)?'，盘中触及涨停但收盘未封住的 '+m.limitBroken+' 只':''),
    has(m.streak2,m.streak3)&&'涨停股中连续涨停 2 天及以上的 '+m.streak2+' 只、3 天及以上的 '+m.streak3+' 只'
      +(m.streakMax>=2?'，最长连续 '+m.streakMax+' 天'+(typeof m.streakTop==='string'&&m.streakTop?'（'+m.streakTop+'）':''):''),
    // Fewer than closed at the limit when some of them did not trade.
    has(m.prevUpAvg)&&m.prevUpCount>0&&'前一交易日涨停、当日有成交的 '+m.prevUpCount+' 只当日平均 '+pct(m.prevUpAvg)
      +(has(m.prevUpUpPct)?'，其中 '+fixed(m.prevUpUpPct)+'% 上涨':''),
    has(m.upPct5)&&'近 5 个交易日平均上涨占比 '+fixed(m.upPct5)+'%',
    has(m.ret5,m.ret20)&&'全市场等权指数近 5 个交易日 '+pct(m.ret5)+'、近 '+n+' 个交易日 '+pct(m.ret20)
      +(has(m.vsMa20)?'，收盘'+(m.vsMa20>=0?'高于':'低于')+' '+n+' 日均值 '+fixed(Math.abs(m.vsMa20))+'%':''),
    has(m.median5,m.median20)&&'个股涨跌中位数近 5 个交易日 '+pct(m.median5)+'、近 '+n+' 个交易日 '+pct(m.median20),
  ].filter(Boolean)
  return facts
}

const stateNames={rising:'上升',pullback:'回落',range:'震荡',rebound:'反弹',falling:'下跌'}
/**
 * The market's state in words: its name, how long it has held, and the rule
 * that put it there with the figures that met it, so a reader can check it.
 * A description of closed sessions; it says nothing of the next one.
 * Which way the mean went and which side the close is on are the state's
 * own two facts, so they are taken from its name: the figures come rounded,
 * and a close 0.004% above the mean must not be told as under it. A figure
 * that rounds onto the band or onto nothing is given as under it.
 */
export function marketStateWords(row) {
  const name=stateNames[row?.key]
  if(!name)return null
  const {date,sessions,since,vsMa20,maChange,band,atLeast}=row
  const flat=row.key==='range', up=flat?maChange>=0:row.key==='rising'||row.key==='pullback'
  const way=flat?'走平':up?'向上':'向下', side=(flat?vsMa20>=0:row.key==='rising'||row.key==='rebound')?'上方':'下方'
  const moved=flat&&Math.abs(maChange)>=band?'不到 '+band+'%':' '+fixed(Math.abs(maChange))+'%'
  const apart=Math.abs(vsMa20)<0.005?'不到 0.01%':' '+fixed(Math.abs(vsMa20))+'%'
  return {date,name,sessions,since,band,...(atLeast?{atLeast:true}:{}),
    rule:'全市场等权指数的 20 日均线比 5 个交易日前'+(up?'高':'低')+moved+'，算'+way+'（变动不到 '+band+'% 算走平）；'
      +'收盘在均线'+side+'，相差'+apart+'。均线'+way+(flat?'':'、收盘在均线'+side)+'，归为「'+name+'」'}
}
/** The same in one line, for a reader that is handed text. A run that reaches the oldest session a state can be read on is a floor, and said so. */
export const marketStateLine=state=>'市场状态（'+state.date+' 收盘）：'+state.name+'，已持续'+(state.atLeast?'至少 ':' ')+state.sessions+' 个交易日（自 '+state.since+(state.atLeast?'，更早的数据不足以判断':'')+'）。'+state.rule+'。'
/**
 * What followed the state in past sessions, a line for each stretch after it.
 * Counts of what happened, with the sample beside every share and the share
 * over all sessions to hold it against. Where the sample is too small the
 * line says that and gives no figure.
 */
export function marketStateHistoryWords(rows,name) {
  const list=(Array.isArray(rows)?rows:[]).filter(r=>has(r?.horizon,r.days,r.episodes))
  if(!list.length)return []
  const {from,to}=list[0], span='按 '+from+' 至 '+to+' 的交易日统计'
  const told=list.filter(r=>has(r.up,r.margin,r.median,r.p25,r.p75))
  if(!told.length){
    const most=list.reduce((a,b)=>b.days>a.days?b:a)
    return [span+'，「'+name+'」只出现过 '+most.episodes+' 段、共 '+most.days+' 天，样本太少，不列之后的涨跌']
  }
  return [span+'，相邻的天数互相重叠，误差按段数和互不重叠的区间数里较少的一个估算',...list.map(r=>{
    const head='历史上处于「'+name+'」的 '+r.episodes+' 段、'+r.days+' 天里，之后 '+r.horizon+' 个交易日'
    if(!told.includes(r))return head+'的涨跌样本太少（'+r.episodes+' 段，互不重叠的区间 '+(has(r.windows)?r.windows:0)+' 个），不列统计'
    const gap=has(r.every)?r.up-r.every:undefined
    return head+'全市场等权指数上涨的占 '+fixed(r.up,0)+'%（误差约 ±'+fixed(r.margin,0)+' 个百分点）'
      +(gap===undefined?'':'，不分状态时占 '+fixed(r.every,0)+'%，'+(Math.abs(gap)<=r.margin?'差别在误差之内':'相差 '+fixed(Math.abs(gap),0)+' 个百分点'))
      +'；涨跌中位数 '+pct(r.median)+'，中间一半在 '+pct(r.p25)+' 到 '+pct(r.p75)+' 之间'
  })]
}

/**
 * What the whole market did up to the research session: how many rose, the
 * turnover, the stocks at their price limit and how the previous session's
 * limit-ups fared. Facts only: no label, no score. Each is stated when the
 * service sent its numbers, so a service from before one of them leaves it out.
 */
export function marketContextItem(row,source) {
  const m=row?.market, facts=marketFacts(row)
  if(!facts.length)return null
  return {id:'mkt-'+row.date,publishedOn:row.date,
    summary:'市场环境（'+row.date+'，沪深 '+m.count+' 只成交'+(source?'，'+source:'')+'）：'+facts.join('；')+'。'}
}

/**
 * The main indices at their newest session on or before the research date,
 * one item for all of them: the close, the day's change, the change over 5,
 * 20 and 60 sessions, the close against its 20 and 60 session means and
 * against the highest close of 60 sessions. Facts only, like the market item.
 */
export function indexItem(row,source) {
  const list=(Array.isArray(row?.indices)?row.indices:[]).filter(x=>typeof x?.name==='string'&&x.name&&validDay(x.date)&&has(x.close))
  if(!list.length)return null
  const date=list.reduce((latest,x)=>x.date>latest?x.date:latest,list[0].date)
  const lines=list.map(x=>[
    // An index that has no session that day yet is stated at the one it has.
    x.name+(x.date===date?'':'（'+x.date+'）')+'收 '+fixed(x.close)+' 点',
    has(x.pct)&&'当日 '+pct(x.pct),
    [[5,x.ret5],[20,x.ret20],[60,x.ret60]].filter(([,v])=>has(v)).map(([k,v])=>'近 '+k+' 个交易日 '+pct(v)).join('、'),
    [[20,x.vsMa20],[60,x.vsMa60]].filter(([,v])=>has(v)).map(([k,v],i)=>(i?'':'收盘')+(v>=0?'高于':'低于')+' '+k+' 日均值 '+fixed(Math.abs(v))+'%').join('、'),
    has(x.offHigh60)&&(x.offHigh60<0?'较近 60 个交易日最高收盘 '+pct(x.offHigh60):'收盘是近 60 个交易日的最高收盘'),
  ].filter(Boolean).join('，'))
  const summary=()=>'指数（'+date+(source?'，'+source:'')+'）：'+lines.join('；')+'。'
  // An item is at most 1,200 characters; a figure is never cut, so the last index goes instead.
  while(lines.length>1&&summary().length>1200)lines.pop()
  return {id:'mkt-idx-'+date,publishedOn:date,summary:clip(summary(),1200)}
}

// A study's evidence is at most 50 items and 48,000 bytes with its chart. The other kinds take up
// to 34 items (the two market items, the four on who traded the stock and the two on the holders among them) and the day-by-day tables two or so more, which
// leaves a stock's boards about 20: those with details and the lines that name them all. The boards are given the places and the bytes that are left.
// Beside the longest news, the trading facts and the holders would leave them their names alone: they then go into what is
// held back of the 48,000, for the strongest few with their details.
const maxItems=50, maxBoards=20, packetBytes=44_000, boardBytes=26_000, fullBytes=47_000, fewBoardsBytes=7_000
const bytesOf=value=>Buffer.byteLength(JSON.stringify(value??null))
/**
 * The boards the stock is in, one item each: what the board did, and where
 * the stock stands among its members. A board is a concept when
 * the service has concept members, the stock's industry otherwise. Either
 * way the membership is a snapshot, and the item says of when. The service
 * sends the strongest first, and every board gets an item while there is
 * room; a stock in more boards than fit also gets lines that name them all.
 * @param room    bytes the items may take
 * @param places  items there may be
 */
export function boardItems(row,source,room=boardBytes,places=maxBoards+2) {
  if(!row?.date)return []
  const concept=row.kind==='concept', word=concept?'概念':'行业'
  const basis=concept?(row.asOf?'成分截至 '+row.asOf:'按当前成分'):'按当前行业分类'
  const all=Array.isArray(row.boards)?row.boards:[]
  if(!all.length){
    if(concept)return [{id:'brd-'+row.date,publishedOn:row.date,
      summary:'所属概念（'+basis+'，'+row.date+'）：这只股票不在任何有统计的概念里（成员过少、过多或不是题材的概念不统计），没有概念统计和同概念比较。'}]
    return row.named?[{id:'brd-'+row.date,publishedOn:row.date,
      summary:'行业（'+row.named+'，'+basis+'，'+row.date+'）：这个行业近期有成交的股票不足 5 只，没有行业统计和同业比较。'}]:[]
  }
  const n=sessionsOf(row), m=row.market??{}, s=row.stock??{}
  const against=value=>has(value)?'（全市场中位数 '+pct(value)+'）':''
  const beside=(mine,others)=>pct(mine)+(has(others)?'，其他成员中位数 '+pct(others):'')
  const detailed=all.slice(0,maxBoards).map((b,i)=>{
    const facts=[
      has(b.upPct)&&'当日上涨 '+fixed(b.upPct)+'%'+(has(b.medianPct)?'，涨跌中位数 '+pct(b.medianPct):'')
        +(b.upBig>0?'，'+b.upBig+' 只涨幅不低于 9.8%':''),
      has(b.median5)&&'成员涨跌中位数近 5 个交易日 '+pct(b.median5)+against(m.median5),
      has(b.median20)&&'近 '+n+' 个交易日 '+pct(b.median20)+against(m.median20),
      has(b.rank5,b.rank20,b.total)&&'在 '+b.total+' 个'+word+'中近 5 个交易日排第 '+b.rank5+'、近 '+n+' 个交易日排第 '+b.rank20,
      has(b.mainNet5)&&'近 5 个交易日主力净流入合计 '+signedWan(b.mainNet5)
        +(has(b.mainRank,b.mainTotal)?'，在 '+b.mainTotal+' 个'+word+'中排第 '+b.mainRank:'')
        +(has(b.mainUp,b.mainCount)?'，'+b.mainCount+' 只中 '+b.mainUp+' 只净流入':'')
        // One stock often accounts for a board's whole sum; say how much, and when it is this stock.
        +(has(b.mainTop)?'，其中净额最大的一只为 '+signedWan(b.mainTop)+(b.mainTopSelf?'（就是本股）':''):''),
      has(b.peMedian)&&'市盈率 TTM 中位数 '+fixed(b.peMedian)+(has(b.peCount)?'（'+b.peCount+' 只为正）':''),
      has(b.pbMedian)&&'市净率中位数 '+fixed(b.pbMedian),
      has(s.ret5)&&'本股近 5 个交易日 '+beside(s.ret5,b.peers5),
      has(s.ret20)&&'本股近 '+n+' 个交易日 '+beside(s.ret20,b.peers20),
      has(b.rank20In,b.rankCount)&&'本股近 '+n+' 个交易日涨幅在 '+b.rankCount+' 只成员中排第 '+b.rank20In,
      has(s.pe,b.peRank,b.peCount)&&'本股市盈率 TTM '+fixed(s.pe)+'，在 '+b.peCount+' 只中由低到高排第 '+b.peRank,
      has(s.pb,b.pbRank,b.pbCount)&&'本股市净率 '+fixed(s.pb)+'，在 '+b.pbCount+' 只中由低到高排第 '+b.pbRank,
    ].filter(Boolean)
    // A concept from an uploaded file has no index code; its place in the list keeps the id its own.
    return {id:'brd-'+(concept?safeId(b.code??'')||row.date+'-'+(i+1):row.date),publishedOn:row.date,
      summary:clip(word+'（'+b.name+'，'+basis+'，'+b.count+' 只成交，'+row.date+(source?'，'+source:'')+'）：'+facts.join('；')+'。',1200)}
  })
  // Every board when they fit. Otherwise the strongest that do, after lines that name them all.
  const fits=(items,left)=>{
    let used=0
    return items.filter(item=>(used+=bytesOf(item))<=left)
  }
  if(detailed.length===all.length&&detailed.length<=places&&fits(detailed,room).length===all.length)return detailed
  const names=all.map(b=>b.name+'（'+[has(b.rank20,b.total)&&'第 '+b.rank20+'/'+b.total,has(b.median20)&&pct(b.median20),has(b.count)&&b.count+' 只'].filter(Boolean).join('，')+'）')
  const parts=[[]]
  for(const name of names){
    if(parts.at(-1).length&&parts.at(-1).join('、').length+name.length>1000)parts.push([])
    parts.at(-1).push(name)
  }
  const lead=shown=>'所属'+word+'一览（'+basis+'，'+row.date+(source?'，'+source:'')+'）：该股在 '+all.length+' 个有统计的'+word+'里，按近 '+n
    +' 个交易日成员涨跌中位数由强到弱，最强的 '+shown+' 个另有详细条目：'
  const overview=shown=>parts.map((part,i)=>({id:'brd-all-'+row.date+(i?'-'+(i+1):''),publishedOn:row.date,
    summary:clip((i?'所属'+word+'一览（续 '+(i+1)+'，'+row.date+'）：':lead(shown))+part.join('、')+'。',1200)}))
  const shown=fits(detailed,Math.max(0,room-bytesOf(overview(detailed.length)))).slice(0,Math.max(0,places-parts.length))
  return [...overview(shown.length),...shown]
}

/**
 * Every board of one session, for a question about boards in conversation:
 * the boards that lead and trail over each window, a line each, in the Host's
 * own words. A board's move is the median of its members' moves, which is
 * what the board page ranks by, and no index of the board. Statistics of
 * what happened, with nothing about what to buy.
 */
export function boardRanking(view) {
  const all=Array.isArray(view?.boards)?view.boards:[]
  if(!view?.date||!all.length)return null
  const concept=view.kind==='concept', n=sessionsOf(view)
  const line=b=>b.name+'（'+b.count+' 只）：'+[has(b.medianPct)&&'当日 '+pct(b.medianPct)+(has(b.upPct)?'、上涨 '+fixed(b.upPct,0)+'%':''),
    has(b.median5)&&'近 5 日 '+pct(b.median5),has(b.median20)&&'近 '+n+' 日 '+pct(b.median20),
    has(b.mainNet5)&&'主力 5 日净额 '+signedWan(b.mainNet5),has(b.amount)&&'当日成交 '+fixed(b.amount,b.amount<10?1:0)+' 亿元'].filter(Boolean).join('，')
  // The strongest first, or the weakest when `last`; a board without the figure is in neither.
  const pick=(key,count,last=false)=>all.filter(b=>has(b[key])).sort((a,b)=>last?a[key]-b[key]:b[key]-a[key]).slice(0,count).map(line)
  return {session:view.date,kind:concept?'概念':'行业',members:concept?(view.asOf?'成分截至 '+view.asOf:'按当前成分'):'按当前行业分类',
    total:all.length,window:n,
    leading:{['近 '+n+' 个交易日']:pick('median20',12),'近 5 个交易日':pick('median5',10),'当日':pick('medianPct',10),'近 5 个交易日主力净额':pick('mainNet5',8)},
    trailing:{['近 '+n+' 个交易日']:pick('median20',8,true),'近 5 个交易日':pick('median5',5,true),'当日':pick('medianPct',5,true)},
    names:clip(all.map(b=>b.name).join('、'),6000)}
}

/** One board's members at that session, the strongest over the window first, a line each. */
export function boardMemberLines(view,shown=20) {
  const all=Array.isArray(view?.members)?view.members:[]
  if(!view?.date||!view.board?.name||!all.length)return null
  const n=sessionsOf(view)
  const line=m=>m.name+'（'+m.symbol+'）：'+[has(m.pct)&&'当日 '+pct(m.pct),has(m.ret5)&&'近 5 日 '+pct(m.ret5),has(m.ret20)&&'近 '+n+' 日 '+pct(m.ret20),
    has(m.mainNet5)&&'主力 5 日净额 '+signedWan(m.mainNet5),has(m.pe)&&'市盈率 TTM '+fixed(m.pe),has(m.pb)&&'市净率 '+fixed(m.pb)].filter(Boolean).join('，')
  const ranked=all.filter(m=>has(m.ret20)).sort((a,b)=>b.ret20-a.ret20)
  return {session:view.date,board:view.board.name,kind:view.kind==='concept'?'概念':'行业',total:all.length,window:n,
    leading:ranked.slice(0,shown).map(line),trailing:ranked.length>shown?ranked.slice(shown).slice(-5).reverse().map(line):[]}
}

function resultItem(row) {
  const label=row.period.endsWith('-03-31')?'一季报':row.period.endsWith('-06-30')?'半年报':row.period.endsWith('-09-30')?'三季报':row.period.endsWith('-12-31')?'年报':'报告'
  const facts=[
    row.revenue!==undefined&&'营业总收入 '+yi(row.revenue)+(row.revenueYoY!==undefined?'，同比 '+pct(row.revenueYoY):''),
    row.profit!==undefined&&'归母净利润 '+yi(row.profit)+(row.profitYoY!==undefined?'，同比 '+pct(row.profitYoY):''),
    row.eps!==undefined&&'每股收益 '+row.eps+' 元',
    row.roe!==undefined&&'加权 ROE '+row.roe.toFixed(2)+'%',
    row.grossMargin!==undefined&&'毛利率 '+row.grossMargin.toFixed(2)+'%',
    row.bps!==undefined&&'每股净资产 '+row.bps+' 元',
    row.cashPerShare!==undefined&&'每股经营现金流 '+row.cashPerShare+' 元',
  ].filter(Boolean)
  if(!facts.length)return null
  return {id:'fin-'+row.period,publishedOn:row.published,
    summary:row.period.slice(0,4)+' 年'+label+'（截至 '+row.period+'，'+row.published+' 披露'+(row.industry?'，行业：'+row.industry:'')+'）：'+facts.join('；')+'。'}
}

const sharesText=value=>Math.abs(value)>=1e8?(value/1e8).toFixed(2)+' 亿股':Math.abs(value)>=1e4?(value/1e4).toFixed(2)+' 万股':value.toFixed(0)+' 股'
const signedShares=value=>(value>=0?'+':'-')+sharesText(Math.abs(value))
const points=value=>(value>=0?'+':'')+value.toFixed(2)+' 个百分点'
/**
 * Who holds the stock, as last disclosed by the research date: one item that
 * says what the ten largest holders of the float have together and how that
 * list and the number of holders moved between two disclosures, and one that
 * names the ten. Every figure stands with its period and the day it was
 * announced. What moved is stated and no more: no word for what it means.
 */
export function holderItems(row,source) {
  if(!row||!validDay(row.date))return []
  const {float,all}=row, counts=(Array.isArray(row.counts)?row.counts:[]).filter(c=>has(c?.num)), from=source?'，'+source:''
  const told=float?.holders?.some(h=>h.status), latest=counts[0], gone=told?float.before?.gone??[]:[]
  const left=gone.map(h=>h.name+'（上期持 '+sharesText(h.amount)+(has(h.ratio)?'，占 '+fixed(h.ratio)+'%':'')+'）')
  const factsWith=(shown,earlier)=>{
    const facts=[]
    if(float){
      const many=status=>float.holders.filter(h=>h.status===status).length
      facts.push(
        has(float.ratio)&&'前十大流通股东合计占流通股 '+fixed(float.ratio)+'%'+(has(float.before?.ratio,float.ratioChange)?'，上期 '+fixed(float.before.ratio)+'%，变动 '+points(float.ratioChange):''),
        told&&'与上期相比新进 '+many('new')+' 名、持股增加 '+many('raised')+' 名、减少 '+many('cut')+' 名、不变 '+many('unchanged')+' 名',
        gone.length&&'退出前十的有 '+left.slice(0,shown).join('、')+(shown<gone.length?' 等 '+gone.length+' 名':''),
        has(float.factor)&&'两期之间有送转股，持股变动已按 1 股变 '+Number(float.factor.toFixed(4))+' 股折算',
      )
    }
    if(all?.largest)facts.push('按全部股份计，第一大股东'+(all.end===float?.end?'':'（截至 '+all.end+'）')+'为 '+all.largest.name+(has(all.largest.ratio)?'，占总股本 '+fixed(all.largest.ratio)+'%':'')+(has(all.ratio)?'，前十大股东合计占 '+fixed(all.ratio)+'%':''))
    if(latest)facts.push('股东户数 '+latest.num+' 户（截至 '+latest.end+'，'+latest.published+' 公告）'
        +(has(latest.change,latest.changePct)?'，较上期 '+(latest.change>=0?'+':'')+latest.change+' 户（'+pct(latest.changePct)+'）':''),
      earlier&&counts.length>1&&'此前各期股东户数由近到远为 '+counts.slice(1).map(c=>c.end+' '+c.num+' 户').join('、'))
    return facts.filter(Boolean)
  }
  const when=float??latest
  if(!when)return []
  const head=period=>'截至 '+period.end+'，'+period.published+' 公告'+(float?.before?'，上期为 '+float.before.end:'')+from
  const summaryWith=(...room)=>'股东结构（'+head(when)+'）：'+factsWith(...room).join('；')+'。'
  // A figure is never cut: names too long for an item give way first, then the counts of the earlier periods.
  let shown=left.length, summary=summaryWith(shown,true)
  while(summary.length>maxSummary&&shown>1)summary=summaryWith(--shown,true)
  if(summary.length>maxSummary)summary=summaryWith(shown,false)
  return [{id:'hold-'+when.end,publishedOn:row.date,summary:clip(summary,maxSummary)},
    ...(float?tableItems('hold-list-'+float.end,float.published,(_,i)=>'前十大流通股东（'+(i?'续 '+(i+1)+'，':'')+head(float)+'）',
      float.holders.map((h,i)=>({...h,rank:i+1})),h=>h.rank+' '+h.name+'，持 '+sharesText(h.amount)+(has(h.ratio)?'，占流通股 '+fixed(h.ratio)+'%':'')
        +(h.status==='new'?'，新进前十':h.status==='unchanged'?'，持股不变':h.status&&has(h.change)?'，较上期 '+signedShares(h.change):'')):[])]
}

/** The market's own items of a context row: what it did, and the main indices. */
const wholeMarket=(row,source,asOf)=>[marketContextItem(row,source),
  indexItem({indices:Array.isArray(row.indices)?row.indices.filter(x=>x?.date<=asOf):[]},source)].filter(Boolean)
// The service fills a short list up with news of the trade around the stock, and says so before the text.
const nearby=row=>/^(?:相关动态|行业动态)：/.test(row.text??'')
/** One kind's evidence, from the rows its source answered with. `every` keeps all of the stock's own news. */
function itemsFor(kind,state,asOf,every=false) {
  const rows=state?.rows??[], kept=rows.filter(r=>r.date<=asOf)
  switch(kind){
    case 'valuation':return [valuationItem(kept,state?.source)].filter(Boolean)
    case 'moneyflow':{
      const summary=moneyflowItem(kept,state?.source)
      return summary?[summary,...moneyflowDayItems(kept,state?.source)]:[]
    }
    case 'trading':return tradingFactItems(kept[0],state?.source)
    case 'chips':return [chipItem(kept[0],state?.source)].filter(Boolean)
    case 'context':return kept[0]?[...wholeMarket(kept[0],state?.source,asOf),...boardItems(kept[0],state?.source)]:[]
    case 'fundamentals':return rows.filter(r=>r.published<=asOf).slice(0,maxResults).map(resultItem).filter(Boolean)
    case 'holders':return holderItems(kept[0],state?.source)
    case 'announcements':return kept.filter(r=>r.date>=shiftDay(asOf,-noticeDays)).slice(0,maxNotices)
      .map(r=>({id:'notice-'+safeId(r.id),publishedOn:r.date,summary:clip('公告（'+r.date+(r.kind?'，'+r.kind:'')+'）：'+r.title,600)}))
    // The source gives the best first; the newest of those kept lead.
    case 'news':return kept.filter(r=>r.date>=shiftDay(asOf,-newsDays)).filter((r,i)=>i<maxNews||every&&!nearby(r))
      .map(r=>({id:'news-'+safeId(r.id),publishedOn:r.date,summary:withLink(clip('新闻（'+r.date+(r.source?'，'+r.source:'')+'）：'+r.title+(r.text?'。'+clip(r.text,maxNewsText):''),newsRoom),r.url)}))
      .sort((a,b)=>b.publishedOn.localeCompare(a.publishedOn))
    default:return []
  }
}

/**
 * @param directory  private data directory (evidence cache goes under it)
 * @param source     an evidence source such as cloudEvidence(client)
 */
export function autoEvidence({directory,source,clock=Date.now}={}) {
  const usable=typeof directory==='string'&&isAbsolute(directory)&&!!source
  const root=usable?join(directory,'evidence'):undefined
  async function readCache(path) {
    try{return JSON.parse(await readFile(path,'utf8'))}catch{return undefined}
  }
  async function writeCache(path,value) {
    await mkdir(join(path,'..'),{recursive:true,mode:0o700})
    const temp=path+'.'+randomUUID()+'.tmp'
    try{
      await writeFile(temp,JSON.stringify(value),{flag:'wx',mode:0o600})
      await rename(temp,path)
    }finally{await unlink(temp).catch(()=>{})}
  }
  const keep=(path,row)=>row.version!==1||refusalIn(row)?undefined:writeCache(path,row).catch(()=>{})
  // A source that has no market context, trading facts or holders, or works out no chips, is not asked for them, and none is missed.
  const extras={context:'context',chips:'chips',trading:'tradingFacts',holders:'holders'}
  const offered=kinds.filter(kind=>!Object.hasOwn(extras,kind)||typeof source?.[extras[kind]]==='function')
  async function fetchKinds({symbol,asOf},signal,onStep,wanted=offered) {
    const out={}
    const jobs={
      valuation:()=>source.valuation({symbol,asOf},signal),
      moneyflow:()=>source.moneyflow({symbol,asOf},signal),
      trading:()=>source.tradingFacts({symbol,asOf},signal),
      chips:()=>source.chips({symbol,asOf},signal),
      context:()=>source.context({symbol,asOf},signal),
      fundamentals:()=>source.results({symbol,asOf},signal),
      holders:()=>source.holders({symbol,asOf},signal),
      announcements:()=>source.notices({symbol,asOf,days:noticeDays},signal),
      news:()=>source.news({symbol,asOf},signal),
    }
    // Asked for beside the others, so that a slow answer holds nobody up; after the first of them, whose refusal is then known.
    const trading=()=>wanted.includes('trading')?answerOf(jobs.trading):undefined
    let beside
    for(const kind of wanted.filter(kind=>kind!=='trading')){
      out[kind]=await answerOf(jobs[kind])
      onStep?.(kind,out[kind])
      beside??=trading()
    }
    beside??=trading()
    if(beside){
      out.trading=await beside
      onStep?.('trading',out.trading)
    }
    return out
  }
  async function answerOf(job) {
    try{
      const value=await job()
      // A source may say which provider answered (cloud or public fallback).
      const rows=Array.isArray(value)?value:value?.rows
      return {ok:true,rows:Array.isArray(rows)?rows:[],source:typeof value?.source==='string'?value.source:source.source}
    }catch(error){return {ok:false,rows:[],...(/^CLOUD_[A-Z_]{1,40}$/.test(error?.code??'')?{code:error.code}:{})}}
  }
  const askedAgain=new Map()
  /**
   * The later kinds that could not be read with the rest, each asked for alone: on the day the rest was gathered, when the
   * stock is paid for, and never as a second day's unit. A failure, a refusal too, leaves everything as it was.
   */
  async function withLater(path,cached,{symbol,asOf},signal) {
    const now=clock(), gathered=Date.parse(cached.fetchedAt)
    if(refusalIn(cached)||!source.configured()||dayOf(gathered)!==dayOf(now))return cached
    const jobs={trading:()=>source.tradingFacts({symbol,asOf},signal),holders:()=>source.holders({symbol,asOf},signal,{quiet:true})}
    let kept=cached
    for(const kind of offered.filter(kind=>laterKinds.has(kind))){
      const state=cached.kinds?.[kind], mark=kind+' '+path
      if(!state||state.ok||['CLOUD_NOT_OFFERED','CLOUD_PLAN_REQUIRED'].includes(state.code)||now-Math.max(gathered,askedAgain.get(mark)??0)<retryMs)continue
      askedAgain.set(mark,now)
      const again=await answerOf(jobs[kind])
      if(again.ok)kept={...kept,kinds:{...kept.kinds,[kind]:again}}
    }
    if(kept!==cached)await keep(path,kept)
    return kept
  }
  let listing,refreshing
  return {
    configured:()=>usable&&!!source.configured(),
    source:usable?source.source:null,
    /**
     * Evidence for one study. Returns undefined only when nothing at all
     * could be gathered, so the caller can refuse to start an empty study.
     * `onItems(kind,items)` is told of each kind as it comes in, for the owner
     * to watch; what is returned is the study's evidence, and may hold fewer
     * boards when the packet has no room for them all.
     * `refused` is the code when the service declined some of it: what is here is then not what the stock has.
     * `cutOff` names the kinds the service could not be reached for; asking again may bring them.
     * `everyNews` is for a check of what is new: the news a study would leave out as less relevant is given too.
     * `after` (a time in ms) is for a check that must see what has come out by then: evidence kept from before it is gathered again.
     */
    async collect({symbol,asOf,chart,everyNews=false,after},signal,onItems) {
      if(!usable||!validBaoSymbol(symbol)||!validDay(asOf))return undefined
      const path=join(root,symbol,asOf+'.json')
      const today=dayOf(clock())
      let cached=await readCache(path)
      const complete=cached&&offered.every(kind=>stands(kind,cached.kinds?.[kind]))
      const fresh=cached&&clock()-Date.parse(cached.fetchedAt)<freshMs
      const early=!!cached&&after!==undefined&&!(Date.parse(cached.fetchedAt)>=after)
      const onStep=(kind,state)=>onItems?.(kind,itemsFor(kind,state,asOf))
      let declined
      if(!cached||cached.version!==1||refusalIn(cached)||early||!(fresh||complete&&asOf<today)){
        if(!source.configured())cached={kinds:{}}
        else{
          const held=cached
          cached={version:1,symbol,asOf,fetchedAt:new Date(clock()).toISOString(),kinds:await fetchKinds({symbol,asOf},signal,onStep)}
          await keep(path,cached)
          // Refused, perhaps only because another stock just was and the client is resting: what was gathered whole for
          // this same day stands. A kind the service does not offer is no gap in it.
          if(refusalIn(cached)&&held?.version===1&&offered.every(kind=>stands(kind,held.kinds?.[kind])||['CLOUD_NOT_OFFERED','CLOUD_PLAN_REQUIRED'].includes(held.kinds?.[kind]?.code))){
            // What stands is from before the time asked for, so the refusal is still said.
            if(early)declined=refusalIn(cached)
            cached=held
          }
        }
      }else if(source.configured()){
        // The later kinds have a rule of their own: see withLater.
        const again=cutOffIn(cached).filter(kind=>!laterKinds.has(kind))
        if(again.length){
          cached={...cached,kinds:{...cached.kinds,...await fetchKinds({symbol,asOf},signal,onStep,again)}}
          await keep(path,cached)
        }
      }
      cached=await withLater(path,cached,{symbol,asOf},signal)
      // A market row kept without the main indices (the request for them failed, or the row is from
      // before they were served) is not fetched again once its day is past, so the indices alone are
      // asked for, at most once in the time evidence stays fresh. They cost no unit.
      const around0=cached.kinds?.context?.ok?cached.kinds.context.rows?.[0]:undefined
      if(around0&&!(Array.isArray(around0.indices)&&around0.indices.length)&&typeof source.indices==='function'&&source.configured()
        &&!(clock()-Date.parse(cached.indicesAskedAt??cached.fetchedAt)<freshMs)){
        const list=await source.indices({asOf},signal).catch(()=>null)
        cached={...cached,indicesAskedAt:new Date(clock()).toISOString(),
          ...(Array.isArray(list)&&list.length?{kinds:{...cached.kinds,context:{...cached.kinds.context,rows:[{...around0,indices:list},...cached.kinds.context.rows.slice(1)]}}}:{})}
        await keep(path,cached)
      }
      // The ex-rights days of the chart's range are asked for once and kept with the day's evidence.
      const start=chart?.adjustment==='unadjusted'&&Array.isArray(chart.bars)?chart.bars[0]?.date:undefined
      if(validDay(start)&&typeof source.exRights==='function'&&source.configured()&&!(cached.exRights?.start<=start)){
        const days=await source.exRights({symbol,start,end:asOf},signal).catch(()=>null)
        if(Array.isArray(days)){
          cached={...cached,exRights:{start,days}}
          await keep(path,cached)
        }
      }
      const exRights=cached.exRights?.start<=start?cached.exRights.days.filter(day=>day?.date<=asOf):undefined
      const items=[], coverage={}, collection=[]
      const market=marketSummary(chart,exRights)
      const days=market?barDayItems(chart,exRights):[]
      if(market)items.push(market,...days)
      coverage.market=market?'available':'missing'
      collection.push({kind:'market',status:market?'ok':'missing',count:market?chart.bars.length:0,source:chart?.source})
      const of=kind=>itemsFor(kind,cached.kinds?.[kind],asOf,everyNews)
      const [results,holders,notices,news,valuation,flow,trading,chips]=['fundamentals','holders','announcements','news','valuation','moneyflow','trading','chips'].map(of)
      const kept=kind=>(cached.kinds?.[kind]?.rows??[]).filter(r=>r.date<=asOf)
      const around=kept('context')[0], aroundSource=cached.kinds?.context?.source
      const whole=around?wholeMarket(around,aroundSource,asOf):[]
      // The boards take what the packet has left once the chart and the other kinds are in:
      // the bytes, and the places short of one for the note on what is missing.
      const others=[market,...days,...valuation,...flow,...trading,...chips,...results,...holders,...notices,...news,...whole].filter(Boolean)
      const taken=bytesOf(chart)+bytesOf(others)
      const roomLeft=Math.min(boardBytes,Math.max(packetBytes-taken,Math.min(fewBoardsBytes,fullBytes-taken)))
      const context=around?[...whole,...boardItems(around,aroundSource,roomLeft,maxItems-others.length-1)]:[]
      const gaps=[]
      const why=state=>state?.code==='CLOUD_NOT_OFFERED'?'（云端暂未提供）':state?.code==='CLOUD_PLAN_REQUIRED'?'（当前套餐不含）':'（来源暂时取不到）'
      for(const [kind,list] of [['valuation',valuation],['moneyflow',flow],['trading',trading],['chips',chips],['context',context],['fundamentals',results],['holders',holders],['announcements',notices],['news',news]]){
        if(!offered.includes(kind))continue
        const state=cached.kinds?.[kind]
        if(!list.length&&absent(kind,state))continue
        items.push(...list)
        onItems?.(kind,list)
        coverage[kind]=list.length?'available':'missing'
        const status=list.length?'ok':state?.ok?'none':'unavailable'
        collection.push({kind,status,count:!list.length?0:['valuation','moneyflow'].includes(kind)?kept(kind).length:kind==='chips'?kept(kind)[0]?.sessions??1:kind==='holders'?kept(kind)[0].float?.holders.length??1:list.length,source:state?.source??source.source})
        if(!list.length)gaps.push(kindNames[kind]+(status==='none'?'（这段时间没有）':why(state)))
      }
      if(!market)gaps.unshift(kindNames.market+'（没有取到）')
      if(!items.length)return undefined
      const unique=[...new Map(items.map(item=>[item.id,item])).values()]
      if(gaps.length)unique.push({id:'gap-'+asOf,summary:'自动取证说明：本次没有'+gaps.join('、')+'。分析时不要假定这些资料存在，并在结论里说明缺了什么。'})
      return {symbol,asOf,version:'auto-'+hash(unique).slice(0,32),items:unique,coverage,collection,...(exRights?{exRights}:{}),...(refusalIn(cached)??declined?{refused:refusalIn(cached)??declined}:{}),
        ...(cutOffIn(cached).length?{cutOff:cutOffIn(cached)}:{})}
    },
    /** Cached stock names for matching questions; refreshed in the background when old. */
    async stockRows() {
      if(!usable)return []
      const path=join(root,'stocks.json')
      listing??=await readCache(path)
      const stale=!listing||!(clock()-Date.parse(listing.fetchedAt)<listMaxAgeMs)
      if(stale&&source.configured()&&typeof source.stocks==='function'&&!refreshing){
        refreshing=source.stocks(AbortSignal.timeout(120_000)).then(async rows=>{
          if(Array.isArray(rows)&&rows.length){
            listing={fetchedAt:new Date(clock()).toISOString(),rows}
            await writeCache(path,listing)
          }
        }).catch(()=>{}).finally(()=>{refreshing=undefined})
      }
      return Array.isArray(listing?.rows)?listing.rows:[]
    },
  }
}

/** Evidence ids routed to each analyst by kind; other roles see everything. */
const routes={
  market_analyst:['market','bars','val','chip','mkt','brd'],volume_price_analyst:['market','bars','flow','chip','mkt'],smart_money_analyst:['flow','chip','hold','market','mkt','brd'],
  fundamentals_analyst:['fin','val','hold','notice','brd'],news_analyst:['news','notice'],social_media_analyst:['news','notice'],
  macro_analyst:['mkt','brd','news','market','fin','val'],
}
const kindOf=id=>/^(spot|market|bars|val|flow|chip|mkt|brd|fin|hold|notice|news|gap)-/.exec(id)?.[1]
export function evidenceFor(role,evidence) {
  // Only auto-gathered evidence has kinds; imported packets go to everyone.
  if(!Object.hasOwn(routes,role)||!evidence.every(item=>kindOf(item.id)))return evidence
  const wanted=new Set(routes[role])
  const own=evidence.filter(item=>wanted.has(kindOf(item.id)))
  if(!own.length)return evidence
  return [...own,...evidence.filter(item=>kindOf(item.id)==='gap')]
}

// Reading on demand. A seat that reads on demand starts with the items every study needs and a
// list of the rest, and asks for what its question turns on. The study's evidence is the same
// packet either way; what changes is how much of it is put in front of a seat.
const shelfKinds=['bars','flow','chip','mkt','brd','fin','hold','notice','news']
const shelfNames={bars:'逐日行情',flow:'资金流向',chip:'筹码分布',mkt:'市场环境与指数',brd:'所属板块',fin:'财务业绩',hold:'股东结构',notice:'公司公告',news:'新闻'}
export const shelfKindIds=shelfKinds
// What an item is, without what it says: the heading before its facts, and for news its headline.
function shelfTitle(kind,summary){
  const at=summary.indexOf('：')
  if(kind==='notice'||at<0)return clip(summary,90)
  // A heading is the Host's own and short; a table's also says what a row holds.
  if(kind!=='news')return clip(summary.slice(0,at),120)
  const rest=summary.slice(at+1), end=rest.indexOf('。')
  return clip(summary.slice(0,at+1)+(end<0?rest:rest.slice(0,end)),90)
}
/**
 * Splits a study's evidence into what a seat is handed at the start and what it may ask for.
 * Handed: the price summary, the valuation, the newest reported results and the note on what is
 * missing. On the shelf, by kind, one line an item: the day-by-day prices, money flow with its
 * day-by-day table and who traded the stock, the estimated chip distribution, the market and the indices, the boards, earlier results, the holders, announcements and news. Returns undefined for an imported packet, whose
 * items have no kinds, and when nothing would be left on the shelf: such evidence goes whole.
 */
export function shelve(evidence){
  if(!Array.isArray(evidence)||!evidence.every(item=>kindOf(item.id)))return undefined
  const newest=evidence.find(item=>kindOf(item.id)==='fin')
  const kept=item=>item!==newest&&shelfKinds.includes(kindOf(item.id))
  const shelf=shelfKinds.map(kind=>({kind,name:shelfNames[kind],
    items:evidence.filter(item=>kept(item)&&kindOf(item.id)===kind).map(item=>({id:item.id,title:shelfTitle(kind,item.summary)}))}))
    .filter(group=>group.items.length)
  if(!shelf.length)return undefined
  return {base:evidence.filter(item=>!kept(item)),shelf}
}
/** The shelf kind of an evidence id, or undefined for one that is always handed over. */
export const shelfKindOf=id=>shelfKinds.includes(kindOf(id))?kindOf(id):undefined

