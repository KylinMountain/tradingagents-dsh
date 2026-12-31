import { createHash, randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises'
import { isAbsolute, join } from 'node:path'
import { refusalDetail } from './allowance.mjs'
import { chipDistribution } from './chips.mjs'
import { dayOf, validBaoSymbol, validDay } from './market-days.mjs'
import { screenResult, screenVocabulary } from './screen-rule.mjs'
import { readBars } from './book-rules.mjs'
import { reviewPath } from './trade-review.mjs'
import { tradingFactsRow } from './trading-facts.mjs'

// TradingAgents-AShare Cloud data service. Its contract is kept with the service.
// Without signing in the service grants a small free quota per device. A
// paid plan belongs to an email account. Signing in with an emailed code
// gets this device a key of that account; signing in again on a new
// computer restores the plan. A key from the purchase page can also be
// pasted. Either way the plugin only ever sends Bearer <key>. It is the default and only automatic source: when it cannot
// answer, the study says why. Nothing switches to another source by itself.

/** The live service. An operator's `cloudUrl` replaces it, for a test service or another deployment. */
export const defaultCloudUrl='https://ta.xiruistar.cn'
export const cloudSource='TradingAgents-AShare Cloud'
const formerSource='TradingAgents Cloud'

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
const bookPath='/v1/book/bars'
const dashed=value=>typeof value==='string'&&/^\d{8}$/.test(value)?value.slice(0,4)+'-'+value.slice(4,6)+'-'+value.slice(6):undefined
const num=value=>typeof value==='number'&&Number.isFinite(value)?value:undefined
const plain=value=>typeof value==='string'?value.replace(/<[^>]*>/g,'').replace(/\s+/g,' ').trim():''
// A link an item may carry: a web address and nothing else, short enough to stay whole.
const webLink=value=>typeof value==='string'&&/^https?:\/\/[^\s<>"'（）]{4,200}$/.test(value)?value:undefined
const shortHash=value=>createHash('sha256').update(String(value)).digest('hex').slice(0,24)

/** {fields,items} rows as objects; anything else is refused. */
export function tableRows(body) {
  if(typeof body?.code==='number'&&body.code!==0)throw Object.assign(Error('Cloud refused'),{code:'CLOUD_UNAVAILABLE'})
  const data=body?.data
  if(!Array.isArray(data?.fields)||!Array.isArray(data?.items)||!data.fields.every(f=>typeof f==='string'))
    throw Object.assign(Error('Unexpected cloud reply'),{code:'CLOUD_UNAVAILABLE'})
  return data.items.filter(Array.isArray).map(item=>Object.fromEntries(data.fields.map((f,i)=>[f,item[i]])))
}
/** A daily row as a bar: vol is in lots of 100 shares. */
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
const signInCodes={BAD_EMAIL:'CLOUD_EMAIL_INVALID',CODE_INVALID:'CLOUD_CODE_INVALID',CODE_LOCKED:'CLOUD_CODE_LOCKED',
  CODE_TOO_SOON:'CLOUD_CODE_TOO_SOON',CODE_LIMIT:'CLOUD_CODE_LIMIT',MAIL_FAILED:'CLOUD_MAIL_FAILED',RATE_LIMITED:'CLOUD_RATE_LIMITED',
  PLAN_REQUIRED:'CLOUD_NO_PLAN',DEVICE_LIMIT:'CLOUD_DEVICE_LIMIT',AUTH_FAILED:'CLOUD_AUTH_FAILED',BLOCKED:'CLOUD_BLOCKED'}
// The paths that count a stock against the research allowance.
const unitPaths=new Set(['/v1/daily','/v1/daily_basic','/v1/moneyflow','/v1/trading_facts','/v1/fina_indicator','/v1/anns','/v1/news','/v1/market_context','/v1/holders'])
// A rule per network that says when it ends: the free allowance of this network is used up, whatever it counted.
const networkEnded=(response,body)=>response.status===429&&body?.code==='RATE_LIMITED'&&body.scope==='network'&&typeof body.reset_at==='string'

/** What the purchase page sells now, in numbers: the plan it puts forward beside what is free. Nothing when it sells none. */
export function saleOf(data) {
  const n=v=>Number.isSafeInteger(v)&&v>0?v:undefined
  const plans=Array.isArray(data?.plans)?data.plans:[], plan=plans.find(p=>p?.highlight===true)??plans[0]
  const name=plain(plan?.name).slice(0,20), cents=n(plan?.price_cents), listCents=n(plan?.list_price_cents)
  const daily=n(plan?.daily_units), free=n(data?.free?.daily_units), more=(key,value)=>n(value)?{[key]:value}:{}
  const member=n(data?.signed_in?.daily_units)
  if(!name||!cents||!listCents||!daily||!free)return undefined
  return {free:{daily:free,...more('monthly',data.free.monthly_units),computers:n(data.free.max_devices)??1},
    ...(member?{signedIn:{daily:member,...more('monthly',data.signed_in.monthly_units)}}:{}),
    plan:{name,cents,listCents,days:n(plan.period_days)??30,daily,...more('monthly',plan.monthly_units),computers:n(plan.max_devices)??1}}
}

/**
 * One client per host. The device id is made on first use and kept in the
 * private data directory; the anonymous free quota is counted against it.
 * After the owner signs in or pastes a key, that key (kept beside it, never
 * shown) is sent instead and the account's plan applies. An operator's
 * cloudKey is used only when the owner has no key of their own.
 */
export function cloudClient({url,key,directory,statsAllowed=true,fetch=globalThis.fetch,clock=Date.now,timeoutMs=20_000,cooldownMs=10*60_000,spentMs=60_000}={}) {
  const usable=typeof directory==='string'&&isAbsolute(directory)
  let device,saved,savedLoaded=false,account,offer,purchasable,status=url?{state:'unused'}:{state:'error',code:'CLOUD_NOT_CONFIGURED'}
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
    return (await thisDevice()).deviceId
  }
  // {deviceId, pinged: the last day of a ping}. Read once, so that calls made together
  // on first use share one id. `kept` is whether the file holds it.
  let kept=false
  function thisDevice() {
    return device??=(async()=>{
      const file=await readJson('cloud-device.json')
      if(typeof file?.deviceId==='string'&&/^[0-9a-f-]{36}$/.test(file.deviceId)){kept=true;return file}
      const made={deviceId:randomUUID()}
      kept=usable&&await writeJson('cloud-device.json',made).then(()=>true,()=>false)
      return made
    })()
  }
  /** Who is calling, and whether the service may count it in its statistics. */
  async function deviceHeaders() {
    const here=await thisDevice()
    return {'X-TA-Device':here.deviceId,...(statsAllowed?{}:{'X-TA-Stats':'off'})}
  }
  async function loadSaved() {
    if(!savedLoaded){
      const file=await readJson('cloud-key.json')
      saved=validKey(file?.key)?{key:file.key,...(validEmail(file.email)?{email:file.email}:{})}:undefined
      savedLoaded=true
    }
    return saved
  }
  async function currentKey() {
    return (await loadSaved())?.key??(validKey(key)?key:undefined)
  }
  async function keep(newKey,email) {
    const value={key:newKey,...(validEmail(email)?{email}:{})}
    await writeJson('cloud-key.json',value)
    saved=value;savedLoaded=true
  }
  function failed(code,extra={}) {
    status={state:'error',code,at:new Date(clock()).toISOString(),...extra}
    return Object.assign(Error(code),{code})
  }
  // How long not to ask again after a refusal. A used-up allowance or a block may be raised from elsewhere at any
  // moment (a plan turned on by hand), so those are asked about sooner; and only what counts a stock waits for the first.
  const rests={CLOUD_QUOTA_EXHAUSTED:spentMs,CLOUD_BLOCKED:spentMs,CLOUD_AUTH_FAILED:cooldownMs,CLOUD_DEVICE_LIMIT:cooldownMs}
  const spent=()=>status.code==='CLOUD_QUOTA_EXHAUSTED'
  const resting=path=>Object.hasOwn(rests,status.code??'')&&clock()-Date.parse(status.at)<rests[status.code]&&(!spent()||unitPaths.has(path))
  /** One call: the service's error codes become ours; quota headers are kept. */
  async function call(method,path,{params={},json,bearer,signal,rest=true,signIn=false,optional=false,quiet=false}={}) {
    // A quiet call is an extra the caller can do without: its failure is the caller's alone,
    // and neither the service's status nor the rest after a refusal is changed by it.
    const fail=quiet?code=>Object.assign(Error(code),{code}):failed
    if(!url)throw Object.assign(Error('CLOUD_NOT_CONFIGURED'),{code:'CLOUD_NOT_CONFIGURED'})
    // After a refused key or a spent quota, do not ask again for a while.
    if(rest&&resting(path))throw Object.assign(Error(status.code),{code:status.code})
    const auth=bearer===undefined?await currentKey():bearer
    let response
    try{
      const query=new URLSearchParams(params).toString()
      response=await fetch(url+path+(query?'?'+query:''),{method,
        headers:{Accept:'application/json',...await deviceHeaders(),...(auth?{Authorization:'Bearer '+auth}:{}),
          ...(json?{'Content-Type':'application/json'}:{})},
        ...(json?{body:JSON.stringify(json)}:{}),
        signal:AbortSignal.any([signal??new AbortController().signal,AbortSignal.timeout(timeoutMs)])})
    }catch{throw signIn?Object.assign(Error('CLOUD_UNAVAILABLE'),{code:'CLOUD_UNAVAILABLE'}):fail('CLOUD_UNAVAILABLE')}
    const body=await response.json().catch(()=>null)
    // A wrong or late code says nothing about the data service.
    if(signIn){
      if(!response.ok||body?.code!==0)
        throw Object.assign(Error('Sign-in refused'),{code:body?.code==='CODE_LIMIT'&&body.new_accounts===true?'CLOUD_NEW_ACCOUNTS'
          :body?.code==='BAD_EMAIL'&&body.mailbox_taken===true?'CLOUD_MAILBOX_TAKEN'
          :Object.hasOwn(signInCodes,body?.code)?signInCodes[body.code]:'CLOUD_UNAVAILABLE'})
      return {body}
    }
    const quota={}
    for(const [name,field] of [['x-ta-quota-limit','limit'],['x-ta-quota-remaining','remaining']]){
      const value=Number(response.headers.get(name))
      if(response.headers.has(name)&&Number.isSafeInteger(value)&&value>=0)quota[field]=value
    }
    // An endpoint this service does not offer (404 NOT_ENABLED, or any 404
    // that is not NO_DATA) or not on this plan is a gap in one kind of
    // evidence, not a problem with the service.
    if(optional&&(response.status===404&&body?.code!=='NO_DATA'||response.status===403&&body?.code==='PLAN_REQUIRED'))
      throw Object.assign(Error('Not offered'),{code:response.status===404?'CLOUD_NOT_OFFERED':'CLOUD_PLAN_REQUIRED'})
    // The review is not open yet: whatever the service refuses it with says that, and nothing of the data service.
    if(path===reviewPath&&response.status>=400&&response.status<500)throw Object.assign(Error('Not offered'),{code:'CLOUD_NOT_OFFERED'})
    // What is wrong with a rule is for whoever wrote it, and too many in a minute is no outage.
    if(path==='/v1/screen'&&response.status===400&&body?.code==='BAD_RULE')
      throw Object.assign(Error('Bad rule'),{code:'SCREEN_BAD_RULE',problems:(Array.isArray(body.problems)?body.problems:[]).filter(line=>typeof line==='string').map(line=>line.slice(0,200)).slice(0,20)})
    if((path==='/v1/screen'||path===bookPath)&&response.status===429&&body?.code==='RATE_LIMITED'&&!networkEnded(response,body))throw fail('CLOUD_RATE_LIMITED')
    // Refused for the licence, whatever of it is wrong: the book is off, and the data service is as it was.
    if(path===bookPath&&response.status===403&&body?.code==='LICENSE_NOT_GRANTED')throw fail('BOOK_NOT_GRANTED')
    if(response.status===403&&body?.code==='PLAN_REQUIRED')throw fail('CLOUD_PLAN_REQUIRED',quota)
    if(response.status===403&&body?.code==='DEVICE_LIMIT')throw fail('CLOUD_DEVICE_LIMIT')
    if(response.status===403&&body?.code==='BLOCKED')throw fail('CLOUD_BLOCKED',refusalDetail(body))
    if(response.status===401||response.status===403)throw fail('CLOUD_AUTH_FAILED')
    if(response.status===429&&body?.code==='QUOTA_EXHAUSTED')throw fail('CLOUD_QUOTA_EXHAUSTED',{...quota,...refusalDetail(body)})
    if(networkEnded(response,body))throw fail('CLOUD_QUOTA_EXHAUSTED',{...refusalDetail(body),period:'day'})
    // What costs nothing says nothing of the allowance that ended.
    const ok=()=>{if(spent()&&!unitPaths.has(path)&&path!=='/v1/account')return;if(quiet&&(path==='/v1/spot'||path==='/v1/movers'||path==='/v1/sponsors'||path==='/v1/earnings_calendar'||path.startsWith('/v1/screen')||path===bookPath))return;status={state:'ok',at:new Date(clock()).toISOString(),...quota}}
    // No data for this symbol or window is an answer, not a failure.
    if(response.status===404&&body?.code==='NO_DATA'){ok();return {noData:true}}
    if(!response.ok||typeof body?.code==='number'&&body.code!==0)throw fail('CLOUD_UNAVAILABLE')
    ok()
    return {body}
  }
  // Who is calling has changed: what was refused before is asked again.
  const forgetRefusal=()=>{if(Object.hasOwn(rests,status.code??''))status={state:'unused'}}
  const plan=data=>{
    const n=v=>Number.isSafeInteger(v)&&v>=0?v:undefined
    const flag=v=>typeof v==='boolean'?v:undefined
    const name=plain(data?.plan_name).slice(0,20)
    const pct=n(data?.early_user_discount_percent)
    const pool=raw=>{
      const limit=n(raw?.limit), remaining=n(raw?.remaining), resetAt=typeof raw?.reset_at==='string'&&Number.isFinite(Date.parse(raw.reset_at))?raw.reset_at:undefined
      return limit!==undefined&&remaining!==undefined&&resetAt?{limit,remaining,resetAt}:undefined
    }
    const day=pool(data?.day), month=pool(data?.month)
    // purchasable has been here since before and stays; the reset and the rest of the detail say which allowance is nearer its end
    const {resetAt:_,purchasable:__,...detail}=refusalDetail(data)
    return {...detail,...(day?{day}:{}),...(month?{month}:{}),plan:typeof data?.plan==='string'&&/^[a-z0-9_-]{1,40}$/.test(data.plan)?data.plan:undefined,
      ...(name?{planName:name}:{}),
      limit:n(data?.limit),remaining:n(data?.remaining),
      resetAt:typeof data?.reset_at==='string'&&Number.isFinite(Date.parse(data.reset_at))?data.reset_at:undefined,
      expiresAt:typeof data?.expires_at==='string'&&Number.isFinite(Date.parse(data.expires_at))?data.expires_at:undefined,
      marketList:flag(data?.market_list),promo:flag(data?.promo),purchasable:flag(data?.purchasable),earlyUser:flag(data?.early_user),
      ...(pct!==undefined&&pct>0&&pct<100?{discountPercent:pct}:{}),
      ...(validEmail(data?.email)?{email:data.email}:{})}
  }
  return {
    configured:()=>!!url&&typeof fetch==='function',
    /** Whether an account or an operator key is in use rather than the free device quota. */
    get keyed(){return savedLoaded?!!(saved||validKey(key)):validKey(key)},
    /** The owner's account, as the service shows it (masked), once this device has its own key. */
    get email(){return saved?(account?.email??saved.email):undefined},
    get ownKey(){return !!saved},
    async signedIn(){return !!(await loadSaved())},
    status:()=>status,
    account:()=>account,
    async get(path,params,signal,{optional=false,quiet=false}={}) {
      const result=await call('GET',path,{params,signal,optional,quiet})
      if(result.noData)return []
      try{return tableRows(result.body)}catch{throw quiet?Object.assign(Error('CLOUD_UNAVAILABLE'),{code:'CLOUD_UNAVAILABLE'}):failed('CLOUD_UNAVAILABLE')}
    },
    /**
     * Present a licence (protocol 7.6): {granted:true,expiresAt?,stance?,book?} or
     * {granted:false,code}. stance is there, and false, only for a licence
     * that does not carry it; book only for one that does. It says nothing about the data service, so it
     * neither reads nor changes its status; it throws only when the service
     * could not be asked.
     */
    async license(secret,signal) {
      const unavailable=()=>Object.assign(Error('CLOUD_UNAVAILABLE'),{code:'CLOUD_UNAVAILABLE'})
      if(!url)throw unavailable()
      // The key goes along when there is one, so a signed-in installation is not counted among the new free devices of its
      // network; a key the service no longer takes says nothing of the licence, so the licence is then presented without it.
      // The licence goes to the service and nowhere it points: a redirect is not followed.
      const present=async auth=>fetch(url+'/v1/license',{method:'POST',redirect:'error',
        headers:{Accept:'application/json','Content-Type':'application/json',...await deviceHeaders(),...(auth?{Authorization:'Bearer '+auth}:{})},
        body:JSON.stringify({license:secret}),signal:AbortSignal.any([signal??new AbortController().signal,AbortSignal.timeout(timeoutMs)])})
      let response
      try{
        const auth=await currentKey()
        response=await present(auth)
        if(auth&&response.status===401)response=await present()
      }catch{throw unavailable()}
      const body=await response.json().catch(()=>null)
      if(response.ok&&body?.code===0){
        // Only an answer that says so grants, and only null or nothing is "no end": an end that cannot be read is not one to trust.
        const end=body.data?.expires_at, dated=typeof end==='string'&&Number.isFinite(Date.parse(end))
        const stance=body.data?.stance===true, book=body.data?.book===true
        if(!(stance||book)||!(end==null||dated))return {granted:false,code:'LICENSE_NOT_GRANTED'}
        return {granted:true,...(dated?{expiresAt:end}:{}),...(stance?{}:{stance:false}),...(book?{book:true}:{})}
      }
      // Any refusal the service names is one, a code from after this version included.
      if(typeof body?.code==='string'&&/^LICENSE_[A-Z_]{1,32}$/.test(body.code))return {granted:false,code:body.code}
      // A service from before licences has no such path: the licence is not granted, and asking again will not change that soon.
      if(response.status===404)return {granted:false,code:'LICENSE_NOT_OFFERED'}
      throw unavailable()
    },
    /**
     * The live prices of the stocks named: {rows, left?}. left is how many the
     * day's allowance left out, and whether signing in would show more: the
     * list stands with what came.
     */
    async watch(codes,signal) {
      const result=await call('GET','/v1/spot',{params:{scope:'watch',codes},signal,optional:true,quiet:true})
      if(result.noData)return {rows:[]}
      const out=result.body?.data?.left_out
      return {rows:tableRows(result.body),...(Number.isSafeInteger(out)&&out>0?{left:{count:out,signIn:result.body.data.sign_in_raises===true}}:{})}
    },
    /**
     * When the companies named report, and what they announced ahead of it, as
     * of a day: {rows, refreshed?}, refreshed being the day (YYYYMMDD) the
     * service last read its own source. At most 30 stocks; it spends no unit.
     */
    async calendar(symbols,asOf,signal) {
      const result=await call('GET','/v1/earnings_calendar',{params:{ts_codes:symbols.join(','),end_date:compact(asOf)},signal,optional:true,quiet:true})
      return result.noData?{rows:[]}:{rows:tableRows(result.body),refreshed:result.body.data.as_of}
    },
    /** What a screening rule may be made of: its figures, markets, industries and boards. */
    async screenFields(signal) {
      const result=await call('GET','/v1/screen/fields',{signal,optional:true,quiet:true})
      return screenVocabulary(result.body?.data)
    },
    /** A rule run over the last session held whole. It spends no unit. What is wrong with a rule is thrown as SCREEN_BAD_RULE with its problems. */
    async screen(rule,signal) {
      const result=await call('POST','/v1/screen',{json:rule,signal,optional:true,quiet:true}), value=screenResult(result.body?.data)
      if(!value||value.steps.length!==rule.where.length)throw Object.assign(Error('CLOUD_UNAVAILABLE'),{code:'CLOUD_UNAVAILABLE'})
      return value
    },
    /**
     * What a book needs of some stocks over some sessions, as they traded:
     * {sessions,bars,completeTo?} (book-rules readBars). Taken only from an
     * installation whose licence carries the book, which the service knows
     * by the device; refused, it throws BOOK_NOT_GRANTED. It spends no unit.
     */
    async bookBars({codes,from,to},signal) {
      const result=await call('POST',bookPath,{json:{codes,from:compact(from),...(to?{to:compact(to)}:{})},signal,optional:true,quiet:true}), value=readBars(result.body?.data)
      if(!value)throw Object.assign(Error('CLOUD_UNAVAILABLE'),{code:'CLOUD_UNAVAILABLE'})
      return value
    },
    /**
     * The review of a person's trades, asked for with the body trade-review.mjs makes and no more. Whatever the
     * service answers is handed on; a refusal is thrown with its code and says nothing of the data service.
     */
    async review(body,signal) {
      const result=await call('POST',reviewPath,{json:body,signal,optional:true,quiet:true})
      return result.body?.data
    },
    /**
     * One stock's recent sessions and its price today: {data, allowance?},
     * without data when the service has nothing of the stock. The service
     * counts these by themselves, so a spent research quota does not stop
     * them, and a refusal here says nothing of the data service: it is thrown
     * with its own code, when the allowance comes back and whether signing in
     * would raise it.
     */
    async quote(symbol,signal) {
      const refuse=(code,extra={})=>Object.assign(Error(code),{code,...extra})
      if(!url)throw refuse('CLOUD_NOT_CONFIGURED')
      let response
      try{
        const auth=await currentKey()
        response=await fetch(url+'/v1/quote?'+new URLSearchParams({ts_code:symbol}),{
          headers:{Accept:'application/json',...await deviceHeaders(),...(auth?{Authorization:'Bearer '+auth}:{})},
          signal:AbortSignal.any([signal??new AbortController().signal,AbortSignal.timeout(timeoutMs)])})
      }catch{throw refuse('CLOUD_UNAVAILABLE')}
      const body=await response.json().catch(()=>null)
      const time=value=>typeof value==='string'&&Number.isFinite(Date.parse(value))?value:undefined
      const pool=(of='')=>{
        const [limit,remaining]=['limit','remaining'].map(name=>{
          const value=response.headers.get('x-ta-quote-views-'+of+name)
          return value!==null&&/^\d{1,9}$/.test(value)?Number(value):undefined
        })
        const resetAt=time(response.headers.get('x-ta-quote-views-'+of+'reset'))
        return limit!==undefined&&remaining!==undefined&&resetAt?{limit,remaining,resetAt}:undefined
      }
      // The first is the pool that ends first; the month's comes beside it from a service that has one.
      const tight=pool(), month=pool('month-')
      const allowance=tight?{allowance:{...tight,...(month?{month}:{})}}:{}
      if(response.status===404&&body?.code==='NO_DATA')return allowance
      if(response.status===404)throw refuse('CLOUD_NOT_OFFERED')
      if(response.status===429&&body?.code==='QUOTE_VIEWS_USED_UP')throw refuse('CLOUD_QUOTES_USED_UP',{signIn:false,...refusalDetail(body)})
      if(networkEnded(response,body))throw refuse('CLOUD_QUOTES_USED_UP',{...refusalDetail(body),period:'day'})
      if(response.status===429)throw refuse('CLOUD_RATE_LIMITED')
      if(response.status===403&&body?.code==='DEVICE_LIMIT')throw refuse('CLOUD_DEVICE_LIMIT')
      if(response.status===403&&body?.code==='BLOCKED')throw refuse('CLOUD_BLOCKED',refusalDetail(body))
      if(response.status===401||response.status===403)throw refuse('CLOUD_AUTH_FAILED')
      if(!response.ok||body?.code!==0||!body.data||typeof body.data!=='object')throw refuse('CLOUD_UNAVAILABLE')
      return {data:body.data,...allowance}
    },
    /** Current plan and what is left today, for the owner. */
    async refreshAccount(signal) {
      const result=await call('GET','/v1/account',{signal,rest:false})
      account={...plan(result.body?.data),at:new Date(clock()).toISOString()}
      return account
    },
    offer:()=>offer,
    /** Whether buying is open, as the purchase page last said. Unlike the account it needs no key, so an expired one can still be renewed. */
    purchasable:()=>purchasable,
    /** The plan on sale and its price, as the purchase page has them. It says nothing about the data service, so its failure does not either. */
    async refreshOffer(signal) {
      if(!url)return undefined
      const response=await fetch(url+'/web/state?'+new URLSearchParams({device:await deviceId()}),{headers:{Accept:'application/json'},signal})
      const body=await response.json()
      if(response.ok&&body?.code===0){
        offer=saleOf(body.data)
        purchasable=typeof body.data?.purchasable==='boolean'?body.data.purchasable:undefined
      }
      return offer
    },
    /** Ask the service to email a six-digit sign-in code. Nothing is kept here. */
    async sendCode(email,signal) {
      email=normalEmail(email)
      if(!validEmail(email))throw Object.assign(Error('CLOUD_EMAIL_INVALID'),{code:'CLOUD_EMAIL_INVALID'})
      await call('POST','/v1/login/start',{json:{email},bearer:'',signal,rest:false,signIn:true})
    },
    /**
     * 登录 / 恢复购买: trade the emailed code for a new key of the account, bound to this device, and keep it.
     * An account that has bought nothing gets one too, from a service that offers it: it raises what may be
     * looked at in a day and leaves the research quota as it is.
     */
    async login(email,code,signal) {
      email=normalEmail(email)
      if(!validEmail(email))throw Object.assign(Error('CLOUD_EMAIL_INVALID'),{code:'CLOUD_EMAIL_INVALID'})
      if(!validCode(code))throw Object.assign(Error('CLOUD_CODE_INVALID'),{code:'CLOUD_CODE_INVALID'})
      const result=await call('POST','/v1/login/verify',{json:{email,code,without_plan:true},bearer:'',signal,rest:false,signIn:true})
      const data=result.body?.data
      if(!validKey(data?.key))throw Object.assign(Error('Unexpected sign-in reply'),{code:'CLOUD_UNAVAILABLE'})
      account={...plan(data),at:new Date(clock()).toISOString()}
      await keep(data.key,account.email)
      forgetRefusal()
      return account
    },
    /** Check a pasted key with the service, bind it to this device, then keep it. */
    async activate(newKey,signal) {
      if(!validKey(newKey))throw Object.assign(Error('CLOUD_KEY_INVALID'),{code:'CLOUD_KEY_INVALID'})
      const result=await call('POST','/v1/activate',{bearer:newKey,signal,rest:false,signIn:true})
      account={...plan(result.body?.data),at:new Date(clock()).toISOString()}
      await keep(newKey,account.email)
      forgetRefusal()
      return account
    },
    /** Sign out here: forget this device's key. The key stays on the account until revoked on the account page. */
    async logout() {
      if(usable)await unlink(join(directory,'cloud-key.json')).catch(()=>{})
      saved=undefined;savedLoaded=true;account=undefined
      forgetRefusal()
    },
    /**
     * Say once a day that the plugin runs here. Its outcome is nobody's concern: it
     * changes no status and is tried again later. Without a kept device id nothing is
     * said, or every start would look like another installation.
     */
    async ping(about) {
      if(!url||!statsAllowed)return
      const here=await thisDevice(), today=new Date(clock()+8*3_600_000).toISOString().slice(0,10)
      if(!kept||here.pinged===today)return
      const response=await fetch(url+'/v1/ping',{method:'POST',headers:{Accept:'application/json','Content-Type':'application/json',...await deviceHeaders()},
        body:JSON.stringify(about),signal:AbortSignal.timeout(timeoutMs)})
      if(!response.ok)return
      await writeJson('cloud-device.json',{...here,pinged:today})
      here.pinged=today
    },
    /** The service's purchase page for this device. Payment happens there, never in the plugin. */
    async upgradeUrl() {
      return url?url+'/upgrade?'+new URLSearchParams({device:await deviceId()}):undefined
    },
  }
}

export function cloudBarProvider(client) {
  return {
    source:cloudSource,formerSource,adjustment:'unadjusted',maxDays:3660,sameDay:true,
    configured:()=>client.configured(),
    supports:validBaoSymbol,
    async fetch({symbol,start,end},signal) {
      const rows=await client.get('/v1/daily',{ts_code:symbol,start_date:compact(start),end_date:compact(end)},signal)
      const bars=rows.map(dailyBar)
      if(bars.some(b=>!b)||rows.some(r=>r.ts_code!==symbol))throw Error('Unexpected cloud daily row')
      const inRange=bars.filter(b=>b.date>=start&&b.date<=end).sort((a,b)=>a.date.localeCompare(b.date))
      return inRange.length?inRange:null
    },
  }
}

/**
 * Every board at one session (protocol 6.9), as the service orders them: the
 * strongest over the window first. Statistics of what happened, nothing
 * about what to buy. Percentages in percent, 主力 net in 万元, turnover in 亿元.
 */
export function boardRows(rows){
  const list=Array.isArray(rows)?rows:[], first=list[0], date=dashed(first?.trade_date)
  if(!date)return null
  const seen=new Set()
  const boards=list.flatMap(r=>{
    const name=plain(r?.board).slice(0,40), count=num(r?.brd_count)
    if(!name||seen.has(name)||r.trade_date!==first.trade_date||!Number.isFinite(count))return []
    seen.add(name)
    const n=key=>num(r[key])
    return [{name,code:plain(r.board_code)||undefined,count,upPct:n('brd_up_pct'),medianPct:n('brd_median_pct_chg'),upBig:n('brd_up_big'),
      median5:n('brd_median_ret_5d'),median20:n('brd_median_ret_20d'),rank5:n('brd_rank_5d'),rank20:n('brd_rank_20d'),
      mainNet5:n('brd_main_net_5d'),mainRank:n('brd_main_net_rank_5d'),mainUp:n('brd_main_net_up'),mainCount:n('brd_main_net_count'),
      mainTop:n('brd_main_net_top'),mainTopName:plain(r.brd_main_net_top_name).slice(0,20)||undefined,
      peMedian:n('brd_pe_ttm_median'),pbMedian:n('brd_pb_median'),amount:n('brd_amount')}]
  })
  return {date,sessions:num(first.sessions),kind:first.board_kind==='concept'?'concept':'industry',asOf:dashed(first.board_as_of),boards}
}

/** One board's members that traded at that session (protocol 6.10), the strongest over the window first. */
export function boardMemberRows(rows){
  const list=Array.isArray(rows)?rows:[], first=list[0], date=dashed(first?.trade_date), name=plain(first?.board).slice(0,40)
  if(!date||!name)return null
  const seen=new Set()
  const members=list.flatMap(r=>{
    if(!validBaoSymbol(r?.ts_code)||seen.has(r.ts_code)||r.trade_date!==first.trade_date||plain(r.board)!==plain(first.board))return []
    seen.add(r.ts_code)
    const n=key=>num(r[key])
    return [{symbol:r.ts_code,name:plain(r.name).slice(0,20)||r.ts_code,pct:n('pct_chg'),ret5:n('ret_5d'),ret20:n('ret_20d'),rank20:n('rank_20d'),
      mainNet5:n('main_net_5d'),pe:n('pe_ttm'),pb:n('pb')}]
  })
  return {date,sessions:num(first.sessions),kind:first.board_kind==='concept'?'concept':'industry',asOf:dashed(first.board_as_of),
    board:{name,code:plain(first.board_code)||undefined},members}
}

/**
 * One board session by session (protocol 6.17), the oldest first: the index
 * chained from its members' mean change of the day, that change, the share that
 * rose, how many traded and their turnover in 亿元. The changes over 5, 20 and
 * 60 sessions are the index's own up to the last close; one the series is too
 * short for is left out. live is the time of a snapshot of a session still under way, on the
 * last row only. null when fewer than two sessions can be read.
 */
export function boardSeriesRows(rows,asOf){
  const list=Array.isArray(rows)?rows:[], first=list[0], name=plain(first?.board).slice(0,40)
  let last='', live=false
  const days=list.flatMap(r=>{
    const n=key=>num(r[key]), date=dashed(r?.trade_date), index=num(r?.brd_index), count=num(r?.brd_count)
    if(live||!date||date>asOf||date<=last||plain(r.board)!==plain(first.board)||!(index>0)||!(Number.isSafeInteger(count)&&count>0)||
      !Number.isFinite(n('brd_ew_pct_chg')))return []
    last=date
    const at=/^\d{4}-\d{2}-\d{2}T(\d{2}:\d{2})/.exec(r.trade_time??'')?.[1]
    if(at)live=true
    return [known({date,index,pct:n('brd_ew_pct_chg'),upPct:n('brd_up_pct'),count,amount:n('brd_amount'),live:at})]
  }).slice(-maxSessions-1)
  const closed=days.filter(d=>!d.live)
  if(!name||!closed.length||days.length<2)return null
  const over=n=>closed.length>n?Math.round((closed.at(-1).index/closed.at(-1-n).index-1)*1e4)/100:undefined
  return known({board:name,date:closed.at(-1).date,kind:first.board_kind==='concept'?'concept':'industry',asOf:dashed(first.board_as_of),members:num(first.brd_members),
    ret5:over(5),ret20:over(20),ret60:over(60),days})
}

// Fields a service may not send yet are left out, so its rows stay as they were.
const known=object=>Object.fromEntries(Object.entries(object).filter(([,value])=>value!==undefined))
/**
 * The market's own figures, from a row that carries the mkt_* columns: a
 * stock's context (protocol 6.8) or the market's row (6.12). Percentages in
 * percent, turnover in 亿元.
 */
function marketFigures(row){
  const m=key=>num(row[key])
  return {count:m('mkt_count'),...(Number.isFinite(m('mkt_advances'))?{advances:m('mkt_advances'),declines:m('mkt_declines'),flat:m('mkt_flat')}:{}),upPct:m('mkt_up_pct'),medianPct:m('mkt_median_pct_chg'),upBig:m('mkt_up_big'),downBig:m('mkt_down_big'),
    upPct5:m('mkt_up_pct_5d'),ret5:m('mkt_ew_ret_5d'),ret20:m('mkt_ew_ret_20d'),vsMa20:m('mkt_ew_vs_ma20'),
    median5:m('mkt_median_ret_5d'),median20:m('mkt_median_ret_20d'),
    ...known({amount:m('mkt_amount'),amountAvg5:m('mkt_amount_avg_5d'),amountAvg20:m('mkt_amount_avg_20d'),
      limitUp:m('mkt_limit_up'),limitDown:m('mkt_limit_down'),limitBroken:m('mkt_limit_broken'),
      limitUpPrev:m('mkt_limit_up_prev'),limitDownPrev:m('mkt_limit_down_prev'),
      streak2:m('mkt_streak_2'),streak3:m('mkt_streak_3'),streakMax:m('mkt_streak_max'),streakTop:plain(row.mkt_streak_top).slice(0,40)||undefined,
      prevUpCount:m('mkt_prev_up_count'),prevUpAvg:m('mkt_prev_up_avg'),prevUpUpPct:m('mkt_prev_up_up_pct')})}
}

/**
 * The market at its last closed session on or before a date, about no one
 * stock (protocol 6.12). null when the service sent no row for it.
 */
export function marketDayRow(rows,asOf){
  const first=Array.isArray(rows)?rows[0]:undefined, date=dashed(first?.trade_date)
  if(!date||date>asOf||!Number.isFinite(num(first.mkt_count)))return null
  return {date,sessions:num(first.sessions),market:marketFigures(first)}
}

/**
 * The market session by session (protocol 6.13), the oldest first: counts of
 * what closed up, down and unchanged, the median change in percent, the
 * turnover in 亿元 and the closes at the limit prices. A row that is not a
 * session on or before the date, or not later than the one before it, is
 * dropped; a figure the service did not send is left out.
 */
export function marketSeriesRows(rows,asOf){
  let last=''
  return (Array.isArray(rows)?rows:[]).flatMap(r=>{
    const date=dashed(r?.trade_date), m=key=>num(r[key])
    if(!date||date>asOf||date<=last||![m('mkt_advances'),m('mkt_declines'),m('mkt_flat')].every(v=>Number.isSafeInteger(v)&&v>=0))return []
    last=date
    return [known({date,advances:m('mkt_advances'),declines:m('mkt_declines'),flat:m('mkt_flat'),medianPct:m('mkt_median_pct_chg'),
      amount:m('mkt_amount'),limitUp:m('mkt_limit_up'),limitDown:m('mkt_limit_down'),limitBroken:m('mkt_limit_broken')})]
  }).slice(-maxSessions)
}

/**
 * The named indices' closes (protocol 6.14), each index's sessions the oldest
 * first, the indices in the service's order.
 */
export function indexSeriesRows(rows,asOf){
  const byName=new Map()
  for(const r of Array.isArray(rows)?rows:[]){
    const date=dashed(r?.trade_date), name=plain(r?.name).slice(0,20), close=num(r?.close)
    if(!date||date>asOf||!name||!(close>0))continue
    const closes=byName.get(name)??[]
    if(!byName.has(name)){if(byName.size>=maxIndices)continue;byName.set(name,closes)}
    if(!closes.length||date>closes.at(-1).date)closes.push({date,close})
  }
  return [...byName].map(([name,closes])=>({name,closes:closes.slice(-maxSessions)})).filter(index=>index.closes.length>1)
}

/** The states a service may name; one this version does not know is not shown. */
const marketStates=new Set(['rising','pullback','range','rebound','falling'])
const counted=value=>Number.isSafeInteger(value)&&value>=0
/**
 * The state the market is in at its last closed session (protocol 6.15): which
 * side of its 20-session mean the equal-weight index closed on, and what that
 * mean did over five sessions, in percent. null when the service sent none, or
 * one without both figures: a state is not shown without what put it there.
 */
export function marketStateRow(rows,asOf){
  const r=Array.isArray(rows)?rows[0]:undefined, n=key=>num(r[key]), date=dashed(r?.trade_date), since=dashed(r?.since)
  if(!date||date>asOf||!since||since>date||!marketStates.has(r.state)||!(n('sessions_in_state')>=1)||
    ![n('sessions_in_state'),n('ew_vs_ma20'),n('ma20_chg_5d'),n('flat_band')].every(Number.isFinite))return null
  return {date,key:r.state,sessions:n('sessions_in_state'),since,vsMa20:n('ew_vs_ma20'),maChange:n('ma20_chg_5d'),band:n('flat_band'),
    ...(r.sessions_at_least===true?{atLeast:true}:{})}
}

/**
 * What followed one state in the sessions the service holds (protocol 6.16),
 * a row for each stretch of sessions after it, with the same share over every
 * session to hold it against. The figures are missing where the service finds
 * the sample too small, and only the counts are left.
 */
export function marketStateHistoryRows(rows,state,asOf){
  const list=(Array.isArray(rows)?rows:[]).filter(r=>counted(num(r?.horizon))&&num(r.horizon)>0)
  return list.filter(r=>r.state===state).flatMap(r=>{
    const n=key=>num(r[key]), from=dashed(r.from), to=dashed(r.to)
    if(!from||!to||to>asOf||![n('days'),n('episodes'),n('windows')].every(counted))return []
    const figures={up:n('up_pct'),margin:n('up_margin'),median:n('median'),p25:n('p25'),p75:n('p75')}
    const every=num(list.find(x=>x.state==='all'&&num(x.horizon)===n('horizon'))?.up_pct)
    return [{horizon:n('horizon'),from,to,days:n('days'),episodes:n('episodes'),windows:n('windows'),
      ...(Object.values(figures).every(Number.isFinite)?{...figures,...(Number.isFinite(every)?{every}:{})}:{})}]
  }).slice(0,6)
}

const maxSessions=120
const maxIndices=10
/**
 * The main indices (上证指数, 沪深300, …), each at its newest session on or
 * before the research date, in the service's order. Returns and the distance
 * from the mean closes and from the highest close of 60 sessions in percent.
 */
export function indexRows(rows,asOf){
  const seen=new Set()
  return (Array.isArray(rows)?rows:[]).flatMap(r=>{
    const date=dashed(r?.trade_date), name=plain(r?.name).slice(0,20), close=num(r?.close)
    if(!date||date>asOf||!name||seen.has(name)||!(close>0))return []
    seen.add(name)
    const n=key=>num(r[key])
    return [known({code:plain(r.ts_code).slice(0,20)||undefined,name,date,close,pct:n('pct_chg'),ret5:n('ret_5d'),ret20:n('ret_20d'),ret60:n('ret_60d'),
      vsMa20:n('vs_ma20'),vsMa60:n('vs_ma60'),offHigh60:n('off_high_60d')})]
  }).slice(0,maxIndices)
}

// A holder's name in at most 60 characters. A bracket the cut left open goes with what follows it: the texts made of
// these names are read back by their brackets.
function holderName(value){
  const name=plain(value).slice(0,60), open=[]
  for(let i=0;i<name.length;i++)if(name[i]==='（')open.push(i);else if(name[i]==='）')open.pop()
  return open.length?name.slice(0,open[0]).trim()||name.replaceAll('（',''):name
}
const holdingStates=new Set(['new','raised','cut','unchanged'])
/**
 * Who holds a stock as disclosed by the research date (protocol 6.18), as one
 * row: the ten largest holders of the float at the newest period against the
 * one before, who left that list, the largest holder of all shares, and the
 * holder counts, the newest first. A row counts from the day it was
 * announced, not from the period it is about; `date` is the newest of those
 * days. Shares, and percent. null when nothing had been disclosed.
 */
export function holderRow(rows,symbol,asOf){
  const list=(Array.isArray(rows)?rows:[]).flatMap(r=>{
    const end=dashed(r?.end_date), published=dashed(r?.ann_date)
    return end&&published&&published<=asOf&&end<=asOf&&r.ts_code===symbol?[{r,end,published}]:[]
  })
  // One period of a list: what its holders have together and each of them, the largest first.
  const periods=name=>{
    const own=list.filter(x=>x.r.list===name)
    return [...new Set(own.map(x=>x.end))].sort().reverse().slice(0,2).map(end=>{
      const at=own.filter(x=>x.end===end), n=key=>num(at[0].r[key])
      const holders=at.flatMap(({r})=>{
        const who=holderName(r.holder_name), amount=num(r.hold_amount)
        return who&&amount>0?[known({name:who,amount,ratio:num(name==='float'?r.hold_float_ratio:r.hold_ratio),
          change:num(r.hold_change),status:holdingStates.has(r.status)?r.status:undefined,gone:r.status==='gone'||undefined})]:[]
      }).slice(0,10)
      return known({end,published:at[0].published,ratio:n('top_ratio'),ratioChange:n('top_ratio_change'),factor:n('share_factor'),holders})
    }).filter(period=>period.holders.length)
  }
  const [float,before]=periods('float'), [all]=periods('all')
  const counts=list.filter(x=>x.r.list==='count'&&num(x.r.holder_num)>0).sort((a,b)=>b.end.localeCompare(a.end)).slice(0,8)
    .map(({r,end,published})=>known({end,published,num:num(r.holder_num),change:num(r.holder_num_change),changePct:num(r.holder_num_change_pct)}))
  if(!float&&!counts.length)return null
  return known({date:[float,all,counts[0]].map(x=>x?.published??'').sort().at(-1),
    float:float&&known({...float,before:before&&known({end:before.end,ratio:before.ratio,gone:before.holders.filter(h=>h.gone).map(({name,amount,ratio})=>known({name,amount,ratio}))})}),
    all:all&&known({end:all.end,ratio:all.ratio,largest:all.holders[0]}),counts})
}

/** Evidence rows in the same shape the public source gives. */
const slotPattern=/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/
/** The service's shared briefs (盘前早报, 午间快报, 收盘晚报, 夜间要闻), newest first; anything malformed is dropped. */
export function briefRows(rows){
  return (Array.isArray(rows)?rows:[]).flatMap(r=>{
    const slot=typeof r?.slot==='string'&&slotPattern.test(r.slot)?r.slot:undefined
    const kind=plain(r?.kind).slice(0,12), title=plain(r?.title).slice(0,60)
    const content=typeof r?.content==='string'?r.content.replace(/<[^>]*>/g,'').replace(/\r\n?/g,'\n').trim().slice(0,4000):''
    return slot&&kind&&title&&content?[{slot,kind,title,content}]:[]
  }).sort((a,b)=>b.slot.localeCompare(a.slot))
}

const githubName=/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/
// How the project was supported: with money, with model quota, or with work on the code.
const sponsorKinds=['money','token','code']
// A small picture carried in the list itself, so that showing it asks nothing of any other site.
const sponsorPicture=/^data:image\/(?:png|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/
/**
 * Those the project thanks, as the service lists them, newest first; anything
 * malformed is dropped. An entry is a name and a day, and at most a GitHub
 * account, a short note (whose model quota it was, or what the work was) and
 * a small picture.
 */
export function sponsorRows(rows){
  return (Array.isArray(rows)?rows:[]).flatMap(r=>{
    const kind=sponsorKinds.includes(r?.kind)?r.kind:undefined
    const name=plain(r?.name).slice(0,40), provider=plain(r?.provider).slice(0,40)
    const day=typeof r?.day==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(r.day)?r.day:undefined
    const github=typeof r?.github==='string'&&githubName.test(r.github)?r.github:undefined
    const avatar=typeof r?.avatar==='string'&&r.avatar.length<=120_000&&sponsorPicture.test(r.avatar)?r.avatar:undefined
    return kind&&name&&day?[{kind,name,day,...(github&&{github}),...(provider&&{provider}),...(avatar&&{avatar})}]:[]
  }).slice(0,500)
}

// How long an extra kind of evidence is waited for: it is not worth holding a study up.
const extraWaitMs=8_000
export function cloudEvidence(client,{waitMs=extraWaitMs}={}) {
  const tag=rows=>({rows,source:cloudSource})
  /**
   * The main indices at their newest session on or before the research date
   * (protocol 6.11). The whole market's, so they cost no unit; an extra, so a
   * failure here is the caller's alone and says nothing about the service.
   */
  const mainIndices=async({asOf},signal)=>indexRows(await client.get('/v1/indices',{end_date:compact(asOf)},signal,{optional:true,quiet:true}),asOf)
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
      const rows=await client.get('/v1/anns',{ts_code:symbol,start_date:compact(begin),end_date:compact(asOf)},signal,{optional:true})
      return tag(rows.flatMap(r=>{
        const date=dashed(r.ann_date), title=plain(r.title)
        return date&&title&&date<=asOf?[{id:shortHash(typeof r.url==='string'&&r.url?r.url:symbol+date+title),date,title,kind:plain(r.ann_type)||undefined}]:[]
      }).sort((a,b)=>b.date.localeCompare(a.date)))
    },
    // In the order the service gives them: what is most about the stock comes first.
    async news({symbol,asOf},signal) {
      const begin=dayOf(Date.parse(asOf)-30*86_400_000)
      const rows=await client.get('/v1/news',{ts_code:symbol,start_date:compact(begin),end_date:compact(asOf)},signal,{optional:true})
      return tag(rows.flatMap(r=>{
        const date=typeof r.datetime==='string'?r.datetime.slice(0,10):undefined, title=plain(r.title)
        return validDay(date)&&title&&date<=asOf?[{id:shortHash(r.datetime+title),date,title,source:plain(r.src)||undefined,text:plain(r.content),url:webLink(r.url)}]:[]
      }))
    },
    /**
     * Who holds the stock, as one row: see holderRow. A service from before it answers 404, which the caller takes for "not offered".
     * A quiet call is one made for the holders alone: its failure is the caller's and says nothing about the service.
     */
    async holders({symbol,asOf},signal,{quiet=false}={}) {
      const row=holderRow(await client.get('/v1/holders',{ts_code:symbol,end_date:compact(asOf)},signal,{optional:true,quiet}),symbol,asOf)
      return tag(row?[row]:[])
    },
    /** daily_basic: valuation and turnover per trading day. */
    async valuation({symbol,asOf,days=90},signal) {
      const begin=dayOf(Date.parse(asOf)-days*86_400_000)
      const rows=await client.get('/v1/daily_basic',{ts_code:symbol,start_date:compact(begin),end_date:compact(asOf)},signal,{optional:true})
      return tag(rows.flatMap(r=>{
        const date=dashed(r.trade_date)
        if(!date||date>asOf||r.ts_code!==symbol)return []
        return [{date,close:num(r.close),turnover:num(r.turnover_rate),turnoverFree:num(r.turnover_rate_f),volumeRatio:num(r.volume_ratio),
          pe:num(r.pe),peTtm:num(r.pe_ttm),pb:num(r.pb),psTtm:num(r.ps_ttm),dividendTtm:num(r.dv_ttm),
          totalMv:num(r.total_mv),circMv:num(r.circ_mv)}]
      }).sort((a,b)=>b.date.localeCompare(a.date)))
    },
    /**
     * The ex-rights days from start to end, as {date,preClose}. On such a day
     * the exchange restates the previous close for a dividend or new shares,
     * so a session's pre_close differs from the close of the session before
     * it. null when the service does not send pre_close: the caller then
     * cannot tell, which is not the same as there being none.
     */
    async exRights({symbol,start,end},signal) {
      // A few sessions earlier, so the first one in range has a session before it.
      const begin=dayOf(Date.parse(start)-15*86_400_000)
      const rows=await client.get('/v1/daily',{ts_code:symbol,start_date:compact(begin),end_date:compact(end)},signal)
      const bars=rows.flatMap(r=>{
        const date=dashed(r.trade_date), close=num(r.close)
        return date&&close>0&&r.ts_code===symbol?[{date,close,preClose:num(r.pre_close)}]:[]
      }).sort((a,b)=>a.date.localeCompare(b.date))
      if(!bars.length||bars.some(bar=>!(bar.preClose>0)))return null
      // Prices are quoted to the cent, so half a cent separates a restated close from the same one.
      return bars.flatMap((bar,i)=>i&&bar.date>=start&&bar.date<=end&&Math.abs(bar.preClose-bars[i-1].close)>0.005
        ?[{date:bar.date,preClose:bar.preClose}]:[])
    },
    /** moneyflow: buys and sells by order size per trading day, amounts in 万元. */
    async moneyflow({symbol,asOf,days=45},signal) {
      const begin=dayOf(Date.parse(asOf)-days*86_400_000)
      const rows=await client.get('/v1/moneyflow',{ts_code:symbol,start_date:compact(begin),end_date:compact(asOf)},signal,{optional:true})
      return tag(rows.flatMap(r=>{
        const date=dashed(r.trade_date)
        if(!date||date>asOf||r.ts_code!==symbol)return []
        const net=size=>{const b=num(r['buy_'+size+'_amount']),s=num(r['sell_'+size+'_amount']);return b!==undefined&&s!==undefined?b-s:undefined}
        return [{date,small:net('sm'),medium:net('md'),large:net('lg'),extraLarge:net('elg'),net:num(r.net_mf_amount)}]
      }).sort((a,b)=>b.date.localeCompare(a.date)))
    },
    /**
     * Who traded the stock as the exchanges publish it, as one row: see tradingFactsRow. A service from before it answers
     * 404, "not offered". An extra: not waited for as long as the rest, and a failure here is the caller's alone and says
     * nothing about the service. While a refusal stands it is not asked for, like all that counts a stock.
     */
    async tradingFacts({symbol,asOf},signal) {
      const row=tradingFactsRow(await client.get('/v1/trading_facts',{ts_code:symbol,end_date:compact(asOf)},AbortSignal.any([...(signal?[signal]:[]),AbortSignal.timeout(waitMs)]),{optional:true,quiet:true}),symbol,asOf)
      return tag(row?[row]:[])
    },
    /**
     * Where the float was last bought (筹码分布) at the last session on or
     * before the research date: one row, worked out here from about three
     * years of the stock's own sessions and their turnover. The same stock
     * and day as the rest of a study, so it spends no further unit. No row
     * when too few sessions state their turnover.
     */
    async chips({symbol,asOf,days=1100},signal) {
      const range={ts_code:symbol,start_date:compact(dayOf(Date.parse(asOf)-days*86_400_000)),end_date:compact(asOf)}
      const bars=await client.get('/v1/daily',range,signal)
      const basics=await client.get('/v1/daily_basic',range,signal,{optional:true})
      const turnover=new Map(basics.flatMap(r=>{
        const date=dashed(r.trade_date)
        return date&&r.ts_code===symbol?[[date,num(r.turnover_rate)]]:[]
      }))
      const row=chipDistribution(bars.flatMap(r=>{
        const date=dashed(r.trade_date)
        if(!date||date>asOf||r.ts_code!==symbol)return []
        return [{date,high:num(r.high),low:num(r.low),close:num(r.close),preClose:num(r.pre_close),turnover:turnover.get(date)}]
      }))
      return tag(row?[row]:[])
    },
    /**
     * The market, the boards the stock is in and the stock inside each, at the
     * last session on or before the research date (protocol 6.8). A board is a
     * concept when the service holds concept members, the industry otherwise;
     * the service sends one row per board, the strongest first. Percentages
     * in percent, 主力 net in 万元, the market's turnover in 亿元. The main
     * indices come from their own endpoint and are added when it answers. A
     * service from before the turnover and limit-up columns or the indices
     * gives the same row as it always did.
     */
    async context({symbol,asOf},signal) {
      const rows=await client.get('/v1/market_context',{ts_code:symbol,end_date:compact(asOf)},signal,{optional:true})
      const first=rows[0], date=dashed(first?.trade_date)
      if(!date||date>asOf||first.ts_code!==symbol)return tag([])
      const n=(r,key)=>num(r[key])
      const m=key=>n(first,key)
      const boards=rows.filter(r=>r.ts_code===symbol&&r.trade_date===first.trade_date&&plain(r.board)&&Number.isFinite(num(r.brd_count))).map(r=>({
        code:plain(r.board_code)||undefined,name:plain(r.board),count:n(r,'brd_count'),total:n(r,'brd_total'),
        upPct:n(r,'brd_up_pct'),medianPct:n(r,'brd_median_pct_chg'),upBig:n(r,'brd_up_big'),
        median5:n(r,'brd_median_ret_5d'),median20:n(r,'brd_median_ret_20d'),rank5:n(r,'brd_rank_5d'),rank20:n(r,'brd_rank_20d'),
        mainNet5:n(r,'brd_main_net_5d'),mainRank:n(r,'brd_main_net_rank_5d'),mainTotal:n(r,'brd_main_net_total'),mainUp:n(r,'brd_main_net_up'),mainCount:n(r,'brd_main_net_count'),
        mainTop:n(r,'brd_main_net_top'),mainTopSelf:r.brd_main_net_top_code===symbol,
        peMedian:n(r,'brd_pe_ttm_median'),peCount:n(r,'brd_pe_count'),pbMedian:n(r,'brd_pb_median'),pbCount:n(r,'brd_pb_count'),
        rank20In:n(r,'stk_rank_20d'),rankCount:n(r,'stk_rank_count'),peers5:n(r,'peers_median_ret_5d'),peers20:n(r,'peers_median_ret_20d'),
        peRank:n(r,'stk_pe_rank'),pbRank:n(r,'stk_pb_rank')}))
      // Whatever goes wrong with the indices, the context stands without them.
      const indices=await mainIndices({asOf},signal).catch(()=>[])
      return tag([{date,sessions:m('sessions'),
        market:marketFigures(first),
        kind:first.board_kind==='concept'?'concept':'industry',asOf:dashed(first.board_as_of),
        // an industry too small to summarise is still named
        named:boards.length?undefined:plain(first.board)||undefined,
        stock:{ret5:m('stk_ret_5d'),ret20:m('stk_ret_20d'),pe:m('stk_pe_ttm'),pb:m('stk_pb')},
        boards,...(indices.length?{indices}:{})}])
    },
    /**
     * The main indices at their newest session on or before the research date
     * (protocol 6.11). The whole market's, so they cost no unit; an extra, so a
     * failure here says nothing about the service.
     */
    indices:mainIndices,
    async stocks(signal) {
      const rows=await client.get('/v1/stock_basic',{},signal)
      return rows.flatMap(r=>validBaoSymbol(r.ts_code)&&plain(r.name)?[{symbol:r.ts_code,name:plain(r.name)}]:[])
    },
  }
}
