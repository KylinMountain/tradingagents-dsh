import { createHash, randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises'
import { isAbsolute, join } from 'node:path'
import { dayOf, shiftDay, validBaoSymbol, validDay } from './market-days.mjs'

// Research evidence gathered on demand when a study starts, so a symbol alone
// is enough. Each kind is fetched separately; one that fails or returns
// nothing is named in a "gap" item instead of stopping the study. Results are
// cached per symbol and research date. Imported packets still win.
//
// Item ids carry their kind (market-, fin-, notice-, news-, gap-) so each
// analyst can be given the kinds it works with.
const kinds=['fundamentals','announcements','news']
const kindNames={market:'日线行情',fundamentals:'财务业绩',announcements:'公司公告',news:'新闻'}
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
  async function fetchKinds({symbol,asOf},signal,onStep) {
    const out={}
    const jobs={
      fundamentals:()=>source.results({symbol,asOf},signal),
      announcements:()=>source.notices({symbol,asOf,days:noticeDays},signal),
      news:()=>source.news({symbol,asOf},signal),
    }
    for(const kind of kinds){
      try{
        const value=await jobs[kind]()
        // A source may say which provider answered (cloud or public fallback).
        const rows=Array.isArray(value)?value:value?.rows
        out[kind]={ok:true,rows:Array.isArray(rows)?rows:[],source:typeof value?.source==='string'?value.source:source.source}
      }catch{out[kind]={ok:false,rows:[]}}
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
      const complete=cached&&kinds.every(kind=>cached.kinds?.[kind]?.ok)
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
      const gaps=[]
      for(const [kind,list] of [['fundamentals',results],['announcements',notices],['news',news]]){
        const state=cached.kinds?.[kind]
        items.push(...list)
        coverage[kind]=list.length?'available':'missing'
        const status=list.length?'ok':state?.ok?'none':'unavailable'
        collection.push({kind,status,count:list.length,source:state?.source??source.source})
        if(!list.length)gaps.push(kindNames[kind]+(status==='none'?'（这段时间没有）':'（来源暂时取不到）'))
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
  market_analyst:['market'],volume_price_analyst:['market'],smart_money_analyst:['market'],
  fundamentals_analyst:['fin','notice'],news_analyst:['news','notice'],social_media_analyst:['news','notice'],
  macro_analyst:['news','market','fin'],
}
const kindOf=id=>/^(market|fin|notice|news|gap)-/.exec(id)?.[1]
export function evidenceFor(role,evidence) {
  // Only auto-gathered evidence has kinds; imported packets go to everyone.
  if(!Object.hasOwn(routes,role)||!evidence.every(item=>kindOf(item.id)))return evidence
  const wanted=new Set(routes[role])
  const own=evidence.filter(item=>wanted.has(kindOf(item.id)))
  if(!own.length)return evidence
  return [...own,...evidence.filter(item=>kindOf(item.id)==='gap')]
}
