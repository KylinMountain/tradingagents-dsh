import { createHash, randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises'
import { isAbsolute, join } from 'node:path'
import { dayOf, validBaoSymbol, validDay } from './market-days.mjs'

// TradingAgents cloud data service. The contract (docs/cloud-api.md) mirrors
// Tushare's field names so the service can cache Tushare and answer as is.
// Without signing in the service grants a small free quota per device. A
// paid plan belongs to an email account: signing in on a device with an
// emailed code lets that device use it, and signing in again restores it
// on a new device. It is the default and only automatic source: when it cannot
// answer, the study says why. Nothing switches to another source by itself.

/** Set to the service address once it is live; the cloud then becomes the default source. */
export const defaultCloudUrl=undefined
export const cloudSource='TradingAgents Cloud'

const loopback=/^(?:localhost|127\.0\.0\.1|\[::1\])$/
export function cloudUrl(config) {
  const raw=config?.cloudUrl??defaultCloudUrl
  if(typeof raw!=='string')return undefined
  let url
  try{url=new URL(raw)}catch{return undefined}
  // HTTPS only, except a local test service.
  if(url.username||url.password||url.search||url.hash)return undefined
  if(url.protocol!=='https:'&&!(url.protocol==='http:'&&loopback.test(url.hostname)))return undefined
  return url.href.replace(/\/+$/,'')
}

const compact=day=>day.replaceAll('-','')
const dashed=value=>typeof value==='string'&&/^\d{8}$/.test(value)?value.slice(0,4)+'-'+value.slice(4,6)+'-'+value.slice(6):undefined
const num=value=>typeof value==='number'&&Number.isFinite(value)?value:undefined
const plain=value=>typeof value==='string'?value.replace(/<[^>]*>/g,'').replace(/\s+/g,' ').trim():''
const shortHash=value=>createHash('sha256').update(String(value)).digest('hex').slice(0,24)

/** Tushare-style {fields,items} rows as objects; anything else is refused. */
export function tableRows(body) {
  if(typeof body?.code==='number'&&body.code!==0)throw Object.assign(Error('Cloud refused'),{code:'CLOUD_UNAVAILABLE'})
  const data=body?.data
  if(!Array.isArray(data?.fields)||!Array.isArray(data?.items)||!data.fields.every(f=>typeof f==='string'))
    throw Object.assign(Error('Unexpected cloud reply'),{code:'CLOUD_UNAVAILABLE'})
  return data.items.filter(Array.isArray).map(item=>Object.fromEntries(data.fields.map((f,i)=>[f,item[i]])))
}
/** A Tushare daily row as a bar: vol is in lots of 100 shares. */
export function dailyBar(row) {
  const date=dashed(row?.trade_date)
  const bar={date,open:num(row?.open),high:num(row?.high),low:num(row?.low),close:num(row?.close),
    volume:Number.isFinite(row?.vol)&&row.vol>=0?Math.round(row.vol*100):undefined}
  return date&&[bar.open,bar.high,bar.low,bar.close].every(v=>v!==undefined)&&Number.isSafeInteger(bar.volume)?bar:null
}

const keyPattern=/^[A-Za-z0-9_-]{16,128}$/
export const validKey=value=>typeof value==='string'&&keyPattern.test(value)
export const validEmail=value=>typeof value==='string'&&value.length<=254&&/^[^\s@<>"]{1,64}@[^\s@<>"]+\.[A-Za-z]{2,}$/.test(value)
export const validCode=value=>typeof value==='string'&&/^\d{6}$/.test(value)
const normalEmail=value=>typeof value==='string'?value.trim().toLowerCase():value
// The service's sign-in refusals, as ours. None of them is a data outage.
const signInCodes={EMAIL_INVALID:'CLOUD_EMAIL_INVALID',CODE_INVALID:'CLOUD_CODE_INVALID',CODE_EXPIRED:'CLOUD_CODE_EXPIRED',RATE_LIMITED:'CLOUD_RATE_LIMITED'}

/**
 * One client per host. The device id is made on first use and kept in the
 * private data directory; the anonymous free quota is counted against it.
 * After the owner signs in, the session token (kept beside it, never shown)
 * is sent instead and the account's plan applies. An operator's cloudKey is
 * used only when nobody is signed in.
 */
export function cloudClient({url,key,directory,fetch=globalThis.fetch,clock=Date.now,timeoutMs=20_000,cooldownMs=10*60_000}={}) {
  const usable=typeof directory==='string'&&isAbsolute(directory)
  let device,session,sessionLoaded=false,account,status=url?{state:'unused'}:{state:'error',code:'CLOUD_NOT_CONFIGURED'}
  async function readJson(name) {
    if(!usable)return undefined
    try{return JSON.parse(await readFile(join(directory,name),'utf8'))}catch{return undefined}
  }
  async function writeJson(name,value) {
    if(!usable)return
    await mkdir(directory,{recursive:true,mode:0o700})
    const path=join(directory,name), temp=path+'.'+randomUUID()+'.tmp'
    try{
      await writeFile(temp,JSON.stringify(value),{flag:'wx',mode:0o600})
      await rename(temp,path)
    }finally{await unlink(temp).catch(()=>{})}
  }
  async function deviceId() {
    if(device)return device
    const saved=await readJson('cloud-device.json')
    if(typeof saved?.deviceId==='string'&&/^[0-9a-f-]{36}$/.test(saved.deviceId))return device=saved.deviceId
    device=randomUUID()
    await writeJson('cloud-device.json',{deviceId:device}).catch(()=>{})
    return device
  }
  async function loadSession() {
    if(!sessionLoaded){
      const saved=await readJson('cloud-session.json')
      session=validKey(saved?.token)&&validEmail(saved?.email)?{token:saved.token,email:saved.email}:undefined
      sessionLoaded=true
    }
    return session
  }
  async function currentKey() {
    return (await loadSession())?.token??(validKey(key)?key:undefined)
  }
  function fail(code,extra={}) {
    status={state:'error',code,at:new Date(clock()).toISOString(),...extra}
    return Object.assign(Error(code),{code})
  }
  const resting=()=>(status.code==='CLOUD_QUOTA_EXHAUSTED'||status.code==='CLOUD_AUTH_FAILED')&&clock()-Date.parse(status.at)<cooldownMs
  /** One call: the service's error codes become ours; quota headers are kept. */
  async function call(method,path,{params={},json,bearer,signal,rest=true,signIn=false}={}) {
    if(!url)throw Object.assign(Error('CLOUD_NOT_CONFIGURED'),{code:'CLOUD_NOT_CONFIGURED'})
    // After a refused key or a spent quota, do not ask again for a while.
    if(rest&&resting())throw Object.assign(Error(status.code),{code:status.code})
    const auth=bearer===undefined?await currentKey():bearer
    let response
    try{
      const query=new URLSearchParams(params).toString()
      response=await fetch(url+path+(query?'?'+query:''),{method,
        headers:{Accept:'application/json','X-TA-Device':await deviceId(),...(auth?{Authorization:'Bearer '+auth}:{}),
          ...(json?{'Content-Type':'application/json'}:{})},
        ...(json?{body:JSON.stringify(json)}:{}),
        signal:AbortSignal.any([signal??new AbortController().signal,AbortSignal.timeout(timeoutMs)])})
    }catch{throw signIn?Object.assign(Error('CLOUD_UNAVAILABLE'),{code:'CLOUD_UNAVAILABLE'}):fail('CLOUD_UNAVAILABLE')}
    const body=await response.json().catch(()=>null)
    // A wrong or late code says nothing about the data service.
    if(signIn){
      if(!response.ok||body?.code!==0)
        throw Object.assign(Error('Sign-in refused'),{code:Object.hasOwn(signInCodes,body?.code)?signInCodes[body.code]:'CLOUD_UNAVAILABLE'})
      return {body}
    }
    const quota={}
    for(const [name,field] of [['x-ta-quota-limit','limit'],['x-ta-quota-remaining','remaining']]){
      const value=Number(response.headers.get(name))
      if(response.headers.has(name)&&Number.isSafeInteger(value)&&value>=0)quota[field]=value
    }
    if(response.status===403&&body?.code==='PLAN_REQUIRED')throw fail('CLOUD_PLAN_REQUIRED',quota)
    if(response.status===401||response.status===403)throw fail('CLOUD_AUTH_FAILED')
    if(response.status===429&&body?.code==='QUOTA_EXHAUSTED')
      throw fail('CLOUD_QUOTA_EXHAUSTED',{...quota,...(typeof body?.reset_at==='string'?{resetAt:body.reset_at}:{})})
    const ok=()=>{status={state:'ok',at:new Date(clock()).toISOString(),...quota}}
    // No data for this symbol or window is an answer, not a failure.
    if(response.status===404&&body?.code==='NO_DATA'){ok();return {noData:true}}
    if(!response.ok||typeof body?.code==='number'&&body.code!==0)throw fail('CLOUD_UNAVAILABLE')
    ok()
    return {body}
  }
  const plan=data=>{
    const n=v=>Number.isSafeInteger(v)&&v>=0?v:undefined
    return {plan:typeof data?.plan==='string'&&/^[a-z0-9_-]{1,40}$/.test(data.plan)?data.plan:undefined,
      limit:n(data?.limit),remaining:n(data?.remaining),
      resetAt:typeof data?.reset_at==='string'&&Number.isFinite(Date.parse(data.reset_at))?data.reset_at:undefined,
      expiresAt:typeof data?.expires_at==='string'&&Number.isFinite(Date.parse(data.expires_at))?data.expires_at:undefined}
  }
  return {
    configured:()=>!!url&&typeof fetch==='function',
    /** Whether an account or an operator key is in use rather than the free device quota. */
    get keyed(){return sessionLoaded?!!(session??validKey(key)):validKey(key)},
    get email(){return session?.email},
    async signedIn(){return !!(await loadSession())},
    status:()=>status,
    account:()=>account,
    async get(path,params,signal) {
      const result=await call('GET',path,{params,signal})
      if(result.noData)return []
      try{return tableRows(result.body)}catch{throw fail('CLOUD_UNAVAILABLE')}
    },
    /** Current plan and what is left today, for the owner. */
    async refreshAccount(signal) {
      const result=await call('GET','/v1/account',{signal,rest:false})
      account={...plan(result.body?.data),at:new Date(clock()).toISOString()}
      return account
    },
    /** Ask the service to email a six-digit sign-in code. Nothing is kept here. */
    async sendCode(email,signal) {
      email=normalEmail(email)
      if(!validEmail(email))throw Object.assign(Error('CLOUD_EMAIL_INVALID'),{code:'CLOUD_EMAIL_INVALID'})
      await call('POST','/v1/auth/code',{json:{email},bearer:'',signal,rest:false,signIn:true})
    },
    /** Trade the emailed code for a session on this device, then keep it. */
    async login(email,code,signal) {
      email=normalEmail(email)
      if(!validEmail(email))throw Object.assign(Error('CLOUD_EMAIL_INVALID'),{code:'CLOUD_EMAIL_INVALID'})
      if(!validCode(code))throw Object.assign(Error('CLOUD_CODE_INVALID'),{code:'CLOUD_CODE_INVALID'})
      const result=await call('POST','/v1/auth/login',{json:{email,code},bearer:'',signal,rest:false,signIn:true})
      const data=result.body?.data
      if(!validKey(data?.token))throw Object.assign(Error('Unexpected sign-in reply'),{code:'CLOUD_UNAVAILABLE'})
      const signed={token:data.token,email:validEmail(normalEmail(data.email))?normalEmail(data.email):email}
      await writeJson('cloud-session.json',signed)
      session=signed;sessionLoaded=true
      account={...plan(data),at:new Date(clock()).toISOString()}
      if(status.code==='CLOUD_AUTH_FAILED'||status.code==='CLOUD_QUOTA_EXHAUSTED')status={state:'unused'}
      return account
    },
    /** Sign this device out. The service is told when it can be reached; the local session goes either way. */
    async logout(signal) {
      const token=(await loadSession())?.token
      if(token)await call('POST','/v1/auth/logout',{bearer:token,signal,rest:false,signIn:true}).catch(()=>{})
      if(usable)await unlink(join(directory,'cloud-session.json')).catch(()=>{})
      session=undefined;sessionLoaded=true;account=undefined
      if(status.code==='CLOUD_AUTH_FAILED'||status.code==='CLOUD_QUOTA_EXHAUSTED')status={state:'unused'}
    },
    /** The service's purchase page for this device. Payment happens there, never in the plugin. */
    async upgradeUrl() {
      return url?url+'/upgrade?'+new URLSearchParams({device:await deviceId()}):undefined
    },
  }
}

export function cloudBarProvider(client) {
  return {
    source:cloudSource,adjustment:'unadjusted',maxDays:3660,sameDay:true,
    configured:()=>client.configured(),
    supports:validBaoSymbol,
    async fetch({symbol,start,end},signal) {
      const rows=await client.get('/v1/daily',{ts_code:symbol,start_date:compact(start),end_date:compact(end)},signal)
      const bars=rows.map(dailyBar)
      if(bars.some(b=>!b)||rows.some(r=>r.ts_code!==symbol))throw Error('Unexpected cloud daily row')
      const inRange=bars.filter(b=>b.date>=start&&b.date<=end).sort((a,b)=>a.date.localeCompare(b.date))
      return inRange.length?inRange:null
    },
    async snapshot(signal) {
      const rows=await client.get('/v1/daily',{trade_date:'latest'},signal)
      const dates=new Set(rows.map(r=>r.trade_date))
      if(dates.size!==1)throw Error('Cloud market list is not one session')
      const date=dashed([...dates][0])
      if(!validDay(date))throw Error('Cloud market list has no date')
      return {date,listed:rows.length,items:rows.flatMap(r=>{
        const bar=dailyBar(r)
        return bar&&validBaoSymbol(r.ts_code)&&bar.volume>0?[{symbol:r.ts_code,bar}]:[]
      })}
    },
  }
}

/** Evidence rows in the same shape the public source gives. */
export function cloudEvidence(client) {
  const tag=rows=>({rows,source:cloudSource})
  return {
    source:cloudSource,
    configured:()=>client.configured(),
    supports:validBaoSymbol,
    async results({symbol,asOf},signal) {
      const rows=await client.get('/v1/fina_indicator',{ts_code:symbol,end_date:compact(asOf)},signal)
      return tag(rows.flatMap(r=>{
        const period=dashed(r.end_date), published=dashed(r.ann_date)
        if(!period||!published||published>asOf)return []
        return [{period,published,revenue:num(r.total_revenue),revenueYoY:num(r.or_yoy),profit:num(r.n_income_attr_p),
          profitYoY:num(r.netprofit_yoy),eps:num(r.eps),roe:num(r.roe_waa),grossMargin:num(r.grossprofit_margin),
          bps:num(r.bps),cashPerShare:num(r.ocfps)}]
      }).sort((a,b)=>b.period.localeCompare(a.period)))
    },
    async notices({symbol,asOf,days=90},signal) {
      const begin=dayOf(Date.parse(asOf)-days*86_400_000)
      const rows=await client.get('/v1/anns',{ts_code:symbol,start_date:compact(begin),end_date:compact(asOf)},signal)
      return tag(rows.flatMap(r=>{
        const date=dashed(r.ann_date), title=plain(r.title)
        return date&&title&&date<=asOf?[{id:shortHash(typeof r.url==='string'&&r.url?r.url:symbol+date+title),date,title,kind:plain(r.ann_type)||undefined}]:[]
      }).sort((a,b)=>b.date.localeCompare(a.date)))
    },
    async news({symbol,asOf},signal) {
      const begin=dayOf(Date.parse(asOf)-30*86_400_000)
      const rows=await client.get('/v1/news',{ts_code:symbol,start_date:compact(begin),end_date:compact(asOf)},signal)
      return tag(rows.flatMap(r=>{
        const date=typeof r.datetime==='string'?r.datetime.slice(0,10):undefined, title=plain(r.title)
        return validDay(date)&&title&&date<=asOf?[{id:shortHash(r.datetime+title),date,title,source:plain(r.src)||undefined,text:plain(r.content)}]:[]
      }).sort((a,b)=>b.date.localeCompare(a.date)))
    },
    async stocks(signal) {
      const rows=await client.get('/v1/stock_basic',{},signal)
      return rows.flatMap(r=>validBaoSymbol(r.ts_code)&&plain(r.name)?[{symbol:r.ts_code,name:plain(r.name)}]:[])
    },
  }
}
