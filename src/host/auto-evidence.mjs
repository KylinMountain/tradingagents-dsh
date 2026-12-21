import { createHash, randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises'
import { isAbsolute, join } from 'node:path'
import { dayOf, shiftDay, validBaoSymbol, validDay } from './market-days.mjs'

// Research evidence gathered on demand when a study starts, so a symbol alone
// is enough. Each kind is fetched separately; one that fails or returns
// nothing is named in a "gap" item instead of stopping the study. Results are
// cached per symbol and research date. Imported packets still win.
//
// Item ids carry their kind (market-, val-, flow-, mkt-, ind-, peer-, fin-,
// notice-, news-, gap-) so each analyst can be given the kinds it works with.
const kinds=['valuation','moneyflow','context','fundamentals','announcements','news']
const kindNames={market:'日线行情',valuation:'估值',moneyflow:'资金流向',context:'市场与行业',fundamentals:'财务业绩',announcements:'公司公告',news:'新闻'}
const freshMs=60*60_000
const listMaxAgeMs=7*24*60*60_000
const noticeDays=90, newsDays=30
const maxResults=4, maxNotices=10, maxNews=8

const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex')
const safeId=value=>String(value).replace(/[^A-Za-z0-9_-]/g,'').slice(0,80)
const clip=(text,max)=>text.length>max?text.slice(0,max-1)+'…':text
const pct=value=>(value>=0?'+':'')+value.toFixed(2)+'%'
const yi=value=>(value/1e8).toFixed(2)+' 亿元'

/** A short, factual summary of the daily bars a study is pinned to. */
export function marketSummary(chart) {
  const bars=chart?.bars
  if(!Array.isArray(bars)||bars.length<2)return null
  const last=bars.at(-1), close=last.close
  const change=n=>bars.length>n?pct((close/bars.at(-1-n).close-1)*100):undefined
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
  const window=rows.slice(0,20).filter(r=>Number.isFinite(r.net)||Number.isFinite(r.large))
  if(!window.length)return null
  const sum=(list,f)=>list.reduce((a,r)=>a+(Number.isFinite(f(r))?f(r):0),0)
  const main=r=>(r.large??0)+(r.extraLarge??0)
  const facts=[
    '主力（大单 + 特大单）净流入 '+signedWan(sum(window,main))+'，其中特大单 '+signedWan(sum(window,r=>r.extraLarge))+'、大单 '+signedWan(sum(window,r=>r.large)),
    '中小单净流入 '+signedWan(sum(window,r=>(r.medium??0)+(r.small??0))),
    window.some(r=>Number.isFinite(r.net))&&'全部净流入 '+signedWan(sum(window,r=>r.net)),
    window.length>=5&&'最近 5 个交易日主力净流入 '+signedWan(sum(window.slice(0,5),main)),
    '其中 '+window.filter(r=>main(r)>0).length+' 天主力净流入',
  ].filter(Boolean)
  return {id:'flow-'+window[0].date,publishedOn:window[0].date,
    summary:'资金流向（近 '+window.length+' 个交易日，'+window.at(-1).date+' 至 '+window[0].date+(source?'，'+source:'')+'）：'+facts.join('；')+'。'}
}

const has=(...values)=>values.every(Number.isFinite)
const sessionsOf=row=>Number.isFinite(row.sessions)?row.sessions:20

/** What the whole market did up to the research session. Facts only: no label, no score. */
export function marketContextItem(row,source) {
  const m=row?.market
  if(!m||!has(m.count,m.upPct))return null
  const n=sessionsOf(row)
  const facts=[
    '上涨 '+fixed(m.upPct)+'%'+(has(m.medianPct)?'，涨跌中位数 '+pct(m.medianPct):''),
    has(m.upBig,m.downBig)&&'涨幅不低于 9.8% 的 '+m.upBig+' 只、跌幅不低于 9.8% 的 '+m.downBig+' 只',
    has(m.upPct5)&&'近 5 个交易日平均上涨占比 '+fixed(m.upPct5)+'%',
    has(m.ret5,m.ret20)&&'全市场等权指数近 5 个交易日 '+pct(m.ret5)+'、近 '+n+' 个交易日 '+pct(m.ret20)
      +(has(m.vsMa20)?'，收盘'+(m.vsMa20>=0?'高于':'低于')+' '+n+' 日均值 '+fixed(Math.abs(m.vsMa20))+'%':''),
    has(m.median5,m.median20)&&'个股涨跌中位数近 5 个交易日 '+pct(m.median5)+'、近 '+n+' 个交易日 '+pct(m.median20),
  ].filter(Boolean)
  return {id:'mkt-'+row.date,publishedOn:row.date,
    summary:'市场环境（'+row.date+'，沪深 '+m.count+' 只成交'+(source?'，'+source:'')+'）：'+facts.join('；')+'。'}
}

/** What the stock's industry did. Membership is today's classification, and the item says so. */
export function industryItem(row,source) {
  const i=row?.industry, m=row?.market??{}
  if(!i?.name)return null
  const head='行业（'+i.name+'，按当前行业分类'
  if(!has(i.count))return {id:'ind-'+row.date,publishedOn:row.date,
    summary:head+'，'+row.date+'）：这个行业当日成交的股票不足 5 只，没有行业统计和同业比较。'}
  const n=sessionsOf(row)
  const against=value=>has(value)?'（全市场中位数 '+pct(value)+'）':''
  const facts=[
    has(i.upPct)&&'当日上涨 '+fixed(i.upPct)+'%'+(has(i.medianPct)?'，涨跌中位数 '+pct(i.medianPct):''),
    has(i.median5)&&'成员涨跌中位数近 5 个交易日 '+pct(i.median5)+against(m.median5),
    has(i.median20)&&'近 '+n+' 个交易日 '+pct(i.median20)+against(m.median20),
    has(i.rank5,i.rank20,i.total)&&'在 '+i.total+' 个行业中近 5 个交易日排第 '+i.rank5+'、近 '+n+' 个交易日排第 '+i.rank20,
    has(i.mainNet5)&&'近 5 个交易日主力净流入合计 '+signedWan(i.mainNet5)
      +(has(i.mainRank,i.mainTotal)?'，在 '+i.mainTotal+' 个行业中排第 '+i.mainRank:'')
      +(has(i.mainUp,i.mainCount)?'，'+i.mainCount+' 只中 '+i.mainUp+' 只净流入':''),
    has(i.peMedian)&&'市盈率 TTM 中位数 '+fixed(i.peMedian)+(has(i.peCount)?'（'+i.peCount+' 只为正）':''),
    has(i.pbMedian)&&'市净率中位数 '+fixed(i.pbMedian),
  ].filter(Boolean)
  return {id:'ind-'+row.date,publishedOn:row.date,
    summary:head+'，'+i.count+' 只成交，'+row.date+(source?'，'+source:'')+'）：'+facts.join('；')+'。'}
}

/** Where the stock stands among the members of its industry. */
export function peerItem(row,source) {
  const i=row?.industry, s=row?.stock
  if(!i?.name||!s||!has(i.count))return null
  const n=sessionsOf(row)
  const beside=(mine,others)=>pct(mine)+(has(others)?'，同行业其他股票中位数 '+pct(others):'')
  const facts=[
    has(s.ret5)&&'本股近 5 个交易日 '+beside(s.ret5,s.peers5),
    has(s.ret20)&&'近 '+n+' 个交易日 '+beside(s.ret20,s.peers20),
    has(s.rank20,s.rankCount)&&'近 '+n+' 个交易日涨幅在行业 '+s.rankCount+' 只中排第 '+s.rank20,
    has(s.pe,s.peRank,i.peCount)&&'市盈率 TTM '+fixed(s.pe)+'，在行业 '+i.peCount+' 只中由低到高排第 '+s.peRank,
    has(s.pb,s.pbRank,i.pbCount)&&'市净率 '+fixed(s.pb)+'，在行业 '+i.pbCount+' 只中由低到高排第 '+s.pbRank,
  ].filter(Boolean)
  if(!facts.length)return null
  return {id:'peer-'+row.date,publishedOn:row.date,
    summary:'同业比较（'+i.name+'，按当前行业分类，'+row.date+(source?'，'+source:'')+'）：'+facts.join('；')+'。'}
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
  // A source that has no market context is not asked for one, and none is missed.
  const offered=kinds.filter(kind=>kind!=='context'||typeof source?.context==='function')
  async function fetchKinds({symbol,asOf},signal,onStep) {
    const out={}
    const jobs={
      valuation:()=>source.valuation({symbol,asOf},signal),
      moneyflow:()=>source.moneyflow({symbol,asOf},signal),
      context:()=>source.context({symbol,asOf},signal),
      fundamentals:()=>source.results({symbol,asOf},signal),
      announcements:()=>source.notices({symbol,asOf,days:noticeDays},signal),
      news:()=>source.news({symbol,asOf},signal),
    }
    for(const kind of offered){
      try{
        const value=await jobs[kind]()
        // A source may say which provider answered (cloud or public fallback).
        const rows=Array.isArray(value)?value:value?.rows
        out[kind]={ok:true,rows:Array.isArray(rows)?rows:[],source:typeof value?.source==='string'?value.source:source.source}
      }catch(error){out[kind]={ok:false,rows:[],...(/^CLOUD_[A-Z_]{1,40}$/.test(error?.code??'')?{code:error.code}:{})}}
      onStep?.(kind,out[kind])
    }
    return out
  }
  let listing,refreshing
  return {
    configured:()=>usable&&!!source.configured(),
    source:usable?source.source:null,
    /**
     * Evidence for one study. Returns undefined only when nothing at all
     * could be gathered, so the caller can refuse to start an empty study.
     */
    async collect({symbol,asOf,chart},signal) {
      if(!usable||!validBaoSymbol(symbol)||!validDay(asOf))return undefined
      const path=join(root,symbol,asOf+'.json')
      const today=dayOf(clock())
      let cached=await readCache(path)
      const complete=cached&&offered.every(kind=>cached.kinds?.[kind]?.ok)
      const fresh=cached&&clock()-Date.parse(cached.fetchedAt)<freshMs
      if(!cached||cached.version!==1||!(fresh||complete&&asOf<today)){
        if(!source.configured())cached={kinds:{}}
        else{
          cached={version:1,symbol,asOf,fetchedAt:new Date(clock()).toISOString(),kinds:await fetchKinds({symbol,asOf},signal)}
          await writeCache(path,cached).catch(()=>{})
        }
      }
      const items=[], coverage={}, collection=[]
      const market=marketSummary(chart)
      if(market)items.push(market)
      coverage.market=market?'available':'missing'
      collection.push({kind:'market',status:market?'ok':'missing',count:market?chart.bars.length:0,source:chart?.source})
      const results=(cached.kinds?.fundamentals?.rows??[]).filter(r=>r.published<=asOf).slice(0,maxResults).map(resultItem).filter(Boolean)
      const noticeFrom=shiftDay(asOf,-noticeDays), newsFrom=shiftDay(asOf,-newsDays)
      const notices=(cached.kinds?.announcements?.rows??[]).filter(r=>r.date<=asOf&&r.date>=noticeFrom).slice(0,maxNotices)
        .map(r=>({id:'notice-'+safeId(r.id),publishedOn:r.date,summary:clip('公告（'+r.date+(r.kind?'，'+r.kind:'')+'）：'+r.title,600)}))
      const news=(cached.kinds?.news?.rows??[]).filter(r=>r.date<=asOf&&r.date>=newsFrom).slice(0,maxNews)
        .map(r=>({id:'news-'+safeId(r.id),publishedOn:r.date,summary:clip('新闻（'+r.date+(r.source?'，'+r.source:'')+'）：'+r.title+(r.text?'。'+clip(r.text,240):''),600)}))
      const kept=kind=>(cached.kinds?.[kind]?.rows??[]).filter(r=>r.date<=asOf)
      const valuation=[valuationItem(kept('valuation'),cached.kinds?.valuation?.source)].filter(Boolean)
      const flow=[moneyflowItem(kept('moneyflow'),cached.kinds?.moneyflow?.source)].filter(Boolean)
      const around=kept('context')[0], aroundSource=cached.kinds?.context?.source
      const context=around?[marketContextItem(around,aroundSource),industryItem(around,aroundSource),peerItem(around,aroundSource)].filter(Boolean):[]
      const gaps=[]
      const why=state=>state?.code==='CLOUD_NOT_OFFERED'?'（云端暂未提供）':state?.code==='CLOUD_PLAN_REQUIRED'?'（当前套餐不含）':'（来源暂时取不到）'
      for(const [kind,list] of [['valuation',valuation],['moneyflow',flow],['context',context],['fundamentals',results],['announcements',notices],['news',news]]){
        if(!offered.includes(kind))continue
        const state=cached.kinds?.[kind]
        items.push(...list)
        coverage[kind]=list.length?'available':'missing'
        const status=list.length?'ok':state?.ok?'none':'unavailable'
        collection.push({kind,status,count:list.length&&['valuation','moneyflow'].includes(kind)?kept(kind).length:list.length,source:state?.source??source.source})
        if(!list.length)gaps.push(kindNames[kind]+(status==='none'?'（这段时间没有）':why(state)))
      }
      if(!market)gaps.unshift(kindNames.market+'（没有取到）')
      if(!items.length)return undefined
      const unique=[...new Map(items.map(item=>[item.id,item])).values()]
      if(gaps.length)unique.push({id:'gap-'+asOf,summary:'自动取证说明：本次没有'+gaps.join('、')+'。分析时不要假定这些资料存在，并在结论里说明缺了什么。'})
      return {symbol,asOf,version:'auto-'+hash(unique).slice(0,32),items:unique,coverage,collection}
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
  market_analyst:['market','val','mkt','ind','peer'],volume_price_analyst:['market','flow','mkt'],smart_money_analyst:['flow','market','mkt','ind'],
  fundamentals_analyst:['fin','val','notice','ind','peer'],news_analyst:['news','notice'],social_media_analyst:['news','notice'],
  macro_analyst:['mkt','ind','peer','news','market','fin','val'],
}
const kindOf=id=>/^(market|val|flow|mkt|ind|peer|fin|notice|news|gap)-/.exec(id)?.[1]
export function evidenceFor(role,evidence) {
  // Only auto-gathered evidence has kinds; imported packets go to everyone.
  if(!Object.hasOwn(routes,role)||!evidence.every(item=>kindOf(item.id)))return evidence
  const wanted=new Set(routes[role])
  const own=evidence.filter(item=>wanted.has(kindOf(item.id)))
  if(!own.length)return evidence
  return [...own,...evidence.filter(item=>kindOf(item.id)==='gap')]
}
