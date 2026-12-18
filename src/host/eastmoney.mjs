import { dayOf, validBaoSymbol } from './market-days.mjs'

// Eastmoney's public quote endpoints, the same ones its web pages and AKShare
// use. No account or token. They are not a documented API: they may rate
// limit, change shape or go away, so every reply is validated and anything
// unexpected is treated as "no data", never guessed.
//
// Prices are unadjusted (fqt=0). Volume is published in lots of 100 shares
// and converted to shares.
const historyUrl='https://push2his.eastmoney.com/api/qt/stock/kline/get'
const listUrl='https://push2.eastmoney.com/api/qt/clist/get'
// Shanghai main board + STAR, Shenzhen main board + ChiNext.
const marketFilter='m:1 t:2,m:1 t:23,m:0 t:6,m:0 t:80'
const pageSize=100
const maxPages=120
const headers={'User-Agent':'Mozilla/5.0','Accept':'application/json'}

const compact=day=>day.replaceAll('-','')
const secid=symbol=>(symbol.endsWith('.SH')?'1.':'0.')+symbol.slice(0,6)
const price=value=>typeof value==='number'?value:typeof value==='string'&&/^\d+(\.\d+)?$/.test(value)?Number(value):NaN
const shares=lots=>{
  const n=price(lots)
  return Number.isFinite(n)&&n>=0&&Number.isSafeInteger(Math.round(n*100))?Math.round(n*100):NaN
}
const sleep=(ms,signal)=>new Promise((resolve,reject)=>{
  if(signal?.aborted)return reject(signal.reason)
  const timer=setTimeout(resolve,ms)
  signal?.addEventListener('abort',()=>{clearTimeout(timer);reject(signal.reason)},{once:true})
})

/** Parse one kline row "date,open,close,high,low,volume,...". */
export function parseKline(line) {
  if(typeof line!=='string')return null
  const [date,open,close,high,low,volume]=line.split(',')
  const bar={date,open:price(open),high:price(high),low:price(low),close:price(close),volume:shares(volume)}
  return /^\d{4}-\d\d-\d\d$/.test(date)&&[bar.open,bar.high,bar.low,bar.close,bar.volume].every(Number.isFinite)?bar:null
}

/** Parse one list row of the market snapshot into {symbol,bar}, or null. */
export function parseQuote(row,date) {
  if(!row||typeof row!=='object'||typeof row.f12!=='string')return null
  const market=row.f13===1?'SH':row.f13===0?'SZ':null
  const symbol=market&&row.f12+'.'+market
  if(!validBaoSymbol(symbol))return null
  const bar={date,open:price(row.f17),high:price(row.f15),low:price(row.f16),close:price(row.f2),volume:shares(row.f5)}
  // Suspended or not yet traded: Eastmoney shows "-" and no volume.
  if(![bar.open,bar.high,bar.low,bar.close,bar.volume].every(Number.isFinite)||bar.volume===0)return null
  return {symbol,bar}
}

export function eastMoneyProvider({fetch=globalThis.fetch,minGapMs=300,timeoutMs=15_000}={}) {
  let last=0
  async function get(url,params,signal) {
    const wait=last+minGapMs-Date.now()
    if(wait>0)await sleep(wait,signal)
    last=Date.now()
    const query=new URLSearchParams(params).toString()
    const response=await fetch(url+'?'+query,{headers,signal:AbortSignal.any([signal??new AbortController().signal,AbortSignal.timeout(timeoutMs)])})
    if(!response.ok)throw Error('Eastmoney HTTP '+response.status)
    return response.json()
  }
  return {
    source:'Eastmoney',adjustment:'unadjusted',maxDays:3660,
    // Bars for a day are final once the market has closed that day.
    sameDay:true,
    configured:()=>typeof fetch==='function',
    supports:validBaoSymbol,
    async fetch({symbol,start,end},signal) {
      const data=await get(historyUrl,{
        secid:secid(symbol),klt:'101',fqt:'0',beg:compact(start),end:compact(end),
        fields1:'f1,f2,f3',fields2:'f51,f52,f53,f54,f55,f56',ut:'7eea3edcaed734bea9cbfc24409ed989',
      },signal)
      if(data?.data===null||data?.data?.klines?.length===0)return null
      if(data?.data?.code!==symbol.slice(0,6)||!Array.isArray(data.data.klines))throw Error('Unexpected Eastmoney reply')
      const bars=data.data.klines.map(parseKline)
      if(bars.some(bar=>!bar))throw Error('Unexpected Eastmoney row')
      return bars.filter(bar=>bar.date>=start&&bar.date<=end)
    },
    /** Today's (or the latest session's) bar for every listed SH/SZ stock, in one paged list. */
    async snapshot(signal) {
      const rows=[]
      let total
      for(let page=1;page<=maxPages;page++){
        const data=await get(listUrl,{
          pn:String(page),pz:String(pageSize),po:'1',np:'1',fltt:'2',invt:'2',fid:'f12',
          fs:marketFilter,fields:'f2,f5,f12,f13,f15,f16,f17,f124',ut:'bd1d9ddb04089700cf9c27f6f7426281',
        },signal)
        const diff=data?.data?.diff
        if(!Number.isSafeInteger(data?.data?.total)||!Array.isArray(diff))throw Error('Unexpected Eastmoney list')
        total??=data.data.total
        rows.push(...diff)
        if(!diff.length||rows.length>=total)break
      }
      // The session date comes from the quotes' own update time.
      const stamps=rows.map(row=>row?.f124).filter(n=>Number.isSafeInteger(n)&&n>0)
      if(!stamps.length)throw Error('Eastmoney list has no time')
      const latest=Math.max(...stamps)*1000
      const date=dayOf(latest)
      return {date,updatedAt:new Date(latest).toISOString(),listed:total??rows.length,
        items:rows.map(row=>parseQuote(row,date)).filter(Boolean)}
    },
  }
}

// ---- Research evidence: reported results, announcements and news ----------
// Same caveats as above: public pages' endpoints, no account, validated
// defensively, and anything unexpected becomes "not available".
const resultsUrl='https://datacenter-web.eastmoney.com/api/data/v1/get'
const noticesUrl='https://np-anotice-stock.eastmoney.com/api/security/ann'
const newsUrl='https://search-api-web.eastmoney.com/search/jsonp'
const dayPart=value=>typeof value==='string'&&/^\d{4}-\d\d-\d\d/.test(value)?value.slice(0,10):undefined
const plain=value=>typeof value==='string'?value.replace(/<[^>]*>/g,'').replace(/\s+/g,' ').trim():''
const number=value=>typeof value==='number'&&Number.isFinite(value)?value:undefined

/** Reported periodic results, newest first: only what was published by asOf. */
export function parseResults(data,asOf) {
  const rows=data?.result?.data
  if(data?.result===null)return []
  if(!Array.isArray(rows))throw Error('Unexpected Eastmoney results')
  return rows.flatMap(row=>{
    const period=dayPart(row?.REPORTDATE), published=dayPart(row?.NOTICE_DATE)??dayPart(row?.UPDATE_DATE)
    if(!period||!published||published>asOf)return []
    return [{period,published,name:plain(row.SECURITY_NAME_ABBR)||undefined,industry:plain(row.PUBLISHNAME)||undefined,
      revenue:number(row.TOTAL_OPERATE_INCOME),revenueYoY:number(row.YSTZ),profit:number(row.PARENT_NETPROFIT),
      profitYoY:number(row.SJLTZ),eps:number(row.BASIC_EPS),roe:number(row.WEIGHTAVG_ROE),grossMargin:number(row.XSMLL),
      bps:number(row.BPS),cashPerShare:number(row.MGJYXJJE)}]
  }).sort((a,b)=>b.period.localeCompare(a.period))
}

/** Announcements published on or before asOf, newest first. */
export function parseNotices(data,asOf) {
  const list=data?.data?.list
  if(data?.data===null)return []
  if(!Array.isArray(list))throw Error('Unexpected Eastmoney notices')
  return list.flatMap(item=>{
    const date=dayPart(item?.notice_date), title=plain(item?.title)
    if(!date||!title||date>asOf||typeof item.art_code!=='string')return []
    return [{id:item.art_code,date,title,kind:plain(item.columns?.[0]?.column_name)||undefined}]
  }).sort((a,b)=>b.date.localeCompare(a.date))
}

/** News search results (JSONP) on or before asOf, newest first. */
export function parseNews(text,asOf) {
  const start=typeof text==='string'?text.indexOf('('):-1, end=typeof text==='string'?text.lastIndexOf(')'):-1
  if(start<0||end<=start)throw Error('Unexpected Eastmoney news')
  const data=JSON.parse(text.slice(start+1,end))
  const rows=data?.result?.cmsArticleWebOld
  if(rows==null)return []
  if(!Array.isArray(rows))throw Error('Unexpected Eastmoney news')
  return rows.flatMap(row=>{
    const date=dayPart(row?.date), title=plain(row?.title)
    if(!date||!title||date>asOf||typeof row.code!=='string')return []
    return [{id:row.code,date,title,source:plain(row.mediaName)||undefined,text:plain(row.content)}]
  }).sort((a,b)=>b.date.localeCompare(a.date))
}

export function eastMoneyEvidence({fetch=globalThis.fetch,minGapMs=300,timeoutMs=15_000}={}) {
  let last=0
  async function get(url,params,signal,{text=false,referer}={}) {
    const wait=last+minGapMs-Date.now()
    if(wait>0)await sleep(wait,signal)
    last=Date.now()
    const response=await fetch(url+'?'+new URLSearchParams(params).toString(),{
      headers:{...headers,...(referer?{Referer:referer}:{})},
      signal:AbortSignal.any([signal??new AbortController().signal,AbortSignal.timeout(timeoutMs)])})
    if(!response.ok)throw Error('Eastmoney HTTP '+response.status)
    return text?response.text():response.json()
  }
  return {
    source:'Eastmoney',
    configured:()=>typeof fetch==='function',
    supports:validBaoSymbol,
    async results({symbol,asOf},signal) {
      return parseResults(await get(resultsUrl,{
        sortColumns:'REPORTDATE',sortTypes:'-1',pageSize:'12',pageNumber:'1',
        reportName:'RPT_LICO_FN_CPD',columns:'ALL',filter:'(SECURITY_CODE="'+symbol.slice(0,6)+'")',
      },signal),asOf)
    },
    async notices({symbol,asOf,days=90},signal) {
      const begin=new Date(Date.parse(asOf)-days*86_400_000).toISOString().slice(0,10)
      return parseNotices(await get(noticesUrl,{
        sr:'-1',page_size:'30',page_index:'1',ann_type:'A',client_source:'web',f_node:'0',s_node:'0',
        stock_list:symbol.slice(0,6),begin_time:begin,end_time:asOf,
      },signal),asOf)
    },
    async news({symbol,asOf},signal) {
      const callback='jQuery_ta'
      const param={uid:'',keyword:symbol.slice(0,6),type:['cmsArticleWebOld'],client:'web',clientType:'web',clientVersion:'curr',
        param:{cmsArticleWebOld:{searchScope:'default',sort:'time',pageIndex:1,pageSize:20,preTag:'',postTag:''}}}
      return parseNews(await get(newsUrl,{cb:callback,param:JSON.stringify(param)},signal,
        {text:true,referer:'https://so.eastmoney.com/'}),asOf)
    },
    /** Code and short name of every listed SH/SZ stock, for matching names in questions. */
    async stocks(signal) {
      const rows=[]
      let total
      for(let page=1;page<=maxPages;page++){
        const data=await get(listUrl,{pn:String(page),pz:String(pageSize),po:'1',np:'1',fltt:'2',invt:'2',fid:'f12',
          fs:marketFilter,fields:'f12,f13,f14',ut:'bd1d9ddb04089700cf9c27f6f7426281'},signal)
        const diff=data?.data?.diff
        if(!Number.isSafeInteger(data?.data?.total)||!Array.isArray(diff))throw Error('Unexpected Eastmoney list')
        total??=data.data.total
        rows.push(...diff)
        if(!diff.length||rows.length>=total)break
      }
      return rows.flatMap(row=>{
        const symbol=typeof row?.f12==='string'?row.f12+(row.f13===1?'.SH':row.f13===0?'.SZ':''):''
        const name=plain(row?.f14)
        return validBaoSymbol(symbol)&&name&&name.length<=20?[{symbol,name}]:[]
      })
    },
  }
}
