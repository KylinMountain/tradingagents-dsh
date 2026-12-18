import { randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises'
import { isAbsolute, join } from 'node:path'
import { dayOf, daysBetween, shiftDay, validBaoSymbol, validDay } from './market-days.mjs'

// Read-through cache of daily bars, one file per symbol and source.
//
// A provider is any object with
//   source       short label stored with every bar, e.g. 'BaoStock'
//   adjustment   'unadjusted' | 'qfq' | 'hfq'
//   maxDays      calendar days one request may span
//   configured() whether it can be called now
//   supports(symbol)
//   fetch({symbol,start,end},signal) -> bars | null (no trading day in range)
//   sameDay      optional: today's bar is final once the market has closed
//   snapshot(signal) optional: {date,items:[{symbol,bar}]} for the whole market
// Bars are {date,open,high,low,close,volume} in date order.
//
// Rules: only closed days are cached (before today in Shanghai, or today after
// 16:00 for a sameDay provider), only
// the missing part of a range is requested, and the last few days are not
// marked covered until a bar for them arrives, so a late provider update is
// picked up on the next read.
const recentDays=3
const maxBarsPerFile=5000

// 16:00 leaves room after the 15:00 close and STAR after-hours trading.
const sameDayAfter=16*60
export function closedThrough(now,{sameDay=false}={}) {
  const today=dayOf(now)
  if(sameDay){
    const [h,m]=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Shanghai',hour:'2-digit',minute:'2-digit',hourCycle:'h23'})
      .format(new Date(now)).split(':').map(Number)
    if(h*60+m>=sameDayAfter)return today
  }
  return shiftDay(today,-1)
}

export function validBars(bars,{start,end}) {
  if(!Array.isArray(bars))return false
  let previous=''
  for(const bar of bars){
    if(!bar||typeof bar!=='object'||Object.keys(bar).sort().join()!=='close,date,high,low,open,volume')return false
    const {date,open,high,low,close,volume}=bar
    if(!validDay(date)||date<start||date>end||date<=previous||
      ![open,high,low,close].every(Number.isFinite)||!Number.isSafeInteger(volume)||volume<0||
      low<=0||low>Math.min(open,close)||high<Math.max(open,close))return false
    previous=date
  }
  return true
}

// Covered ranges as sorted, merged [start,end] day pairs.
function merge(ranges) {
  const sorted=ranges.filter(([a,b])=>a<=b).sort(([a],[b])=>a.localeCompare(b))
  const out=[]
  for(const [a,b] of sorted){
    const last=out.at(-1)
    if(last&&a<=shiftDay(last[1],1)){if(b>last[1])last[1]=b}
    else out.push([a,b])
  }
  return out
}
export function missingRanges(covered,start,end) {
  const gaps=[]
  let cursor=start
  for(const [a,b] of merge(covered)){
    if(b<cursor)continue
    if(a>end)break
    if(a>cursor)gaps.push([cursor,shiftDay(a,-1)])
    cursor=shiftDay(b,1)
    if(cursor>end)return gaps
  }
  if(cursor<=end)gaps.push([cursor,end])
  return gaps
}
function chunks([start,end],maxDays) {
  const out=[]
  for(let a=start;a<=end;){
    const b=daysBetween(a,end)>=maxDays?shiftDay(a,maxDays-1):end
    out.push([a,b]);a=shiftDay(b,1)
  }
  return out
}

export function barCache({directory,provider,clock=Date.now}={}) {
  const usable=typeof directory==='string'&&isAbsolute(directory)
  const slug=typeof provider?.source==='string'?provider.source.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,''):''
  const folder=usable&&slug?join(directory,slug):undefined
  let tail=Promise.resolve()
  const fileFor=symbol=>join(folder,symbol+'.json')
  async function load(symbol) {
    try{
      const value=JSON.parse(await readFile(fileFor(symbol),'utf8'))
      // A file from another source or with damaged rows is ignored, not trusted.
      if(value?.version!==1||value.symbol!==symbol||value.source!==provider.source||
        value.adjustment!==provider.adjustment||!Array.isArray(value.covered)||
        !value.covered.every(range=>Array.isArray(range)&&range.length===2&&range.every(validDay)&&range[0]<=range[1])||
        !validBars(value.bars,{start:'0000-01-01',end:'9999-12-31'}))return blank(symbol)
      return value
    }catch{return blank(symbol)}
  }
  const blank=symbol=>({version:1,symbol,source:provider.source,adjustment:provider.adjustment,covered:[],bars:[]})
  async function save(value) {
    await mkdir(folder,{recursive:true,mode:0o700})
    const final=fileFor(value.symbol), temp=final+'.'+randomUUID()+'.tmp'
    try{
      await writeFile(temp,JSON.stringify(value),{flag:'wx',mode:0o600,flush:true})
      await rename(temp,final)
    }finally{await unlink(temp).catch(()=>{})}
  }
  const canSnapshot=()=>!!folder&&!!provider?.configured()&&typeof provider.snapshot==='function'
  const closed=()=>closedThrough(clock(),{sameDay:!!provider?.sameDay})
  function queue(work) {
    const task=tail.then(work)
    tail=task.catch(()=>{})
    return task
  }
  async function fill(symbol,start,end,signal) {
    const cached=await load(symbol)
    let complete=true,fetched=0
    if(provider.configured()&&provider.supports(symbol)){
      const recentFrom=shiftDay(closed(),-(recentDays-1))
      for(const gap of missingRanges(cached.covered,start,end)){
        for(const [a,b] of chunks(gap,provider.maxDays)){
          if(signal?.aborted){complete=false;break}
          let bars
          try{bars=await provider.fetch({symbol,start:a,end:b},signal)}
          catch{complete=false;break}
          bars??=[]
          if(!validBars(bars,{start:a,end:b})){complete=false;break}
          const known=new Set(cached.bars.map(bar=>bar.date))
          const added=bars.filter(bar=>!known.has(bar.date))
          fetched+=added.length
          cached.bars=[...cached.bars,...added]
            .sort((x,y)=>x.date.localeCompare(y.date)).slice(-maxBarsPerFile)
          // A recent day without a bar may just not be published yet.
          const coveredTo=b<recentFrom?b:bars.at(-1)?.date
          if(coveredTo&&coveredTo>=a)cached.covered=merge([...cached.covered,[a,coveredTo]])
          await save(cached)
        }
        if(!complete)break
      }
    }
    const remaining=missingRanges(cached.covered,start,end)
    return {source:provider.source,adjustment:provider.adjustment,fetched,
      bars:cached.bars.filter(bar=>bar.date>=start&&bar.date<=end),complete:complete&&!remaining.length}
  }
  async function put(symbol,bar) {
    const cached=await load(symbol)
    if(!cached.bars.some(row=>row.date===bar.date)){
      cached.bars=[...cached.bars,bar].sort((x,y)=>x.date.localeCompare(y.date)).slice(-maxBarsPerFile)
    }
    cached.covered=merge([...cached.covered,[bar.date,bar.date]])
    await save(cached)
  }
  return {
    configured:()=>!!folder&&!!provider?.configured(),
    source:folder?provider.source:null,
    /** Whether the provider can list the whole market in one go. */
    canSnapshot,
    /** Cached bars in [start,end], fetching only the missing closed days first. */
    read({symbol,start,end},signal) {
      if(!folder||!validDay(start)||!validDay(end)||start>end)return Promise.resolve(null)
      const last=closed()
      const through=end<last?end:last
      if(start>through)return Promise.resolve({source:provider.source,adjustment:provider.adjustment,fetched:0,bars:[],complete:true})
      // One reader at a time: the provider allows one session, and each file
      // is read, extended and replaced as a unit.
      return queue(()=>fill(symbol,start,through,signal))
    },
    /**
     * Pull the whole market's latest session in one paged list and add that
     * day to every symbol's file. Only a closed day is stored. Symbols are
     * written in small batches so on-demand reads are never held up for long,
     * and one bad symbol does not stop the others.
     */
    async syncMarket(signal) {
      if(!canSnapshot())return {ok:false,code:'MARKET_SYNC_UNAVAILABLE'}
      let snap
      try{snap=await provider.snapshot(signal)}catch{return {ok:false,code:'MARKET_SOURCE_UNAVAILABLE'}}
      if(!validDay(snap?.date)||!Array.isArray(snap.items))return {ok:false,code:'MARKET_SOURCE_UNAVAILABLE'}
      if(snap.date>closed())return {ok:false,code:'MARKET_NOT_CLOSED',date:snap.date}
      let saved=0,skipped=0,failed=0
      const items=snap.items
      for(let i=0;i<items.length;i+=50){
        if(signal?.aborted)break
        const batch=items.slice(i,i+50)
        await queue(async()=>{
          for(const item of batch){
            if(!provider.supports(item?.symbol)||!validBars([item.bar],{start:snap.date,end:snap.date})){skipped++;continue}
            try{await put(item.symbol,item.bar);saved++}catch{failed++}
          }
        })
      }
      return {ok:true,date:snap.date,listed:snap.listed??items.length,saved,skipped,failed,complete:!signal?.aborted}
    },
  }
}

/** The bundled BaoStock runner, exposed as a provider. */
export function baoStockProvider(port) {
  return {
    source:'BaoStock',adjustment:'unadjusted',maxDays:300,
    configured:()=>!!port?.configured(),
    supports:validBaoSymbol,
    fetch:({symbol,start,end},signal)=>port.fetch({symbol,start,asOf:end},signal),
  }
}
