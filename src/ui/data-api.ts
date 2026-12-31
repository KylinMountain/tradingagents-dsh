import {blockedText,refusalDetail,usedUp,wayOn} from '../host/allowance.mjs'
import {ownerHorizonIds, type OwnerHorizon} from './terminal-model.ts'
export type ResearchMode='quick'|'standard'|'full'
const allModes:readonly ResearchMode[]=['quick','standard','full']
/** `modes`: the modes this Host offers. */
/** `horizons`: what the next study looks at, the short term, the medium and long term, or both. */
/** How the next study is run: the owner's choices, or the defaults. The Host sends it under `analysts`, the field's name from when it also listed analyst seats. */
export type AnalystChoice={rounds:1|2;mode:ResearchMode;modes:readonly ResearchMode[];horizons:readonly OwnerHorizon[]}
/** What the service says about an allowance: which of the day's and the month's is nearer its end, whose it is, and what would raise it. */
export type AllowanceDetail={period?:'day'|'month';scope?:'device'|'account'|'network';resetAt?:string;signIn?:boolean;signInLimits?:{day?:number;month?:number};planRaises?:boolean;purchasable?:boolean}
export type Pool={limit:number;remaining:number;resetAt:string}
export type CloudAccount=AllowanceDetail&{day?:Pool;month?:Pool;plan?:string;planName?:string;limit?:number;remaining?:number;resetAt?:string;expiresAt?:string;
  promo?:boolean;purchasable?:boolean;marketList?:boolean;earlyUser?:boolean;discountPercent?:number;email?:string}
/** The plan the service sells now, beside what is free. Prices are in 分; `cents` is the first period's, `listCents` every later one's. */
export type CloudOffer={free:{daily:number;monthly?:number;computers:number};signedIn?:{daily:number;monthly?:number};
  plan:{name:string;cents:number;listCents:number;days:number;daily:number;monthly?:number;computers:number}}
export type CloudState=AllowanceDetail&{enabled:boolean;keyed:boolean;ownKey?:boolean;email?:string;state:'unused'|'ok'|'error'|'off';code?:string;at?:string;resetAt?:string;limit?:number;remaining?:number;
  account?:CloudAccount;offer?:CloudOffer;purchasable?:boolean;upgradeUrl?:string}
/** Where a licence found in the environment stands with the service; absent when the installation has none. */
export type LicenseState={state:'granted'|'refused'|'unverified'|'unchecked';code?:string;expiresAt?:string;stance?:false}
/** The version of the plugin that runs, and a newer one that can be installed when the Host has learned of one. off: the Host was told not to look. */
export type UpdateState={current:string;latest?:string;off?:true}
export type ModelRoute={provider:string;model:string}
/** The model studies run on. current: the one DSH is set to; chosen: the owner's own, or null while studies follow DSH; missing: DSH no longer has it; unread: its levels could not be read just now.
 * pinned: the operator fixed it. efforts: the reasoning levels DSH offers for the model a study would use, least first; none when DSH knows of none.
 * effort: the level for every seat, or auto; seats: the seats given one of their own. */
export type ModelChoice={current:ModelRoute|null;chosen:ModelRoute|null;missing?:true;pinned?:true;unread?:true;
  providers:readonly {id:string;name:string;models:readonly {id:string;name:string}[]}[];efforts:readonly string[];effort:string;seats:Readonly<Record<string,string>>}
/** book: the installation keeps strategy books; said only by a Host whose licence carries them. */
export type DataView={configured:boolean;analysts:AnalystChoice;model?:ModelChoice;cloud:CloudState;license?:LicenseState;update?:UpdateState;book?:true}
export type DataAction={action:'horizons';selected:readonly OwnerHorizon[]}|{action:'debate';rounds:1|2}|{action:'mode';mode:ResearchMode}|{action:'model';model:ModelRoute|null}|{action:'effort';effort:string;seat?:string}|{action:'login_code';email:string}|{action:'login';email:string;code:string}|{action:'logout'}|{action:'cloud_key';key:string}
const messages:Record<string,string>={EVIDENCE_UNAVAILABLE:'这只股票这一天的资料没取到。',DATA_NOT_CONFIGURED:'DSH 还没有设置数据保存位置，请联系部署的人。',INVALID_INPUT:'提交内容无效。',FORBIDDEN:'当前会话无权打开设置。',DATA_UNAVAILABLE:'暂时无法读取 DSH 的数据目录。',OWNER_REQUIRED:'当前会话无权打开设置。',UNAUTHORIZED:'当前会话无权打开设置。',INVALID_MODE:'请选择快速、标准或完整。',INVALID_MODEL:'DSH 里没有这个模型了，请重新读取后再选。',INVALID_EFFORT:'这个模型没有这一档思考强度，请重新读取后再选。',CLOUD_PLAN_REQUIRED:'这项功能需要升级套餐。',CLOUD_QUOTA_EXHAUSTED:'研究额度用完了。',CLOUD_BLOCKED:'数据服务暂停了。',CLOUD_MAILBOX_TAKEN:'这个邮箱已经有账户了，请用当时登录的地址登录。',CLOUD_NEW_ACCOUNTS:'这个网络今天新注册的账户太多了，请明天再试，或用已有的账户登录。',CLOUD_AUTH_FAILED:'登录已失效，请重新登录。',CLOUD_UNAVAILABLE:'云端数据服务暂时连不上，请稍后再试。',CLOUD_NOT_CONFIGURED:'云端数据服务还没开通。',CLOUD_EMAIL_INVALID:'邮箱格式不对，请检查一下。',CLOUD_CODE_INVALID:'验证码不对或已过期，请检查邮件里的 6 位数字，或重新获取。',CLOUD_CODE_LOCKED:'验证码输错太多次了，请重新获取。',CLOUD_CODE_TOO_SOON:'刚发过验证码，请 1 分钟后再试。',CLOUD_CODE_LIMIT:'今天获取验证码的次数用完了，明天再试。',CLOUD_MAIL_FAILED:'验证码邮件没发出去，请稍后再试。',CLOUD_RATE_LIMITED:'操作太频繁了，请过一会儿再试。',CLOUD_NO_PLAN:'这个邮箱现在没有可用的套餐：还没有买过，或者已经到期。',CLOUD_DEVICE_LIMIT:'这个账户登录的电脑已经满了。可以在购买页的账户里移除一台，或用邮箱登录（会自动腾出最久没用的那台）。',CLOUD_KEY_INVALID:'key 格式不对，请检查是否完整复制。'}
export class DataRefusal extends Error {readonly code:string
  constructor(code:string){super(Object.hasOwn(messages,code)?messages[code]:'DSH 未确认这次操作。');this.code=code}
  get denied(){return ['UNAUTHORIZED','OWNER_REQUIRED','FORBIDDEN'].includes(this.code)}
}
const obj=(v:unknown):Record<string,unknown>|null=>v!==null&&typeof v==='object'&&!Array.isArray(v)?v as Record<string,unknown>:null
const str=(v:unknown):v is string=>typeof v==='string'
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
  const pool=(v:unknown):Pool|undefined=>{
    const p=obj(v), limit=count(p?.limit), remaining=count(p?.remaining), resetAt=time(p?.resetAt)
    return limit!==undefined&&remaining!==undefined&&resetAt?{limit,remaining,resetAt}:undefined
  }
  const day=pool(a.day), month=pool(a.month)
  const out:CloudAccount={...refusalDetail(a),...(day?{day}:{}),...(month?{month}:{}),plan:str(a.plan)&&/^[a-z0-9_-]{1,40}$/.test(a.plan)?a.plan:undefined,
    limit:count(a.limit),remaining:count(a.remaining),resetAt:time(a.resetAt),expiresAt:time(a.expiresAt)}
  if(name)out.planName=name
  for(const k of ['promo','purchasable','marketList','earlyUser'] as const){const v=flag(a[k]);if(v!==undefined)out[k]=v}
  if(pct!==undefined&&pct>0&&pct<100)out.discountPercent=pct
  const mail=email(a.email);if(mail)out.email=mail
  return out
}
function parseOffer(raw:unknown):CloudOffer|undefined{
  const o=obj(raw), free=obj(o?.free), plan=obj(o?.plan)
  const name=str(plan?.name)?plan.name.replace(/[<>]/g,'').trim().slice(0,20):''
  const [freeDaily,freeComputers,cents,listCents,days,daily,computers]=
    [free?.daily,free?.computers,plan?.cents,plan?.listCents,plan?.days,plan?.daily,plan?.computers].map(v=>count(v)||0)
  if(!name||!freeDaily||!freeComputers||!cents||!listCents||!days||!daily||!computers)return undefined
  const monthly=(v:unknown)=>{const n=count(v);return n?{monthly:n}:{}}
  const member=obj(o?.signedIn), memberDaily=count(member?.daily)
  return {free:{daily:freeDaily,...monthly(free?.monthly),computers:freeComputers},...(memberDaily?{signedIn:{daily:memberDaily,...monthly(member?.monthly)}}:{}),
    plan:{name,cents,listCents,days,daily,...monthly(plan?.monthly),computers}}
}
/** 990 → 9.9 */
export const yuan=(cents:number)=>String(Math.round(cents)/100)
/** What an early user pays for the first period, when that is less than anyone's first price. The service takes the discount off the list price and charges the lower of the two; they do not add up. */
export function earlyPrice(cloud:CloudState){
  const pct=cloud.account?.earlyUser?cloud.account.discountPercent:undefined, plan=cloud.offer?.plan
  const cents=pct&&plan?Math.max(1,Math.floor(plan.listCents*(100-pct)/100)):undefined
  return cents&&plan&&cents<plan.cents?cents:undefined
}
const shanghaiDay=(ms:number)=>Math.floor((ms+8*3_600_000)/86_400_000)
/** How near a plan's end is, in Shanghai's calendar days; nothing while it is more than a week off. */
export function expiry(value:string,now=Date.now()):{ended:boolean;text:string}|undefined{
  const end=Date.parse(value), days=shanghaiDay(end)-shanghaiDay(now)
  if(end<=now)return {ended:true,text:'已到期'}
  return days>7?undefined:{ended:false,text:days?`还有 ${days} 天`:'今天到期'}
}
/** A plan's period as a buyer says it. */
export const period=(days:number)=>days===30?'月':days+' 天'
export function parseCloud(raw:unknown):CloudState{
  const c=obj(raw)
  if(c?.enabled!==true)return {enabled:false,keyed:false,state:'off'}
  const state=c.state==='ok'||c.state==='error'||c.state==='unused'?c.state:'unused'
  const time=(v:unknown)=>str(v)&&Number.isFinite(Date.parse(v))?v:undefined
  const mail=email(c.email)
  return {enabled:true,keyed:c.keyed===true,...(c.ownKey===true?{ownKey:true}:{}),...(mail?{email:mail}:{}),...refusalDetail(c),state,
    code:str(c.code)&&/^CLOUD_[A-Z_]{1,40}$/.test(c.code)?c.code:undefined,
    at:time(c.at),resetAt:time(c.resetAt),limit:count(c.limit),remaining:count(c.remaining),
    account:parseAccount(c.account),offer:parseOffer(c.offer),purchasable:typeof c.purchasable==='boolean'?c.purchasable:undefined,upgradeUrl:safeUpgrade(c.upgradeUrl)}
}
/** Whether to link to the purchase page: only once the service has said buying is open, so a click never ends at a closed one. The purchase page's own word comes first: the account cannot be read with an expired key. */
export const canBuy=(cloud:CloudState)=>!!cloud.upgradeUrl&&(cloud.purchasable??cloud.account?.purchasable)===true
/** What the service said of the allowance that ended: at the last refusal, or in the account's own figures. Nothing when none ended, or when a service from before the months said no more than that. */
export function spentDetail(cloud:CloudState):AllowanceDetail|undefined{
  const from=cloud.code==='CLOUD_QUOTA_EXHAUSTED'?cloud:cloud.account?.remaining===0?cloud.account:undefined
  return from?.period?{...refusalDetail(from),purchasable:canBuy(cloud)}:undefined
}
/** What is wrong with the data service, in one plain line for the owner; nothing when it works. */
export function cloudText(cloud:CloudState){
  if(!cloud.enabled)return ''
  const reset=cloud.resetAt?'，'+new Date(cloud.resetAt).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false})+' 恢复':''
  switch(cloud.code){
    case 'CLOUD_BLOCKED':return blockedText(cloud)
    case 'CLOUD_QUOTA_EXHAUSTED':{
      const detail=spentDetail(cloud), said=detail&&usedUp(detail)
      if(said)return said.what+'，'+said.back+'。'+(said.way?said.way+'。':'')
    }
      return '今天的'+(cloud.keyed?'':'免费')+'额度用完了'+reset+'。'
    case 'CLOUD_AUTH_FAILED':return cloud.ownKey?'登录已失效（套餐到期或 key 被撤销），请重新登录。':'云端没有接受部署时设置的 key，请联系部署的人。'
    case 'CLOUD_DEVICE_LIMIT':return '这个账户登录的电脑已经满了。用邮箱重新登录会自动腾出最久没用的那台。'
    case 'CLOUD_UNAVAILABLE':return '云端数据服务暂时连不上，稍后会自动再试。'
    case 'CLOUD_NOT_CONFIGURED':return '云端数据服务还没开通，暂时取不到数据。'
    case 'CLOUD_PLAN_REQUIRED':return '有的功能需要升级套餐才能用。'
  }
  return ''
}
/** The horizons a Host reports, in order; both when it reports none that are known. */
function chosenHorizons(raw:unknown):readonly OwnerHorizon[]{
  const known=Array.isArray(raw)?ownerHorizonIds.filter(id=>raw.includes(id)):[]
  return known.length?known:ownerHorizonIds
}
// What each horizon is called on the settings page, and what it reads.
export const horizonInfo:Readonly<Record<OwnerHorizon,{label:string;note:string}>>={
  short:{label:'短期',note:'几天到几周，看量价、资金和消息'},
  long:{label:'中长期',note:'几个季度以上，看财报、估值和行业'},
}
/** Signed in with an account that has no plan: known to the service, with the free allowances of one that signed in. */
export const withoutPlan=(cloud:CloudState)=>!!cloud.ownKey&&['free','promo'].includes(cloud.account?.plan??'')
/** What may still be studied today, never more than the month has left, and the month's own figures from a service that has them. */
export function quotaLeft(cloud:CloudState):{limit:number;left:number;month?:{limit:number;left:number;resetAt:string}}|null{
  const {day,month}=cloud.account??{}, spent=cloud.code==='CLOUD_QUOTA_EXHAUSTED'
  const limit=day?.limit??cloud.account?.limit??cloud.limit, left=spent?0:day?Math.min(day.remaining,month?.remaining??Infinity):cloud.account?.remaining??cloud.remaining
  return limit&&left!==undefined?{limit,left:Math.min(left,limit),
    ...(month?{month:{limit:month.limit,left:spent&&cloud.period==='month'?0:month.remaining,resetAt:month.resetAt}}:{})}:null
}
export {usedUp,wayOn}
export function parseAnalysts(raw:unknown):AnalystChoice{
  const a=obj(raw)
  return {rounds:a?.rounds===2?2:1,
    mode:a?.mode==='quick'||a?.mode==='full'?a.mode:'standard',
    // A Host from before it said which modes it offers has all three.
    modes:Array.isArray(a?.modes)?allModes.filter(mode=>(a.modes as unknown[]).includes(mode)):allModes,
    horizons:chosenHorizons(a?.horizons)}
}
const routeOf=(raw:unknown):ModelRoute|null=>{
  const r=obj(raw)
  return str(r?.provider)&&str(r?.model)?{provider:r.provider,model:r.model}:null
}
/** Nothing from a Host that does not offer the choice. */
export function parseModel(raw:unknown):ModelChoice|undefined{
  const m=obj(raw)
  if(!m||!Array.isArray(m.providers))return undefined
  const list=(v:unknown)=>(Array.isArray(v)?v:[]).flatMap(item=>{const o=obj(item);return o&&str(o.id)?[{id:o.id,name:str(o.name)?o.name:o.id,models:o.models}]:[]})
  const efforts=(Array.isArray(m.efforts)?m.efforts:[]).filter((e:unknown):e is string=>str(e)&&e.length<=32)
  return {current:routeOf(m.current),chosen:routeOf(m.chosen),...(m.missing===true?{missing:true as const}:{}),...(m.pinned===true?{pinned:true as const}:{}),...(m.unread===true?{unread:true as const}:{}),
    providers:list(m.providers).map(p=>({id:p.id,name:p.name,models:list(p.models).map(({id,name})=>({id,name}))})),
    efforts,effort:str(m.effort)&&efforts.includes(m.effort)?m.effort:'auto',
    seats:Object.fromEntries(Object.entries(obj(m.seats)??{}).filter((e):e is [string,string]=>str(e[1])&&efforts.includes(e[1])))}
}
/** A model by the name DSH lists it under, or by its id. */
export const modelName=(choice:ModelChoice,route:ModelRoute|null)=>route?
  choice.providers.find(p=>p.id===route.provider)?.models.find(m=>m.id===route.model)?.name??route.model:''
const effortNames:Readonly<Record<string,string>>={off:'关闭',minimal:'极少',low:'低',medium:'中',high:'高',xhigh:'很高',max:'最高'}
export const effortName=(id:string)=>id==='auto'?'自动':Object.hasOwn(effortNames,id)?effortNames[id]:id
const count=(v:unknown)=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0?v:undefined
export function parseDataView(raw:unknown):DataView {
  const v=obj(raw)
  if(!v||v.ok!==true||typeof v.configured!=='boolean')throw new Error('DSH 返回了无法核实的数据状态。')
  const license=parseLicense(v.license), update=parseUpdate(v.update), model=parseModel(v.model)
  return {configured:v.configured,analysts:parseAnalysts(v.analysts),...(model?{model}:{}),cloud:parseCloud(v.cloud),...(license?{license}:{}),...(update?{update}:{}),...(v.book===true?{book:true as const}:{})}
}
// A version as it is published: 1.2.3, or 1.2.3-rc.1. The newer one was read from a registry, and both are shown as they are.
const version=(v:unknown)=>str(v)&&v.length<=64&&/^\d{1,9}\.\d{1,9}\.\d{1,9}(?:-[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/.test(v)?v:undefined
/** Which is newer is the Host's to say; a Host that names no version it runs says nothing of versions. */
export function parseUpdate(raw:unknown):UpdateState|undefined{
  const u=obj(raw), current=version(u?.current), latest=version(u?.latest)
  if(!current)return undefined
  return {current,...(u?.off===true?{off:true as const}:{}),...(latest&&latest!==current?{latest}:{})}
}
function parseLicense(raw:unknown):LicenseState|undefined{
  const l=obj(raw), state=l?.state
  if(state!=='granted'&&state!=='refused'&&state!=='unverified'&&state!=='unchecked')return undefined
  const end=typeof l?.expiresAt==='string'&&Number.isFinite(Date.parse(l.expiresAt))?l.expiresAt:undefined
  return {state,...(typeof l?.code==='string'&&/^[A-Z_]{1,40}$/.test(l.code)?{code:l.code}:{}),...(end?{expiresAt:end}:{}),...(l?.stance===false?{stance:false as const}:{})}
}
const licenseRefusals:Record<string,string>={
  LICENSE_IN_USE:'这个 license 已经在另一台设备上使用。请签发方释放后，再在这台设备上使用。',
  LICENSE_EXPIRED:'license 已过期，研究不再给出方向性结论。',
  LICENSE_INVALID:'license 无效或已被吊销。',
  LICENSE_NOT_OFFERED:'当前的数据服务还不支持 license。',
}
/** What the settings page says of the licence: what it turned on, or why it did not. */
export function licenseText(license:LicenseState):{ok:boolean;text:string}{
  // The end is the day in Beijing; one too far off to write as a date is as good as none.
  const end=license.expiresAt?Date.parse(license.expiresAt)+28800000:NaN, day=end<Date.UTC(9999,11,31)?new Date(end).toISOString().slice(0,10):''
  // One that does not carry the stance turns no direction on, and is not said to.
  if(license.state==='granted'&&license.stance===false)return {ok:true,text:'已生效'+(day?'，有效期至 '+day:'')+'。'}
  if(license.state==='granted')return {ok:true,text:'已生效：研究会给出偏多、中性或偏空的方向性结论'+(day?'，有效期至 '+day:'')+'。'}
  if(license.state==='refused')return {ok:false,text:Object.hasOwn(licenseRefusals,license.code??'')?licenseRefusals[license.code as string]:'数据服务没有接受这个 license。'}
  return {ok:false,text:'暂时无法向数据服务核实 license，稍后会再试；核实前研究不给出方向性结论。'}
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
/** How the project was supported: with money, with model quota, or with work on the code. */
export const sponsorKinds=['money','token','code'] as const
/** One the project thanks. provider is a short note: whose quota it was, or what the work was. */
export type Sponsor={kind:typeof sponsorKinds[number];name:string;day:string;github?:string;provider?:string;avatar?:string}
const sponsorPicture=/^data:image\/(?:png|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/
const sponsorGithub=/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/
export function parseSponsors(raw:unknown):readonly Sponsor[]{
  const list=Array.isArray(obj(raw)?.sponsors)?(obj(raw)!.sponsors as unknown[]):[]
  return list.flatMap(item=>{
    const s=obj(item)
    const kind=sponsorKinds.find(k=>k===s?.kind)
    if(!s||!kind||!str(s.name)||!str(s.day)||!/^\d{4}-\d{2}-\d{2}$/.test(s.day))return []
    return [{kind,name:s.name.slice(0,40),day:s.day,
      ...(str(s.github)&&sponsorGithub.test(s.github)&&{github:s.github}),...(str(s.provider)&&{provider:s.provider.slice(0,40)}),
      ...(str(s.avatar)&&s.avatar.length<=120_000&&sponsorPicture.test(s.avatar)&&{avatar:s.avatar})}]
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
  async function briefs(signal?:AbortSignal):Promise<readonly Brief[]>{
    const deadline=AbortSignal.timeout(25_000)
    const response=await request('/api/tradingagents/data?briefs=1',{credentials:'same-origin',cache:'no-store',signal:signal?AbortSignal.any([signal,deadline]):deadline})
    if(response.status===401||response.status===403)throw new DataRefusal(response.status===401?'UNAUTHORIZED':'FORBIDDEN')
    const raw=obj(await response.json().catch(()=>null))
    if(raw?.ok===false)throw new DataRefusal(str(raw.code)?raw.code:'')
    if(!response.ok||raw?.ok!==true)throw Error('暂时读不到资讯。')
    return parseBriefs(raw)
  }
  /** Those the project thanks. An extra of the page: a caller shows no list when this fails. */
  async function sponsors(signal?:AbortSignal):Promise<readonly Sponsor[]>{
    const deadline=AbortSignal.timeout(15_000)
    const response=await request('/api/tradingagents/data?sponsors=1',{credentials:'same-origin',cache:'no-store',signal:signal?AbortSignal.any([signal,deadline]):deadline})
    const raw=obj(await response.json().catch(()=>null))
    if(!response.ok||raw?.ok!==true)throw Error('暂时读不到名单。')
    return parseSponsors(raw)
  }
  return {briefs,sponsors,read:(signal?:AbortSignal)=>call(undefined,signal),act:(input:DataAction,signal?:AbortSignal)=>call(input,signal)}
}
