import {parseChart} from './client-api.ts'
import type {TerminalChart} from './TradingTerminal'
export type SavedChart=TerminalChart&{lastBarDate:string;snapshotVersion?:string}
export const MAX_PACKET_BYTES=48_000
export type Snapshot={symbol:string;asOf:string;version:string;importedAt:string;source:'operator'|'import'|'baostock';coverage:Record<string,'available'|'missing'>;hasChart:boolean}
export type MarketSyncRun={at:string;trigger:'schedule'|'manual';status:'done'|'failed';date?:string;listed?:number;saved?:number;skipped?:number;failed?:number;complete?:boolean;code?:string}
export type MarketSync={available:boolean;enabled:boolean;time:string;running:boolean;last:MarketSyncRun|null}
export type AnalystChoice={selected:readonly string[];all:readonly string[];saved:boolean;rounds:1|2}
export type CloudAccount={plan?:string;planName?:string;limit?:number;remaining?:number;resetAt?:string;expiresAt?:string;
  promo?:boolean;purchasable?:boolean;marketList?:boolean;earlyUser?:boolean;discountPercent?:number;email?:string}
export type CloudState={enabled:boolean;keyed:boolean;ownKey?:boolean;email?:string;state:'unused'|'ok'|'error'|'off';code?:string;at?:string;resetAt?:string;limit?:number;remaining?:number;
  account?:CloudAccount;upgradeUrl?:string}
export type DataView={configured:boolean;sourceConfigured:boolean;bars:{configured:boolean;source:string|null};marketSync:MarketSync;analysts:AnalystChoice;cloud:CloudState;latest:Snapshot|null;snapshots:readonly Snapshot[];lastAttempt:null|{at:string;status:string;code?:string;activeSnapshot?:Pick<Snapshot,'symbol'|'asOf'|'version'>}}
export type DataAction={action:'sync'}|{action:'import';packet:unknown}|{action:'market_schedule';enabled:boolean;time:string}|{action:'market_sync'}|{action:'analysts';selected:readonly string[]}|{action:'debate';rounds:1|2}|{action:'login_code';email:string}|{action:'login';email:string;code:string}|{action:'logout'}|{action:'cloud_key';key:string}
const messages:Record<string,string>={EVIDENCE_UNAVAILABLE:'这只股票这一天的资料没取到。',MARKET_INVALID_INPUT:'请检查股票代码和截至日期。',DATA_NOT_CONFIGURED:'DSH 还没有设置数据保存位置，请联系部署的人。',SOURCE_NOT_CONFIGURED:'请先在 DSH 设置本地投研资料文件。',INVALID_PACKET:'快照未通过校验，请检查授权 JSON 格式。',SOURCE_UNAVAILABLE:'配置的本地源无法读取。',INVALID_INPUT:'提交内容无效。',DATA_CAPACITY:'快照库已满（128 份），本次未写入；已有快照保留。',FORBIDDEN:'当前会话无权打开设置。',DATA_UNAVAILABLE:'暂时无法读取 DSH 的数据目录。',OWNER_REQUIRED:'当前会话无权打开设置。',UNAUTHORIZED:'当前会话无权打开设置。',MARKET_SYNC_UNAVAILABLE:'云端数据服务开通后才能同步全市场。',MARKET_SYNC_RUNNING:'全市场同步正在进行，请稍后。',MARKET_SOURCE_UNAVAILABLE:'云端数据服务暂时读不到，已有缓存不受影响。',INVALID_ANALYSTS:'至少保留一位分析师。',CLOUD_PLAN_REQUIRED:'这项功能需要升级套餐。',CLOUD_QUOTA_EXHAUSTED:'今天的数据额度用完了。',CLOUD_AUTH_FAILED:'登录已失效，请重新登录。',CLOUD_UNAVAILABLE:'云端数据服务暂时连不上，请稍后再试。',CLOUD_NOT_CONFIGURED:'云端数据服务还没开通。',CLOUD_EMAIL_INVALID:'邮箱格式不对，请检查一下。',CLOUD_CODE_INVALID:'验证码不对或已过期，请检查邮件里的 6 位数字，或重新获取。',CLOUD_CODE_LOCKED:'验证码输错太多次了，请重新获取。',CLOUD_CODE_TOO_SOON:'刚发过验证码，请 1 分钟后再试。',CLOUD_CODE_LIMIT:'今天获取验证码的次数用完了，明天再试。',CLOUD_MAIL_FAILED:'验证码邮件没发出去，请稍后再试。',CLOUD_RATE_LIMITED:'操作太频繁了，请过一会儿再试。',CLOUD_NO_PLAN:'这个邮箱还没有购买套餐。可以先点“升级套餐”购买，付款时用同一个邮箱。',CLOUD_DEVICE_LIMIT:'这个账户登录的电脑已经满了。可以在购买页的账户里移除一台，或用邮箱登录（会自动腾出最久没用的那台）。',CLOUD_KEY_INVALID:'key 格式不对，请检查是否完整复制。',MARKET_NOT_CLOSED:'云端给的是还没收盘的数据，这次没有存。16:00 以后再同步。'}
export class DataRefusal extends Error {readonly code:string
  constructor(code:string){super(Object.hasOwn(messages,code)?messages[code]:'DSH 未确认这次操作。');this.code=code}
  get denied(){return ['UNAUTHORIZED','OWNER_REQUIRED','FORBIDDEN'].includes(this.code)}
}
const obj=(v:unknown):Record<string,unknown>|null=>v!==null&&typeof v==='object'&&!Array.isArray(v)?v as Record<string,unknown>:null
const str=(v:unknown):v is string=>typeof v==='string'
const statuses=['saved','unchanged','historical_duplicate','failed']
// What each analyst seat is given by the automatic evidence, and what it lacks.
export const analystInfo:Readonly<Record<string,{label:string;data:string;limit?:string}>>={
  market_analyst:{label:'市场走势',data:'日线行情、估值'},
  volume_price_analyst:{label:'量价关系',data:'日线行情、资金流向'},
  fundamentals_analyst:{label:'基本面',data:'财务业绩、估值、公司公告'},
  news_analyst:{label:'新闻',data:'新闻、公司公告'},
  smart_money_analyst:{label:'资金动向',data:'资金流向、日线行情'},
  social_media_analyst:{label:'舆情',data:'新闻、公司公告',limit:'没有股吧、社交媒体数据源，只能从新闻和公告推断。'},
  macro_analyst:{label:'宏观与行业',data:'日线行情、估值、财务业绩、新闻',limit:'没有专门的宏观和行业数据。'},
}
const analystPattern=/^[a-z_]{1,40}$/
// The purchase page lives on the data service; open only its own https page.
function safeUpgrade(value:unknown){
  if(!str(value))return undefined
  try{
    const url=new URL(value)
    return (url.protocol==='https:'||url.protocol==='http:'&&/^(?:localhost|127\.0\.0\.1)$/.test(url.hostname))&&
      url.pathname.endsWith('/upgrade')&&!url.username&&!url.password?url.href:undefined
  }catch{return undefined}
}
// max (旗舰版) is not sold for now; it is named only so an account that has it reads right.
const planNames:Record<string,string>={free:'免费',pro:'专业版',max:'旗舰版',promo:'限时免费'}
export const planName=(plan:string|undefined,name?:string)=>name?name:!plan?'':Object.hasOwn(planNames,plan)?planNames[plan]:plan
const email=(v:unknown)=>str(v)&&v.length<=254&&/^[^\s@<>"]+@[^\s@<>"]+$/.test(v)?v:undefined
function parseAccount(raw:unknown):CloudAccount|undefined{
  const a=obj(raw)
  if(!a)return undefined
  const time=(v:unknown)=>str(v)&&Number.isFinite(Date.parse(v))?v:undefined
  const flag=(v:unknown)=>typeof v==='boolean'?v:undefined
  const name=str(a.planName)?a.planName.replace(/[<>]/g,'').trim().slice(0,20):''
  const pct=count(a.discountPercent)
  const out:CloudAccount={plan:str(a.plan)&&/^[a-z0-9_-]{1,40}$/.test(a.plan)?a.plan:undefined,
    limit:count(a.limit),remaining:count(a.remaining),resetAt:time(a.resetAt),expiresAt:time(a.expiresAt)}
  if(name)out.planName=name
  for(const k of ['promo','purchasable','marketList','earlyUser'] as const){const v=flag(a[k]);if(v!==undefined)out[k]=v}
  if(pct!==undefined&&pct>0&&pct<100)out.discountPercent=pct
  const mail=email(a.email);if(mail)out.email=mail
  return out
}
export function parseCloud(raw:unknown):CloudState{
  const c=obj(raw)
  if(c?.enabled!==true)return {enabled:false,keyed:false,state:'off'}
  const state=c.state==='ok'||c.state==='error'||c.state==='unused'?c.state:'unused'
  const time=(v:unknown)=>str(v)&&Number.isFinite(Date.parse(v))?v:undefined
  const mail=email(c.email)
  return {enabled:true,keyed:c.keyed===true,...(c.ownKey===true?{ownKey:true}:{}),...(mail?{email:mail}:{}),state,
    code:str(c.code)&&/^CLOUD_[A-Z_]{1,40}$/.test(c.code)?c.code:undefined,
    at:time(c.at),resetAt:time(c.resetAt),limit:count(c.limit),remaining:count(c.remaining),
    account:parseAccount(c.account),upgradeUrl:safeUpgrade(c.upgradeUrl)}
}
/** Whether to offer the purchase page: hidden while the service says buying is closed (free period, no payment yet). */
export const canBuy=(cloud:CloudState)=>!!cloud.upgradeUrl&&cloud.account?.purchasable!==false
/** One plain line about the data service for the owner. */
export function cloudText(cloud:CloudState){
  if(!cloud.enabled)return ''
  const reset=cloud.resetAt?'，'+new Date(cloud.resetAt).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false})+' 恢复':''
  switch(cloud.code){
    case 'CLOUD_QUOTA_EXHAUSTED':return '今天的'+(cloud.keyed?'':'免费')+'额度用完了'+reset+'。升级套餐可以多研究几只。'
    case 'CLOUD_AUTH_FAILED':return cloud.ownKey?'登录已失效（套餐到期或 key 被撤销），请退出后重新登录。':'云端没有接受部署时设置的 key，请联系部署的人。'
    case 'CLOUD_DEVICE_LIMIT':return '这个账户登录的电脑已经满了。用邮箱重新登录会自动腾出最久没用的那台。'
    case 'CLOUD_UNAVAILABLE':return '云端数据服务暂时连不上，稍后会自动再试。'
    case 'CLOUD_NOT_CONFIGURED':return '云端数据服务还没开通，暂时取不到数据。'
    case 'CLOUD_PLAN_REQUIRED':return '有的功能需要升级套餐才能用。'
  }
  const limit=cloud.account?.limit??cloud.limit, remaining=cloud.account?.remaining??cloud.remaining
  const left=remaining!==undefined&&limit!==undefined?'今天还能取 '+remaining+'/'+limit+' 只股票。':''
  const name=planName(cloud.account?.plan,cloud.account?.planName)
  if(cloud.account?.promo&&!cloud.ownKey)return '现在是限时免费期，不用登录。'+left
  const plan=name?'当前套餐：'+name+'。':''
  return '数据由 TradingAgents 云端提供，'+(cloud.ownKey?(cloud.email?'用的是 '+cloud.email+' 的套餐额度。':'用的是你的套餐额度。'):cloud.keyed?'用的是部署时设置的额度。':'现在用的是免费额度，不用登录。')+plan+left
}
export function parseAnalysts(raw:unknown):AnalystChoice{
  const a=obj(raw)
  const ids=(v:unknown)=>Array.isArray(v)?[...new Set(v.filter((id):id is string=>str(id)&&analystPattern.test(id)))]:[]
  const all=ids(a?.all)
  return {all,selected:ids(a?.selected).filter(id=>all.includes(id)),saved:a?.saved===true,rounds:a?.rounds===2?2:1}
}
const count=(v:unknown)=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0?v:undefined
const syncTime=(v:unknown):v is string=>str(v)&&/^(?:1[6-9]|2[0-3]):[0-5]\d$/.test(v)
export function parseMarketSync(raw:unknown):MarketSync{
  const m=obj(raw), l=obj(m?.last)
  const last:MarketSyncRun|null=l&&str(l.at)&&Number.isFinite(Date.parse(l.at))&&(l.trigger==='schedule'||l.trigger==='manual')&&(l.status==='done'||l.status==='failed')
    ?{at:l.at,trigger:l.trigger,status:l.status,date:str(l.date)&&/^\d{4}-\d\d-\d\d$/.test(l.date)?l.date:undefined,
      listed:count(l.listed),saved:count(l.saved),skipped:count(l.skipped),failed:count(l.failed),
      complete:typeof l.complete==='boolean'?l.complete:undefined,code:str(l.code)?l.code:undefined}:null
  return {available:m?.available===true,enabled:m?.enabled===true,time:syncTime(m?.time)?m.time:'16:30',running:m?.running===true,last}
}
export function parseDataView(raw:unknown):DataView {
  const v=obj(raw)
  if(!v||v.ok!==true||typeof v.configured!=='boolean'||typeof v.sourceConfigured!=='boolean')throw new Error('DSH 返回了无法核实的数据状态。')
  const barState=obj(v.bars)
  const bars={configured:barState?.configured===true,
    source:str(barState?.source)&&/^[A-Za-z0-9 ._-]{1,40}$/.test(barState.source)?barState.source:null}
  function snapshot(rawSnapshot:unknown):Snapshot|null {
    const s=obj(rawSnapshot), coverage=obj(s?.coverage)
    if(!s||!str(s.symbol)||!str(s.asOf)||!str(s.version)||!str(s.importedAt)||!Number.isFinite(Date.parse(s.importedAt))||(s.source!=='operator'&&s.source!=='import'&&s.source!=='baostock')||typeof s.hasChart!=='boolean'||!coverage)return null
    return {symbol:s.symbol,asOf:s.asOf,version:s.version,importedAt:s.importedAt,source:s.source,coverage:Object.fromEntries(Object.entries(coverage).filter((row):row is [string,'available'|'missing']=>row[1]==='available'||row[1]==='missing')),hasChart:s.hasChart}
  }
  const latest=snapshot(v.latest)
  if(v.latest!==null&&!latest)throw new Error('DSH 返回了无法核实的快照。')
  const a=obj(v.lastAttempt)
  const rawHistory=Array.isArray(v.snapshots)?v.snapshots:[]
  const snapshots=rawHistory.flatMap(item=>snapshot(item)??[])
  const digest=(value:unknown):value is string=>str(value)&&/^[a-f0-9]{64}$/.test(value)
  let activeSnapshot:Pick<Snapshot,'symbol'|'asOf'|'version'>|undefined
  if(a?.status==='historical_duplicate'&&digest(a.matchedSha256)&&digest(a.activeSha256)&&a.matchedSha256!==a.activeSha256){
    const matched=snapshot(rawHistory.find(item=>obj(item)?.sha256===a.matchedSha256))
    const active=snapshot(rawHistory.find(item=>obj(item)?.sha256===a.activeSha256))
    if(matched&&active&&matched.symbol===active.symbol&&matched.asOf===active.asOf){
      const {symbol,asOf,version}=active
      activeSnapshot={symbol,asOf,version}
    }
  }
  const lastAttempt=a&&str(a.at)&&Number.isFinite(Date.parse(a.at))&&str(a.status)&&statuses.includes(a.status)?{at:a.at,status:a.status,code:str(a.code)?a.code:undefined,activeSnapshot}:null
  return {configured:v.configured,sourceConfigured:v.sourceConfigured,bars,marketSync:parseMarketSync(v.marketSync),analysts:parseAnalysts(v.analysts),cloud:parseCloud(v.cloud),latest,snapshots,lastAttempt}
}
export function marketRunText(run:MarketSyncRun){
  const head=new Date(run.at).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false})+' · '+(run.trigger==='schedule'?'定时':'手动')+'同步'
  if(run.status==='failed')return head+'没有完成：'+new DataRefusal(run.code??'').message
  return head+'完成：'+(run.date?run.date+' 收盘数据，':'')+'存入 '+(run.saved??0)+' 只'+
    (run.listed!==undefined?'（行情源列出 '+run.listed+' 只，停牌或无效的跳过）':'')+
    (run.failed?'，'+run.failed+' 只写入失败':'')+(run.complete===false?'，中途停止':'')+'。'
}
export type Brief={slot:string;kind:string;title:string;content:string}
const briefSlot=/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/
export function parseBriefs(raw:unknown):readonly Brief[]{
  const list=Array.isArray(obj(raw)?.briefs)?(obj(raw)!.briefs as unknown[]):[]
  return list.flatMap(item=>{
    const b=obj(item)
    return b&&str(b.slot)&&briefSlot.test(b.slot)&&str(b.kind)&&str(b.title)&&str(b.content)
      ?[{slot:b.slot,kind:b.kind.slice(0,12),title:b.title.slice(0,60),content:b.content.slice(0,4000)}]:[]
  })
}
export function createDataClient(request:typeof fetch=(url,options)=>fetch(url,options)){
  async function call(action?:DataAction,signal?:AbortSignal) {
    const deadline=AbortSignal.timeout(12_000)
    const response=await request('/api/tradingagents/data',{credentials:'same-origin',cache:'no-store',signal:signal?AbortSignal.any([signal,deadline]):deadline,...(action?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(action)}:{})})
    if(response.status===401||response.status===403)throw new DataRefusal(response.status===401?'UNAUTHORIZED':'FORBIDDEN')
    const raw=obj(await response.json().catch(()=>null))
    if(raw?.ok===false)throw new DataRefusal(str(raw.code)?raw.code:'')
    if(!response.ok)throw new Error('DSH 未确认这次操作。')
    return parseDataView(raw)
  }
  async function chart(symbol:string,asOf:string,signal?:AbortSignal):Promise<SavedChart|null>{
    // Missing closed days may be fetched from the provider before the reply.
    const deadline=AbortSignal.timeout(65_000)
    const response=await request('/api/tradingagents/data?'+new URLSearchParams({symbol,asOf}),{credentials:'same-origin',cache:'no-store',signal:signal?AbortSignal.any([signal,deadline]):deadline})
    if(response.status===401||response.status===403)throw new DataRefusal(response.status===401?'UNAUTHORIZED':'FORBIDDEN')
    const raw=obj(await response.json().catch(()=>null))
    if(raw?.ok===false)throw new DataRefusal(str(raw.code)?raw.code:'')
    if(!response.ok||raw?.ok!==true)throw Error('暂时无法读取日线。')
    if(raw.chart===null)return null
    const value=obj(raw.chart), chart=parseChart(value,symbol,asOf)
    const lastBarDate=chart?.bars.at(-1)?.date
    if(!chart||!lastBarDate)throw Error('DSH 返回了无法核实的日线。')
    return {...chart,lastBarDate,snapshotVersion:str(value?.snapshotVersion)?value.snapshotVersion:undefined}
  }
  async function briefs(signal?:AbortSignal):Promise<readonly Brief[]>{
    const deadline=AbortSignal.timeout(25_000)
    const response=await request('/api/tradingagents/data?briefs=1',{credentials:'same-origin',cache:'no-store',signal:signal?AbortSignal.any([signal,deadline]):deadline})
    if(response.status===401||response.status===403)throw new DataRefusal(response.status===401?'UNAUTHORIZED':'FORBIDDEN')
    const raw=obj(await response.json().catch(()=>null))
    if(raw?.ok===false)throw new DataRefusal(str(raw.code)?raw.code:'')
    if(!response.ok||raw?.ok!==true)throw Error('暂时读不到资讯。')
    return parseBriefs(raw)
  }
  return {chart,briefs,read:(signal?:AbortSignal)=>call(undefined,signal),act:(input:DataAction,signal?:AbortSignal)=>call(input,signal)}
}

const coreCoverage = new Map([
  ['market',['market','market_analyst','daily']],
  ['fundamentals',['fundamentals','fundamentals_analyst','financials']],
  ['news',['news','news_analyst']],
  ['smart_money',['smart_money','smart_money_analyst','fund_flow','capital_flow']],
])
type CoverageState='available'|'missing'|'undeclared'
export function coverageRows(latest:Snapshot|null|undefined):readonly [string,CoverageState][] {
  const declared=new Map(Object.entries(latest?.coverage??{}))
  const rows:[string,CoverageState][]=[]
  for(const [key,aliases] of coreCoverage){
    const values=aliases.flatMap(alias=>{const value=declared.get(alias);declared.delete(alias);return value?[value]:[]})
    const value=values[0]??(key==='market'&&latest?.hasChart?'available':'undeclared')
    rows.push([key,value])
  }
  return [...rows,...declared]
}

