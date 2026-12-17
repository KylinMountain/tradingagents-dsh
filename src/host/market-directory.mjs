import {createHash,randomUUID} from 'node:crypto'
import {constants} from 'node:fs'
import {lstat,mkdir,open,opendir,readdir,realpath,rename,rm} from 'node:fs/promises'
import {isAbsolute,join,resolve,sep} from 'node:path'
import {standardClose} from './daily-sync.mjs'

const maxBytes=32_000_000
const metaBytes=1024
const maxSymbols=8000
const previewMaxEntries=65_536, previewMaxCandidates=64, previewMaxBytes=2*(maxBytes+metaBytes)
const safeChoice=/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/
const symbolRE=/^(?:60[0135]\d{3}|688\d{3})\.SH$|^(?:00[0123]\d{3}|30[01]\d{3})\.SZ$/
const fileRE=/^market-(\d{4}-\d{2}-\d{2})\.json$/
const storedRE=/^market-(\d{4}-\d{2}-\d{2})-(all|single-(\d{6}\.(?:SH|SZ)))(-[a-f0-9]{64})?\.ndjson$/
const error=code=>({ok:false,code})
const configuredPath=value=>typeof value==='string'&&isAbsolute(value)
const exact=(value,keys)=>!!value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).sort().join()===keys
const day=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&
  Number.isFinite(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value
const shanghaiToday=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).format()
const validSelection=value=>value===undefined||typeof value==='string'&&safeChoice.test(value)

async function ordinaryDirectory(path){
  if(!(await lstat(path)).isDirectory())throw Error('directory unavailable')
  return realpath(path)
}

async function selectedDirectory(root,selection){
  const base=await ordinaryDirectory(root)
  if(selection===undefined)return base
  const child=join(base,selection)
  if(await ordinaryDirectory(child)!==child)throw Error('directory unavailable')
  return child
}

async function readBytes(path,limit,{prefix=false,charge}={}){
  const file=await open(path,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK)
  try{
    const stat=await file.stat()
    if(!stat.isFile()||(!prefix&&stat.size>limit))throw Error('file unavailable')
    const capacity=Math.min(prefix?limit:limit+1,stat.size+1)
    if(charge&&!charge(capacity))throw Error('market preview read budget exhausted')
    const bytes=Buffer.alloc(capacity)
    let used=0
    while(used<bytes.length){
      const {bytesRead}=await file.read(bytes,used,bytes.length-used,used)
      if(!bytesRead)break
      used+=bytesRead
    }
    if(!prefix&&used>limit)throw Error('file unavailable')
    const newline=prefix?bytes.subarray(0,used).indexOf(0x0a):-1
    return new TextDecoder('utf-8',{fatal:true}).decode(bytes.subarray(0,newline<0?used:newline+1))
  } finally{await file.close()}
}

function normalize(value,asOf){
  if(!exact(value,'asOf,items')||value.asOf!==asOf||!Array.isArray(value.items)||
    value.items.length<1||value.items.length>maxSymbols)return null
  const items=[], seen=new Set()
  for(const entry of value.items){
    if(!exact(entry,'chart,symbol')||typeof entry.symbol!=='string'||!symbolRE.test(entry.symbol)||seen.has(entry.symbol))return null
    seen.add(entry.symbol)
    const {symbol,chart}=entry
    if(!exact(chart,'adjustment,asOf,bars,source,symbol')||chart.symbol!==symbol||chart.asOf!==asOf||
      chart.adjustment!=='unadjusted'||typeof chart.source!=='string'||!chart.source.trim()||chart.source.length>120||
      !Array.isArray(chart.bars)||chart.bars.length<1||chart.bars.length>300)return null
    const bars=[]
    for(const bar of chart.bars){
      if(!exact(bar,'close,date,high,low,open,volume')||!day(bar.date)||bar.date>asOf||
        (bars.length&&bar.date<=bars.at(-1).date)||![bar.open,bar.high,bar.low,bar.close].every(Number.isFinite)||
        bar.low<=0||bar.low>Math.min(bar.open,bar.close)||bar.high<Math.max(bar.open,bar.close)||
        !Number.isSafeInteger(bar.volume)||bar.volume<0)return null
      const {date,open,high,low,close,volume}=bar
      bars.push({date,open,high,low,close,volume})
    }
    items.push({symbol,chart:{symbol,asOf,source:chart.source.trim(),adjustment:'unadjusted',bars}})
  }
  return items.sort((a,b)=>a.symbol.localeCompare(b.symbol,'en'))
}

async function metadataAt(path){
  const raw=await readBytes(path,metaBytes,{prefix:true})
  const i=raw.indexOf('\n')
  if(i<0)throw Error('invalid market snapshot')
  const {asOf,scope,symbol,source,coverage,symbolCount,version,syncedAt}=JSON.parse(raw.slice(0,i))
  if(!day(asOf)||!['single','all'].includes(scope)||
    (scope==='single'?(typeof symbol!=='string'||!symbolRE.test(symbol)):symbol!==undefined)||
    source!=='authorized-directory'||coverage!=='not-verified'||
    !Number.isSafeInteger(symbolCount)||symbolCount<1||symbolCount>maxSymbols||
    typeof version!=='string'||!/^market-[a-f0-9]{64}$/.test(version)||
    typeof syncedAt!=='string'||!Number.isFinite(Date.parse(syncedAt))||
    new Date(syncedAt).toISOString()!==syncedAt)throw Error('invalid market snapshot')
  return {asOf,scope,...(symbol?{symbol}:{}),source,coverage,symbolCount,version,syncedAt}
}

const selectionSuffix=selection=>selection===undefined?'':'-'+createHash('sha256').update(selection).digest('hex')
function snapshotPath(destination,asOf,scope,selection,symbol){
  return join(destination,`market-${asOf}-${scope}${symbol?'-'+symbol:''}${selectionSuffix(selection)}.ndjson`)
}

async function readChart(path,asOf,scope,symbol,charge){
  try{
    // Validate the exact selected receipt; the research-only caller can
    // separately bound a search through earlier accepted receipts.
    const raw=await readBytes(path,maxBytes+metaBytes,{charge})
    const split=raw.indexOf('\n')
    if(split<0)return null
    const header=JSON.parse(raw.slice(0,split)), frozen=raw.slice(split+1)
    const digest='market-'+createHash('sha256').update(frozen).digest('hex')
    if(header.version!==digest||header.asOf!==asOf||header.scope!==scope||
      header.symbol!==(scope==='single'?symbol:undefined)||
      typeof header.syncedAt!=='string'||!Number.isFinite(Date.parse(header.syncedAt)))return null
    const payload=JSON.parse(frozen)
    if(payload.asOf!==asOf||payload.scope!==scope||!Array.isArray(payload.items)||
      payload.symbol!==(scope==='single'?symbol:undefined))return null
    const entry=payload.items.find(item=>item?.symbol===symbol)
    if(!entry)return null
    const verified=normalize({asOf,items:[entry]},asOf)
    return verified?{chart:verified[0].chart,time:Date.parse(header.syncedAt)}:null
  }catch{return null}
}

export function marketDirectoryPort({marketSourceDirectory,marketDirectory,receiptDirectory}={}){
  const defaultPath=name=>configuredPath(receiptDirectory)?join(receiptDirectory,'data',name):undefined
  const root=marketSourceDirectory===undefined?defaultPath('market-source'):marketSourceDirectory
  const store=marketDirectory===undefined?defaultPath('market-snapshots'):marketDirectory
  const configured=()=>configuredPath(root)&&configuredPath(store)&&resolve(root)!==resolve(store)
  let busy=false
  return {
    configured,
    async choices(){
      if(!configured())return []
      try{
        const entries=await readdir(await ordinaryDirectory(root),{withFileTypes:true})
        return entries.filter(e=>e.isDirectory()&&safeChoice.test(e.name)).map(e=>e.name).sort().slice(0,100)
      }catch{return []}
    },
    async list(selection,{strict=false}={}){
      try{
        if(!configured()||!validSelection(selection))throw Error()
        const entries=await readdir(await selectedDirectory(root,selection),{withFileTypes:true})
        return entries.flatMap(e=>{
          const asOf=e.isFile()&&fileRE.exec(e.name)?.[1]
          return asOf&&day(asOf)&&asOf<=shanghaiToday()?[{asOf,basename:e.name}]:[]
        }).sort((a,b)=>b.asOf.localeCompare(a.asOf)).slice(0,366)
      }catch{
        if(strict)throw Error('Market directory unavailable')
        return []
      }
    },
    async chart({asOf,symbol}={},selection){
      if(!configured()||!day(asOf)||asOf>shanghaiToday()||
        typeof symbol!=='string'||!symbolRE.test(symbol)||!validSelection(selection))return null
      let destination
      try{destination=await ordinaryDirectory(store)}catch{return null}
      const records=await Promise.all([
        readChart(snapshotPath(destination,asOf,'single',selection,symbol),asOf,'single',symbol),
        readChart(snapshotPath(destination,asOf,'all',selection),asOf,'all',symbol),
      ])
      const [single,all]=records
      return (single&&(!all||single.time>=all.time)?single:all)?.chart??null
    },
    async recentChart({asOf,symbol}={},selection){
      if(!configured()||!day(asOf)||asOf>shanghaiToday()||
        typeof symbol!=='string'||!symbolRE.test(symbol)||!validSelection(selection))return null
      const suffix=selectionSuffix(selection)
      try{
        const destination=await ordinaryDirectory(store)
        const candidates=[]
        let seen=0
        for await(const entry of await opendir(destination)){
          if(++seen>previewMaxEntries)return null
          if(!entry.isFile())continue
          const info=storedRE.exec(entry.name)
          if(!info)continue
          const [,date,kind,ticker,dirSuffix='']=info
          if(dirSuffix!==suffix||ticker&&ticker!==symbol||date>asOf||!day(date))continue
          candidates.push({date,scope:kind==='all'?'all':'single',name:entry.name})
        }
        candidates.sort((a,b)=>b.date.localeCompare(a.date)||a.scope.localeCompare(b.scope))
        let budget=previewMaxBytes, exhausted=false, best=null
        const charge=bytes=>{
          if(bytes>budget){exhausted=true;return false}
          budget-=bytes;return true
        }
        for(const candidate of candidates.slice(0,previewMaxCandidates)){
          if(best&&candidate.date<best.lastDate)break
          const record=await readChart(join(destination,candidate.name),candidate.date,candidate.scope,symbol,charge)
          if(exhausted)break
          if(!record)continue
          const lastDate=record.chart.bars.at(-1).date
          // A file accepted during the session is not proof of a closed bar,
          // even when a later read happens after today's auction.
          if(record.time<standardClose(lastDate))continue
          if(!best||lastDate>best.lastDate||lastDate===best.lastDate&&
            (candidate.date>best.chart.asOf||candidate.date===best.chart.asOf&&record.time>best.time))
            best={...record,lastDate}
        }
        return best?.chart??null
      }catch{return null}
    },
    async view(selection){
      if(!configured())return {configured:false,latest:null}
      if(!validSelection(selection))return {configured:true,latest:null,code:'MARKET_INVALID_INPUT'}
      const suffix=selectionSuffix(selection)
      try{
        const directory=await ordinaryDirectory(store)
        const entries=await readdir(directory,{withFileTypes:true})
        let latest=null
        for(const e of entries){
          if(!e.isFile()||!storedRE.test(e.name))continue
          const savedSuffix=/-[a-f0-9]{64}(?=\.ndjson$)/.exec(e.name)?.[0]??''
          if(savedSuffix!==suffix)continue
          const current=await metadataAt(join(directory,e.name))
          if(!latest||current.asOf>latest.asOf||
            current.asOf===latest.asOf&&current.syncedAt>latest.syncedAt)latest=current
        }
        return {configured:true,latest}
      }catch(e){return {configured:true,latest:null,...(e.code==='ENOENT'?{}:{code:'MARKET_STORE_UNAVAILABLE'})}}
    },
    async sync({asOf,scope,selection,symbol}={},signal){
      if(!configured())return error('MARKET_NOT_CONFIGURED')
      if(!day(asOf)||asOf>shanghaiToday()||!validSelection(selection)||
        (scope==='single'?(typeof symbol!=='string'||!symbolRE.test(symbol)):scope!=='all'||symbol!==undefined))
        return error('MARKET_INVALID_INPUT')
      if(signal?.aborted)return error('MARKET_CANCELLED')
      if(busy)return error('MARKET_BUSY')
      busy=true
      let tmp
      try{
        let raw
        try{
          const directory=await selectedDirectory(root,selection)
          raw=await readBytes(join(directory,`market-${asOf}.json`),maxBytes)
        }catch{return error('MARKET_SOURCE_UNAVAILABLE')}
        if(signal?.aborted)return error('MARKET_CANCELLED')
        let items
        try{items=normalize(JSON.parse(raw),asOf)}catch{}
        if(!items)return error('MARKET_INVALID_PACKET')
        if(scope==='single'){
          items=items.filter(item=>item.symbol===symbol)
          if(!items.length)return error('MARKET_NO_SYMBOL')
        }
        const frozen=JSON.stringify({asOf,scope,...(symbol?{symbol}:{}),items})
        if(Buffer.byteLength(frozen)>maxBytes)return error('MARKET_INVALID_PACKET')
        const version='market-'+createHash('sha256').update(frozen).digest('hex')
        await mkdir(store,{recursive:true,mode:0o700})
        const destination=await ordinaryDirectory(store)
        const source=await ordinaryDirectory(root)
        if(destination===source||destination.startsWith(source+sep))return error('MARKET_STORE_UNAVAILABLE')
        const file=snapshotPath(destination,asOf,scope,selection,symbol)
        try{
          const previous=await metadataAt(file)
          if(previous.version===version)return {ok:true,metadata:previous,same:true}
        }catch(e){if(e.code!=='ENOENT')return error('MARKET_STORE_UNAVAILABLE')}
        if(signal?.aborted)return error('MARKET_CANCELLED')
        const metadata={asOf,scope,...(symbol?{symbol}:{}),source:'authorized-directory',coverage:'not-verified',
          symbolCount:items.length,version,syncedAt:new Date().toISOString()}
        tmp=join(destination,`market-${randomUUID()}.tmp`)
        const output=await open(tmp,'wx',0o600)
        try{
          await output.writeFile(JSON.stringify(metadata)+'\n'+frozen)
          await output.sync()
        }finally{await output.close()}
        if(signal?.aborted)return error('MARKET_CANCELLED')
        await rename(tmp,file)
        tmp=undefined
        return {ok:true,metadata}
      }catch{return error('MARKET_STORE_UNAVAILABLE')}
      finally{
        if(tmp)await rm(tmp,{force:true}).catch(()=>{})
        busy=false
      }
    },
  }
}
