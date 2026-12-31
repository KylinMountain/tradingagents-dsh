import { boardsCards, membersCards, screenCards, spotCards, stockCards } from './answer-cards.mjs'
import { leftOutSentence, refusalSentence } from './allowance.mjs'
import { boardMemberLines, boardRanking } from './auto-evidence.mjs'
import { bookFigures, closedTrades, fewTrades } from './book-figures.mjs'
import { dueLines, earningsLines } from './earnings.mjs'
import { dayOf, validBaoSymbol } from './market-days.mjs'
import { assumes, noticeText, noticeTime, planParts, readPlan, readRule, sameRule } from './screen-rule.mjs'
import { savedLines, screenLines, screenName } from './screens.mjs'

// What the conversation may read besides a study and the market. Each tool is
// one of the Host's own readers, the same the pages use, worded by the Host:
// the model is handed sentences and their session or time, never raw rows to
// work figures out of. All of them are statistics and published text. None
// recommends, and what the model may conclude from them is the prompt's rule.

const pct=value=>(value>=0?'+':'')+value.toFixed(2)+'%'
const clip=(text,max)=>text.length>max?text.slice(0,max-1)+'…':text
const clock5=stamp=>typeof stamp==='string'?stamp.slice(11,16):''
const missing=note=>({available:false,note})
const closedNote='Closed sessions only: the figures of the session named, not of one still under way. A board\'s move is the median of its members\' moves, no index of the board. Report and compare what happened; recommend no board and no stock, and forecast nothing.'
const liveNote='A session still under way: snapshots at the times shown, not closing figures. Give the time with every figure, and forecast nothing from them.'
const leftOutNote='The live prices the service gives this owner in a day are used up for the stocks left out. Pass on say as it is. This is no sign that the market is closed or that a stock is not trading: do not say either, and give no price for a stock left out.'
const earningsNote='reportsDue is every planned report, the soonest first, and earnings is what one company said of its own reports. A planned day is the company\'s plan and can move: call it 预约披露日. A stock without one has no upcoming date known: say that, and not why. One marked earningsNotRead could not be read just now, which says nothing of whether it has a date or a forecast. A forecast\'s category (预增, 预减, …) is the company\'s word: give it with the figures and the day it was announced, and do not say whether it is good or bad, above or below expectations, or what follows from it.'
const noEarningsNote='The report dates could not be read just now: if asked for them, say so.'
const noSnapshot='No snapshot of a session under way just now: the market is closed, or the service does not offer them. Use the closed-session tool and say which session its figures are of.'

const screenNote='The rule is the user\'s, and these stocks are only what meets it, in the order named: that is no ranking and no recommendation. Say how many are left and which condition took out most. Do not call any of them better, stronger or worth a look, do not pick some out, and do not say how such stocks did or will do. When none or too many are left, say which condition did it and ask what to change: change no number unasked.'
const assumedNote=' For the conditions under assumed the user gave no number and you chose one: name each with its number, and say it can be changed.'
const olderNote=' The figures under olderFigures are of the earlier day given there, for the session\'s own come in later: say so.'
const noScreen='Screening could not be reached just now. Say so, and name no stock from memory.'
const screenRefusals={
  CLOUD_NOT_OFFERED:'The data service does not offer screening yet. Say so, and name no stock from memory.',
  CLOUD_RATE_LIMITED:'Too many rules were run within a minute. Say that it can be tried again in a minute.',
  SCREEN_NO_WATCHLIST:'The watchlist has no stock this rule could look at. Say so.',
}
const planKeys=planParts.map(([key])=>key)
const planNote=' why, buy and exit are kept as the user\'s own words: nothing watches a price for them, so do not say that anything will.'
const kept={SCREEN_NAME_TAKEN:'Not saved: a rule of that name is there already. Ask whether to replace it or for another name; replace only when the user says so.',
  SCREEN_FULL:'Not saved: the owner has as many rules as can be kept. One can be removed on the 选股 page.'}
// The refusals of an account are the same as for a stock's data; here it is screening that is not to be had.
const screenRefused=code=>screenRefusals[code]??(code!=='CLOUD_UNAVAILABLE'&&Object.hasOwn(refusals,code??'')?'Pass this on as it is, and name no stock from memory: '+refusals[code].replaceAll('个股数据','选股数据'):noScreen)
/** Board names as the service has them, and what is wrong with the rest. */
function rightNames(rule,vocabulary){
  // The same name but for a 概念 or 板块 at its end. Any other is another board: 半导体设备 is not 半导体.
  const bare=name=>name.trim().replace(/(?:概念|板块)$/,'')
  const problems=[], boards=rule.scope?.boards?.map(asked=>{
    const like=vocabulary.boards.filter(n=>bare(n)===bare(asked)), name=vocabulary.boards.includes(asked)?asked:like.length===1?like[0]:undefined
    if(name)return name
    const core=bare(asked), pairs=[...core].slice(0,-1).map((c,i)=>c+core[i+1]), near=vocabulary.boards.filter(n=>pairs.some(pair=>n.includes(pair))).slice(0,12)
    problems.push('no one board named '+asked+(near.length?'; near it: '+near.join('、'):''))
    return asked
  })
  return {rule:boards?{...rule,scope:{...rule.scope,boards:[...new Set(boards)]}}:rule,problems}
}

// The Host's own words when the service refuses a stock's data; the model passes them on.
const refusals={
  CLOUD_QUOTA_EXHAUSTED:'今天的数据额度用完了，暂时读不到个股数据。每天 0 点恢复，也可以在右上角“设置 → 数据服务”看看套餐。',
  CLOUD_BLOCKED:'数据服务暂停了，暂时读不到个股数据。',
  CLOUD_AUTH_FAILED:'登录已失效，读不到个股数据。请到右上角“设置 → 数据服务”退出后重新登录。',
  CLOUD_DEVICE_LIMIT:'这个账户登录的电脑已经满了，读不到个股数据。请到右上角“设置 → 数据服务”用邮箱重新登录。',
  CLOUD_UNAVAILABLE:'云端数据服务暂时连不上，没取到个股数据。请稍后再试。',
  CLOUD_NOT_CONFIGURED:'云端数据服务还没开通，暂时取不到个股数据。',
}

/** A board by the name the model gave: the same name, or the only one that holds it. */
export function boardNamed(boards,asked){
  const name=typeof asked==='string'?asked.trim():''
  if(!name||!Array.isArray(boards))return undefined
  const same=boards.find(b=>b.name===name)
  if(same)return same.name
  const near=boards.filter(b=>b.name.includes(name)||name.includes(b.name))
  return near.length===1?near[0].name:undefined
}

/** One board's closed sessions, as lines: its moves over the windows, then the last 20 sessions, the newest first. */
export function boardTrendLines(view){
  const closed=(view?.days??[]).filter(d=>!d.live)
  if(!closed.length)return undefined
  const over=[['近 5 日',view.ret5],['近 20 日',view.ret20],['近 60 日',view.ret60]].filter(([,value])=>Number.isFinite(value))
  return {membersAsOf:view.asOf,...(over.length?{moves:view.date+' 收盘，等权平均走势：'+over.map(([label,value])=>label+' '+pct(value)).join('，')}:{}),
    sessions:closed.slice(-20).reverse().map(d=>d.date+'：成分股等权平均 '+pct(d.pct)+
      (Number.isFinite(d.upPct)?'，上涨 '+d.upPct.toFixed(0)+'%':'')+(Number.isFinite(d.amount)?'，成交 '+d.amount.toFixed(d.amount<10?1:0)+' 亿元':'')),
    note:'These are the mean of the members\' moves, all weighted alike, and an index chained from it; the medians given elsewhere for the board differ, so say which you quote. The members are those of membersAsOf for every session: no history of the membership is kept.'}
}

/**
 * What a question of fact about one stock is answered from: the lines a study
 * would be given, less the day-by-day tables and the whole market, and the
 * newest few of what comes in numbers. About 20,500 bytes at most.
 */
const stockKinds={market:1,val:1,flow:5,chip:1,fin:2,hold:2,notice:5,news:6,brd:3,gap:1}
export function stockLines(items,room=20_500){
  const taken={}, out=[]
  let used=0
  for(const item of Array.isArray(items)?items:[]){
    const kind=/^([a-z]+)-/.exec(item?.id??'')?.[1]
    if(!Object.hasOwn(stockKinds,kind)||typeof item.summary!=='string'||(taken[kind]??0)>=stockKinds[kind]||item.id.startsWith('flow-days-'))continue
    const size=Buffer.byteLength(item.summary)
    if(used+size>room)continue
    taken[kind]=(taken[kind]??0)+1
    used+=size
    out.push({id:item.id,text:item.summary})
  }
  return out
}

const quoteLine=r=>r.name+'（'+r.ts_code+'）：'+r.price+'，'+pct(r.pct_chg)+'，成交 '+r.amount_yi.toFixed(r.amount_yi<10?2:0)+' 亿元（'+clock5(r.trade_time)+'）'
const breadthLine=r=>(r.board?r.board+'（':'全市场（')+r.count+' 只）：涨跌中位数 '+pct(r.median_pct)+'，上涨 '+r.up_pct.toFixed(0)+'%（'+clock5(r.trade_time)+'）'
// What happened, as a statement with its figures: an event is never worded as a signal.
const minutes=v=>Math.max(1,Math.round(v))+' 分钟'
export const moverEvent=r=>r.kind==='surge'||r.kind==='plunge'?minutes(r.window_min)+'内'+(r.kind==='surge'?'上涨 ':'下跌 ')+Math.abs(r.change_pct).toFixed(2)+'%'
  :r.kind==='volume'?minutes(r.window_min)+'成交 '+r.amount_yi.toFixed(2)+' 亿元，约为当日此前平均速度的 '+r.volume_ratio.toFixed(1)+' 倍'
  :r.kind==='limit_up'?'触及涨停':r.kind==='limit_down'?'触及跌停':'涨停打开'
const moverLine=r=>clock5(r.trade_time)+' '+r.name+'（'+r.ts_code+'）'+moverEvent(r)+'，当时 '+r.price+'，当日 '+pct(r.pct_chg)
const moversNote='What the service noticed between its sweeps of the whole market, about a minute apart, during today\'s session: a fast move over a few minutes, a burst of turnover, a price limit reached or lost. Each is a fact with its time. None is a signal: say what happened and when, and do not say what follows from it or which stock to look at.'
const ends=(rows,key,line,top,bottom)=>{
  const ranked=[...rows].sort((a,b)=>b[key]-a[key])
  return {leading:ranked.slice(0,top).map(line),trailing:ranked.length>top?ranked.slice(top).slice(-bottom).reverse().map(line):[]}
}

/**
 * @param desk  the Host's readers: boards, boardMembers, briefs, spot, watch, stock, watchlist, screens, screenFields, resolve; any may be absent
 * @returns the tools, each {name,description,properties,phase,read(args,{signal,text,turn,check,show})}; check throws once the message is no longer being answered, show is handed what the page may draw of a read
 */
export function conversationReads(desk={},{source,maxStocks=3,agreedStocks=10}={}){
  const within=ms=>AbortSignal.timeout(ms)
  // The stocks one message has read: each spends a unit of the owner's day, so a message is held to a few.
  const spent=new Map()
  const stocksOf=turn=>{
    if(!spent.has(turn)){
      if(spent.size>=32)spent.delete(spent.keys().next().value)
      spent.set(turn,new Set())
    }
    return spent.get(turn)
  }
  // What a message put to the user, for a later one to act on: more stocks than a message reads unasked, and a rule to be
  // run every day. The yes is the user's own message, so neither can be asked and answered in one.
  let offered, agreed
  const daily=new Map()
  return [
    {name:'ta_read_boards',phase:'boards',properties:{board:{type:'string',description:'Omit for the ranking of every board. A board\'s name, as the ranking gives it, for that board\'s members and its recent sessions.'}},
      description:'Read the boards (概念 or 行业, whichever the service holds) at the last closed session: with no arguments, the boards that lead and trail today, over 5 sessions and over the window, with their 主力 net flow and turnover; with board, that one board\'s member stocks and its own daily moves over the last 20 sessions, as the equal-weight mean of its members. Does not enqueue work.',
      async read({board},{text,show}={}){
        const list=await Promise.resolve().then(()=>desk.boards?.(within(30_000))).catch(()=>undefined)
        const ranking=boardRanking(list)
        if(!ranking)return missing('The board figures could not be read just now. Say so, and do not answer about boards from memory.')
        if(board===undefined){
          show?.(boardsCards(list,text))
          return {available:true,source,...ranking,note:closedNote}
        }
        const name=boardNamed(list.boards,board)
        if(!name)return {available:false,note:'No one board of that name among the '+ranking.kind+' boards. Take a name from names, or ask which the user means.',kind:ranking.kind,names:ranking.names}
        const [held,trend]=await Promise.all([
          Promise.resolve().then(()=>desk.boardMembers?.(name,within(30_000))).catch(()=>undefined),
          Promise.resolve().then(()=>desk.boardSeries?.(name,within(12_000))).then(boardTrendLines).catch(()=>undefined)])
        const members=boardMemberLines(held)
        if(members)show?.(membersCards(held,text))
        return members?{available:true,source,...members,...(trend?{trend}:{}),note:closedNote+' The members are ranked by their move over the window.'}
          :missing('The members of '+name+' could not be read just now. Say so.')
      }},
    {name:'ta_read_news',phase:'news',properties:{},
      description:'Read the newest market news briefings (今日资讯): what was published, summed up by a model, each with the time it was made. About the market and its sectors, not one stock\'s own news. Does not enqueue work.',
      async read(){
        const rows=await Promise.resolve().then(()=>desk.briefs?.(within(20_000))).catch(()=>undefined)
        if(!rows?.length)return missing('No news briefing could be read just now. Say so, and report no news from memory.')
        return {available:true,source,briefings:rows.slice(0,3).map(r=>({madeAt:r.slot,kind:r.kind,title:r.title,text:clip(r.content,3000)})),
          note:'Each briefing was written by a model from published news at the time shown. Say which briefing you answer from and its time, pass on its links as they are, and add no news of your own.'}
      }},
    {name:'ta_read_intraday',phase:'intraday',
      properties:{scope:{type:'string',enum:['market','boards','board','stocks','movers']},board:{type:'string',description:'With scope board: the board\'s name.'},
        symbols:{type:'array',items:{type:'string'},maxItems:10,description:'With scope stocks: up to ten symbols such as 600519.SH. With scope movers: optional, only these stocks\' events.'}},
      required:['scope'],
      description:'Read snapshots of the session under way, each with its time: market is the main indices and how many stocks are up; boards is every board; board is one board\'s members; stocks is the quotes of the symbols given; movers is the sharp intraday moves of today across the whole market, the newest first (a fast rise or fall, a burst of turnover, a price limit reached or lost). Outside trading hours there are no snapshots; the movers of the day stay readable until midnight. Costs no quota and does not enqueue work.',
      async read({scope,board,symbols},{show}={}){
        if(!['market','boards','board','stocks','movers'].includes(scope))throw Error('Invalid conversation arguments')
        if(scope==='movers'){
          if(symbols!==undefined&&(!Array.isArray(symbols)||symbols.length>10||!symbols.every(validBaoSymbol)))throw Error('Invalid conversation arguments')
          // Given stocks are asked for by name: the whole market's list is only its newest, and a stock missing from it may have moved earlier.
          let all
          try{all=await desk.movers?.(within(15_000),symbols?.length?symbols:undefined)}
          catch{return missing('The intraday events could not be read just now. That is not a finding: it says nothing about whether anything moved, so do not say that nothing did.')}
          all=Array.isArray(all)?all:[]
          const rows=symbols?.length?all.filter(r=>symbols.includes(r.ts_code)):all
          if(!rows.length&&!symbols?.length)return missing('No intraday events today: there has been no session yet, nothing moved sharply, or the service does not offer them.')
          // For given stocks none is an answer, with what it does and does not mean.
          return {available:true,source,total:rows.length,events:rows.slice(0,40).map(moverLine),...(symbols?.length&&{of:symbols}),
            note:moversNote+(rows.length||!symbols?.length?'':' None of these kinds was noticed for these stocks so far today. Before the session opens that is also the answer, and a stock may have moved in ways these kinds do not cover: say only that none of these events was noticed.')}
        }
        const spot=(kind,arg)=>Promise.resolve().then(()=>desk.spot?.(kind,arg,within(15_000))).then(rows=>Array.isArray(rows)?rows:[],()=>[])
        if(scope==='market'){
          const [indices,whole]=await Promise.all([spot('indices'),spot('market')])
          if(!indices.length&&!whole.length)return missing(noSnapshot)
          show?.(spotCards('spot-indices','指数，盘中',indices,'pct_chg'))
          return {available:true,source,indices:indices.map(quoteLine),market:whole.slice(0,1).map(breadthLine),note:liveNote}
        }
        if(scope==='boards'){
          const rows=await spot('boards')
          show?.(spotCards('spot-boards','板块，盘中',rows,'median_pct'))
          return rows.length?{available:true,source,total:rows.length,...ends(rows,'median_pct',breadthLine,12,6),note:liveNote+' A board\'s move is the median of its members\' moves.'}:missing(noSnapshot)
        }
        if(scope==='board'){
          if(typeof board!=='string'||!board.trim()||board.length>80)throw Error('Invalid conversation arguments')
          const rows=await spot('members',board.trim())
          show?.(spotCards('spot-members-'+board.trim(),board.trim()+'成员，盘中',rows,'pct_chg'))
          return rows.length?{available:true,source,board:board.trim(),total:rows.length,...ends(rows,'pct_chg',quoteLine,15,5),note:liveNote}:missing(noSnapshot)
        }
        if(!Array.isArray(symbols)||!symbols.length||symbols.length>10||!symbols.every(validBaoSymbol))
          throw Error('Invalid conversation arguments')
        const asked=[...new Set(symbols)]
        const {rows,left}=await Promise.resolve().then(()=>desk.watch?.(asked.join(','),within(15_000)))
          .then(got=>({rows:Array.isArray(got?.rows)?got.rows:[],left:got?.left}),()=>({rows:[]}))
        const quotes=rows.map(quoteLine)
        show?.(spotCards('spot-stocks-'+asked.join('-'),'个股，盘中',rows,'pct_chg'))
        if(!left)return rows.length?{available:true,source,quotes,note:liveNote}:missing(noSnapshot)
        // The service counts what it left out without naming it; when nothing else is missing, those are the ones.
        const absent=asked.filter(symbol=>!rows.some(r=>r.ts_code===symbol)), count=Math.min(left.count,asked.length)
        const leftOut={count,...(absent.length===count?{symbols:absent}:{}),signingInRaises:left.signIn===true}, say=leftOutSentence(count,asked.length,left.signIn)
        return rows.length?{available:true,source,quotes,leftOut,say,note:liveNote+' '+leftOutNote}:{available:false,leftOut,say,note:leftOutNote}
      }},
    {name:'ta_read_stock',phase:'stock',properties:{symbol:{type:'string',description:'The stock\'s symbol, such as 600519.SH.'},
      agreed:{type:'boolean',description:'true only when an earlier message of yours asked whether to read more stocks and the user has said yes.'}},required:['symbol'],
      description:'Read one stock\'s own data as of today, for a question of fact about it: its recent price and volume, valuation, 主力 money flow, its days on the 龙虎榜, block trades (大宗交易) and margin balances (融资融券), the estimated chip distribution (筹码), its latest results, who holds it (前十大流通股东 and 股东户数, as last disclosed), announcements and news, and the boards it is in. Spends one unit of the owner\'s data quota per stock per day. Not an analysis and not a study: does not enqueue work.',
      async read({symbol,agreed:yes},{text,turn,show}){
        if(!validBaoSymbol(symbol))throw Error('Invalid security')
        const matches=await Promise.resolve().then(()=>desk.resolve?.(text)).catch(()=>undefined)
        if(matches?.some(m=>!m.loose)&&!matches.some(m=>m.symbol===symbol))return {available:false,code:'UNRESOLVED_SECURITY',note:'That symbol is not the stock this message names. Use the symbol in matches, or ask which stock is meant.'}
        const read=stocksOf(turn)
        if(yes===true&&offered!==undefined&&offered!==turn){agreed=turn;offered=undefined}
        const many=turn!==undefined&&agreed===turn
        if(!read.has(symbol)&&read.size>=(many?agreedStocks:maxStocks)){
          if(!many)offered=turn
          return {available:false,code:'TOO_MANY_STOCKS',note:many?'This message has read '+agreedStocks+' stocks, the most one may. Answer from those, and say the others can be asked about next.'
            :'This message has already read '+maxStocks+' stocks, the most one may without asking: each spends a unit of the owner\'s quota. Answer from those, say how many are left and that each takes one unit, and ask whether to read them. After a yes, read them with agreed true, at most '+agreedStocks+' in one message.'}
        }
        read.add(symbol)
        const got=await Promise.resolve().then(()=>desk.stock?.(symbol,within(60_000))).catch(()=>undefined)
        const lines=many?stockLines(got?.items,8_000):stockLines(got?.items)
        if(!lines.length){
          const say=refusalSentence(got?.refusal,'暂时读不到个股数据')??refusals[got?.code]
          return say?{available:false,code:got.code,say,note:'Pass on say as it is, and answer nothing about the stock from memory.'}
            :missing('No data for '+symbol+' could be read just now. Say so, and answer nothing about the stock from memory.')
        }
        show?.(stockCards(symbol,got,lines))
        // With a refusal the note on gaps goes: it says of the rest that it cannot be reached for now, and say tells why.
        const say=got.code?refusalSentence(got.refusal,'只读到这台电脑上已有的资料')??refusals[got.code]:undefined
        return {available:true,symbol,asOf:got.asOf,evidence:say?lines.filter(line=>!line.id.startsWith('gap-')):lines,...(say?{code:got.code,say}:{}),
          note:(say?'The service refused the rest of this stock\'s data: pass on say as it is, and do not say the rest is missing or unavailable for another reason. ':'')+'Closed sessions through '+got.asOf+'. Answer the question of fact from these lines only and say what they are of. This is no study: for an analysis or a judgement of the stock, a study is what the user needs.'}
      }},
    {name:'ta_read_watchlist',phase:'watchlist',properties:{},
      description:'Read the owner\'s watchlist (自选股): each stock, when it was added, its latest finished study if any, the day its next financial report is planned for (财报预约披露日), and its company\'s newest earnings forecast (业绩预告) and preliminary result (业绩快报) of the last 60 days. Does not enqueue work.',
      async read(){
        const view=await Promise.resolve().then(()=>desk.watchlist?.()).catch(()=>undefined)
        const items=view?.watchlist?.items
        if(!view?.ok||!Array.isArray(items))return missing('The watchlist could not be read just now. Say so.')
        // Some of the stocks may lack a calendar that others have: one added while it could not be read. Each of those is marked.
        const calendar=items.some(i=>i.earnings), due=dueLines(items)
        return {available:true,count:items.length,max:view.watchlist.max,today:dayOf(Date.now()),...(due.length?{reportsDue:due}:{}),stocks:items.map(i=>({symbol:i.symbol,name:i.name,addedAt:typeof i.addedAt==='string'?i.addedAt.slice(0,10):undefined,
          ...(i.last?.runId?{lastStudy:{runId:i.last.runId,asOf:i.last.asOf}}:{}),...(i.running?{studyUnderWay:true}:{}),...(!i.earnings?calendar?{earningsNotRead:true}:{}:earningsLines(i.earnings).length?{earnings:earningsLines(i.earnings)}:{})})),
          note:items.length?'To say what a study found, read it with ta_read_research and its runId. The list itself says nothing of how a stock is doing. '+(calendar?earningsNote:noEarningsNote)
            :'The watchlist is empty. Stocks are added from a study, a board\'s members or the 自选 page.'}
      }},
    {name:'ta_screen_fields',phase:'screen',properties:{},
      description:'Read what a screening rule (选股条件) can be made of: every figure with its key, unit and meaning, the markets, industries and boards a rule may be held to, and the rules the owner has saved. Read it once before the first ta_screen_stocks of a conversation. Does not enqueue work.',
      async read(){
        const [got,saved]=await Promise.all([
          Promise.resolve().then(()=>desk.screenFields?.(within(20_000))).then(value=>({value}),error=>({code:error?.code})),
          Promise.resolve().then(()=>desk.screens?.view()).catch(()=>undefined)])
        const v=got.value
        if(!v)return missing(screenRefused(got.code))
        return {available:true,source,session:v.date,
          fields:v.fields.map(f=>f.key+' '+f.label+(f.unit?'（'+f.unit+'）':'')+'：'+f.means+(v.stocks&&f.known<v.stocks*.9?'；'+f.known+' 只有数据':'')),
          markets:v.markets,industries:v.industries.join('、'),boards:v.boards.join('、'),...(v.boardsAsOf?{boardMembersAsOf:v.boardsAsOf}:{}),
          ...(!saved?.ok?{savedUnread:'The rules the owner has saved could not be read. Do not say there are none.'}:saved.screens.items.length?{saved:savedLines(saved.screens.items)}:{}),
          note:'These are all there is, as of the close of the session, and of Shanghai and Shenzhen A shares only: when the user asks for stocks listed in Beijing (北交所), say they are not covered. For a condition none of them covers, such as revenue growth, say it is not available: put no other figure in its place.'}
      }},
    {name:'ta_screen_stocks',phase:'screen',
      properties:{name:{type:'string',description:'A short name for the rule in the user\'s language, at most 30 characters. Keep the same name when you correct or adjust that rule.'},
        scope:{type:'object',additionalProperties:false,description:'Which stocks to look at; {} for every Shanghai and Shenzhen A share. The kinds given are combined with and.',properties:{
          boards:{type:'array',items:{type:'string'},description:'Board names as ta_screen_fields gives them: in any of them.'},all_boards:{type:'boolean',description:'In every one of boards instead.'},
          industries:{type:'array',items:{type:'string'}},markets:{type:'array',items:{type:'string'}},codes:{type:'array',items:{type:'string'},description:'Symbols such as 600519.SH, from another tool.'},
          watchlist:{type:'boolean',description:'Only the owner\'s watchlist (自选股).'},exclude_st:{type:'boolean',description:'Leave out ST stocks and those being delisted.'}}},
        where:{type:'array',description:'The conditions; all must hold. [] only when scope names boards, industries, codes or the watchlist.',items:{type:'object',additionalProperties:false,properties:{
          field:{type:'string',description:'A key ta_screen_fields gives.'},min:{type:'number',description:'At least this, in the unit of the field.'},max:{type:'number',description:'At most this.'},
          assumed:{type:'boolean',description:'true when the user gave no number for it and you chose one.'},
          any:{type:'array',description:'Instead of field: conditions of which one is enough.',items:{type:'object',additionalProperties:false,properties:{
            field:{type:'string'},min:{type:'number'},max:{type:'number'},assumed:{type:'boolean'}},required:['field']}}}}},
        order:{type:'object',additionalProperties:false,description:'Only when the user asks for an order.',properties:{field:{type:'string'},desc:{type:'boolean'}},required:['field']},
        save:{type:'boolean',description:'true only when the user asks to keep the rule, or to have it run every day.'},replace:{type:'boolean',description:'With save: true only when the user asks to change the saved rule of this name.'},
        why:{type:'string',description:'With save: why, in the user\'s own words, if they said. At most 300 characters, as buy and exit.'},buy:{type:'string',description:'With save: how they mean to buy, in their own words, if they said.'},exit:{type:'string',description:'With save: when they mean to leave, in their own words, if they said.'},
        notify_at:{type:'string',description:'With save, only when the user asks to have it run every day: close for as soon as the day\'s closing figures are in, HH:MM from 16:15 to 23:59 for that evening, or from 06:00 to 09:15 for the next morning, Beijing time; off to stop.'},
        notify_daily:{type:'boolean',description:'With notify_at: true to be told every day, not only when a stock newly meets the rule.'}},
      required:['name','scope','where'],
      description:'Run the user\'s own screening rule over every Shanghai and Shenzhen A share at the last closed session (stocks listed in Beijing, 北交所, are not covered): how many meet each condition, and the stocks that meet all of them. Only for conditions the user stated. Costs no quota and does not enqueue work.',
      async read({name:given,scope,where,order,save,replace,why,buy,exit,notify_at:at,notify_daily:every},{check,show,turn}={}){
        const name=screenName(given), written=readRule({scope,where,order})
        const wrong=problems=>({available:false,problems,note:'Put these right and call the tool again. If the user\'s words cannot be put into what ta_screen_fields offers, say what is missing instead.'})
        const said=Object.fromEntries(planKeys.map((key,i)=>[key,[why,buy,exit][i]]).filter(([,part])=>part!==undefined&&part!==null)), plan=readPlan(said), timed=at!==undefined&&at!==null
        const amiss=[...(name?[]:['name is 1 to 30 characters']),...(written.problems??[]),...(plan?[]:['why, buy and exit are text of at most 300 characters']),
          ...(save!==true&&(timed||Object.keys(said).length)?['why, buy, exit and notify_at go with save']:[]),
          ...(every===true&&!timed?['notify_daily goes with notify_at']:[]),
          ...(timed&&at!=='off'&&!noticeTime(at)?['notify_at is close, HH:MM from 16:15 to 23:59 or from 06:00 to 09:15, or off. The rule looks at closed sessions, so no time while the market is open: tell the user, and ask which of the others they want']:[])]
        if(amiss.length)return wrong(amiss)
        let rule=written.rule
        if(rule.scope.boards){
          const vocabulary=await Promise.resolve().then(()=>desk.screenFields?.(within(20_000))).catch(()=>undefined)
          if(vocabulary){
            const right=rightNames(rule,vocabulary)
            if(right.problems.length)return wrong(right.problems)
            rule=right.rule
          }
        }
        const ran=await Promise.resolve().then(()=>desk.screens?.run(rule,within(20_000))).catch(()=>undefined)
        if(!ran?.ok)return ran?.code==='SCREEN_BAD_RULE'?wrong(ran.problems??[]):missing(screenRefused(ran?.code))
        const lines=screenLines(ran), assumed=lines.conditions.filter((_,i)=>assumes(ran.rule.where[i])).map(line=>line.split('：')[0])
        // Nothing is written for a message that ended while the rule ran.
        if(save===true)check?.()
        const held=save===true&&timed?(await Promise.resolve().then(()=>desk.screens.view()).catch(()=>undefined))?.screens?.items.find(item=>item.name===name):undefined
        const offer=daily.get(name), confirmed=!!offer&&offer.turn!==turn, on=timed&&at!=='off'&&(confirmed||!!held?.auto)
        const stored=save===true?await Promise.resolve().then(()=>desk.screens.save({name,rule:ran.rule,replace:replace===true||timed&&!!held&&sameRule(held.rule,ran.rule),result:ran.result,looked:ran.looked,plan,
          ...(at==='off'?{auto:null}:on?{auto:{time:at,...(every===true?{daily:true}:{})}}:{})})).catch(()=>undefined):undefined
        const when=timed&&at!=='off'?noticeText(at)+(every===true?'，每天都通知':'，有新进的股票时通知'):undefined
        if(stored?.ok&&when){
          daily.delete(name)
          if(!on){
            if(daily.size>=32)daily.delete(daily.keys().next().value)
            daily.set(name,{turn})
          }
        }
        show?.(screenCards(name,ran.rule,ran.result,stored?.ok?stored.saved:undefined))
        return {available:true,source,name,...lines,...(ran.result.total>lines.stocks.length?{stocksShown:lines.stocks.length}:{}),...(assumed.length?{assumed}:{}),
          ...(stored?.ok&&timed?{runsDaily:at==='off'?'Turned off.':on?'On: '+when+'. It runs while DSH is open; missed while DSH was closed, the newest session is caught up with when it opens. Say both.'
            :'Not on yet. Say it is saved, repeat this and ask the user to confirm it: '+when+'. After their yes, make this same call again.'}:{}),
          ...(save===true?stored?.ok?{saved:true}:{saved:false,saving:kept[stored?.code]??'Not saved: the rules could not be written on this computer.'}:{}),
          note:screenNote+(lines.olderFigures?olderNote:'')+(assumed.length?assumedNote:'')+(plan.buy||plan.exit?planNote:'')}
      }},
  ]
}

/** The prompt's rules for the tools above, one paragraph. */
export const readsPrompt='Besides those, seven tools read what the pages show. Call those the question needs, one step after another, choosing the next by what the last returned: a question of several parts may take several. Then call ta_respond({}) in its own tool step, and answer from what they returned only, naming the session or the time the figures are of. '+
  'ta_read_boards: any question about boards, sectors, concepts or industries (板块, 概念, 行业, 题材, 赛道), such as which did best lately or what is in one; with no arguments it ranks every board, with board it lists that board\'s members. The service holds either 概念 or 行业 boards, and its kind says which: when the user asks for the other kind, say which one the figures are. '+
  'ta_read_news: what is in the news for the market today (今日资讯, 新闻, 消息面), not one stock\'s own news. '+
  'ta_read_intraday: how the market, the boards or given stocks stand right now in a session under way (盘中, 现在, 实时); when it has none, read the closed session instead and say so, but when it gives leftOut the day\'s live prices are used up, which says nothing of whether the market is open: pass on its say; its scope movers is what moved sharply today (异动, 突然拉升, 放量, 涨停, 炸板), across the market or for given stocks. '+
  'ta_read_stock: a question of fact about one stock (its price, valuation, 筹码, 主力资金, 龙虎榜, 大宗交易, 融资融券, latest results, 股东, announcements or news, the boards it is in). It spends the owner\'s daily quota, so read only the stocks asked about, never one to compare with unasked; more than three in one message take the user\'s yes, and the tool says how to ask. A request to analyse or study a stock (分析, 研究, 怎么看) is a new study, never ta_read_stock. '+
  'Whether a stock is worth it or can be bought (值不值得, 能不能买, 可以下手吗): answer neither yes nor no, and start nothing yet. Offer the two ways there are and let the user choose: a full study (完整研究), or a check against a strategy of their own, naming those under saved in ta_screen_fields; with none saved, they can state one. For the check run ta_screen_stocks with the conditions and the whole scope of that strategy, scope.codes set to that one stock, not saved, named after both. With none in scope the stock is outside the boards or markets the strategy looks at: say so first, and run it once more with scope.codes alone. Then say which conditions it meets and which not. '+
  'ta_read_watchlist: what is on the owner\'s 自选股, which of them report soon (谁快出财报, 财报日期, 披露日) and which announced a 业绩预告 or 业绩快报. '+
  'ta_screen_fields and ta_screen_stocks: the user wants the stocks that meet conditions of their own (选股, 筛选, 找出…的股票, 哪些股票满足…). Read ta_screen_fields first, then put the user\'s words into a rule and run it. The rule is the user\'s: add no condition they did not state, not even leaving out ST stocks. Where they gave a direction and no number (小市值, 放量, 低估值), choose a plain number and mark that condition assumed. When they give no condition at all (帮我选几只好股票, 推荐几只), run nothing: say that the rule is theirs to set, name kinds of condition there are, and ask for theirs. There are: price moves, distance from moving averages, highs and lows, turnover, market value, 市盈率, 市净率 and 市销率, return on equity, main money flow, margin balance, limit-ups, 龙虎榜, earnings forecasts and report dates, days since listing, and boards or industries. Offer no other: there is no revenue or profit growth, debt or cash flow, and dividends only when ta_screen_fields lists them. '+
  'The other tools help to set the scope: ta_read_boards for boards that lead or trail, ta_read_intraday for what moved today, ta_read_news for the boards the news is about; then give those boards or symbols as scope. For their watchlist set scope.watchlist. To change a rule, run it again with every condition, the changed one included, under the same name. A rule they saved is under saved in ta_screen_fields; one that is tooLong runs on the 选股 page only. '+
  'A rule the user keeps is their strategy (策略). It has what to pick and when, which are its conditions, and, in their own words, why, how they buy (buy) and when they leave (exit). Save the parts they said and invent none: no price, step, share or exit of yours. When one is missing that they seem to want, ask for that one alone; when they save without an exit, mention it once. A reason you cannot check, such as following somebody or a rumour, may be kept as why: say that it cannot be checked. '+
  'To have it run every day (每天帮我选, 自动筛选, 选出来通知我), save it with notify_at, close when they named no time. The first call only saves it: repeat the time and ask them to confirm, and turn it on after their yes. '+
  'When the user says only that it feels like time (感觉可以入了, 差不多了), do not say whether it is. Ask one question: is it that it has fallen enough, that turnover is picking up, some news, or a date. Once they say, read what bears on it and list the facts for it and against it. '+
  'Why something moved (为什么涨, 怎么红了): read the indices, how many stocks rose and their median, the boards and the news, then say the facts first. After them you may give possible reasons, each marked 推测 and with the figure or report it rests on; where nothing read supports one, say the data does not show why. An index that is up while the median is down means that most stocks did not rise. '+
  'Events to prepare for (事件, 埋伏, 潜伏): there is no calendar of events. List the dated ones the briefings and the planned reports name, the boards they touch and how those moved lately, and add none from memory. Pick no stock: ask which of them the user wants screened, and by what conditions. '+
  'When the user says that something is not public yet (内幕, 还没公开), do not look into it and screen nothing by it: say so. '+
  'From all of these report what happened and rank or compare when asked; name no board or stock as one to buy, sell or watch, and forecast nothing, in any wording, even if asked. When a tool says it is not available, say so in a sentence; never fill in from memory.'

const twoPlaces=value=>Number(value.toFixed(2))
const bookFrozen={TRADE_BEFORE_ORDER:'a trade is dated before its order was decided',CASH_NOT_REBUILT:'the cash does not add up from the trades',CASH_NEGATIVE:'the cash is below zero',
  SHARES_NOT_REBUILT:'the shares held do not add up from the trades',EQUITY_NOT_REBUILT:'the equity does not add up from the cash and the holdings'}
const bookReasons={list:'on the list of the day it was decided',stop:'closed under its cost by the stop percentage',trail:'closed under its highest close since buying by the trail percentage',hold:'held the set number of sessions',leave:'no longer met the strategy'}
const bookWhy={limit:'opened at its price limit',no_trade:'did not trade',lot:'the budget bought less than one lot',cash:'not enough cash',held:'held already',not_held:'no longer held'}
const bookNote='A paper account kept on this computer: fixed rules trade a strategy\'s daily list, decided on a session\'s close and done at the next open, every cost counted; nothing was bought or sold for real. Report what the rules did and what the figures are, with the session they are of. Money is in yuan; changePct and equalWeightPct are counted from the account\'s first session, excessPoints is the first less the second. With tooFewToJudge the closed trades are under '+fewTrades+': give the figures with their count and call them no result, no proof and no sign of how the strategy does. Recommend nothing, forecast nothing, and name no stock as one to buy, sell or hold.'
function bookAccount(a,whole){
  const f=bookFigures(a), day=text=>typeof text==='string'?text.slice(0,10):undefined
  const order=o=>({side:o.side,code:o.code,name:o.name,decided:o.decided,reason:bookReasons[o.reason]??o.reason,state:o.state,...(o.why?{why:bookWhy[o.why]??o.why}:{})})
  return {id:a.id,strategy:a.name,opened:day(a.opened),
    ...(a.closed?{state:'closed',closed:day(a.closed),why:a.closedWhy==='strategy_removed'?'the strategy was deleted':'closed by the owner'}
      :a.frozen?{state:'frozen',why:bookFrozen[a.frozen]??a.frozen}:a.waiting?{state:'waiting for the figures of a session',session:a.waiting.session,since:a.waiting.since}:{state:'running'}),
    settings:{capital:a.settings.capital,mostStocks:a.settings.names,sellAfterSessions:a.settings.hold||'no limit',sellWhenItLeavesTheStrategy:a.settings.leave,stopPct:a.settings.stop||'off',trailPct:a.settings.trail||'off'},
    ...(a.session?{markedAt:a.session}:{}),equity:a.equity,cash:a.cash,
    figures:{sessions:f.sessions,changePct:twoPlaces(f.pct),equalWeightPct:twoPlaces(f.ew),excessPoints:twoPlaces(f.excess),largestDrawdownPct:twoPlaces(f.drawdown),trades:f.trades,closedTrades:f.closed,
      ...(f.gained===undefined?{}:{closedTradesThatGainedPct:twoPlaces(f.gained),averageSessionsHeld:twoPlaces(f.held)}),...(f.few?{tooFewToJudge:true}:{})},
    holdings:a.holdings.map(h=>({code:h.code,name:h.name,shares:h.shares,costPerShare:twoPlaces(h.cost),lastClose:h.last,changePct:twoPlaces((h.last/h.cost-1)*100),bought:h.bought,sessionsHeld:h.held,...(h.traded?{}:{didNotTradeLastSession:true})})),
    ordersWaiting:a.orders.filter(o=>!['done','cancelled'].includes(o.state)).map(order),
    ...(whole?{trades:a.trades.slice(-60).map(t=>({session:t.session,side:t.side,code:t.code,name:t.name,price:t.price,shares:t.shares,amount:t.amount,costs:twoPlaces(t.commission+t.stamp+t.transfer+t.slippage),reason:bookReasons[t.reason]??t.reason,decided:t.decided})),
      closed:closedTrades(a.trades,a.marks.map(m=>m.session)).slice(-60).map(c=>({code:c.code,name:c.name,bought:c.bought,sold:c.sold,sessionsHeld:c.sessions,changePct:twoPlaces(c.pct),soldBecause:bookReasons[c.reason]??c.reason})),
      lists:a.lists.slice(0,10).map(l=>({session:l.session,...(l.late?{recordedTooLateToOrder:true}:{}),...(l.ruleChanged?{strategyChangedThisDay:true}:{}),
        stocks:l.stocks.map(s=>s.name+'（'+s.code+'）'+(s.state==='done'?' bought':s.state==='cancelled'?' not bought: '+(bookWhy[s.why]??s.why??'cancelled'):s.state?' ordered':' not ordered'))}))}:{})}
}
/**
 * The owner's books. It is made, mounted and named in the prompt only for an installation whose licence carries the book.
 * @param book  the Host's book: view() and read(id)
 */
export function bookRead(book){
  return {name:'ta_read_book',phase:'book',properties:{account:{type:'string',description:'Omit for every account. An account\'s id, as the list gives it, for that account with its trades and the lists of its last sessions.'}},
    description:'Read the owner\'s strategy books (模拟持仓), the paper accounts that trade their screening strategies by fixed rules: each account\'s state, equity, change against the equal-weight market since it began, largest drawdown, trades, holdings and orders waiting; with account, also its trades one by one, with why, and each day\'s list with what became of every stock. Does not enqueue work.',
    async read({account}={}){
      if(account!==undefined&&(typeof account!=='string'||!account||account.length>80))throw Error('Invalid conversation arguments')
      if(account!==undefined){
        const got=await Promise.resolve().then(()=>book.read(account)).catch(()=>undefined)
        if(got?.code==='BOOK_NOT_FOUND')return missing('No account of that id. Take an id from the list the tool gives without arguments.')
        return got?.ok?{available:true,account:bookAccount(got.account,true),note:bookNote}:missing('The book could not be read just now. Say so.')
      }
      const view=await Promise.resolve().then(()=>book.view()).catch(()=>undefined)
      if(!view?.ok)return missing('The books could not be read just now. Say so.')
      // The figures of the trades need each account's own record.
      const whole=await Promise.all(view.book.accounts.map(a=>Promise.resolve().then(()=>book.read(a.id)).then(got=>got?.ok?got.account:a,()=>a)))
      return {available:true,count:whole.length,accounts:whole.map(a=>bookAccount({trades:[],...a})),
        note:whole.length?bookNote:'No book has been opened. One is opened on the 选股 page, on a saved strategy that runs every day.'}
    }}
}
/** The prompt's rule for it, there only when the tool is. */
export const bookPrompt='ta_read_book: the owner\'s strategy books (模拟持仓, 模拟账户, 策略跑得怎么样): what each paper account holds, did and came to. Say what the rules did and the figures with their session, and that it is a paper account; while the closed trades are few, give the figures with their count and call them no result. Draw no conclusion about the strategy or any stock from it, and forecast nothing.'
