// What to say when the data service refuses for an allowance that ended, or for
// a block: which one it was, when it comes back, and the way on. The service
// says all of that beside its code (its protocol, sections 4 and 5); one from
// before the monthly allowances says only the code, and then only that much is
// said. Read by the Host for the conversation and by the panel for its pages.

/** The users' QQ group: its number and the link its code holds. */
export const qqGroup=Object.freeze({number:'895962111',href:'https://qm.qq.com/q/NX9AcspY8E'})

/**
 * The codes with which the service declines to serve this installation or account. They say nothing of a stock, and
 * end with a sign-in, a plan or a new day.
 */
export const refusalCodes=new Set(['CLOUD_QUOTA_EXHAUSTED','CLOUD_BLOCKED','CLOUD_AUTH_FAILED','CLOUD_DEVICE_LIMIT'])
/**
 * The refusal that kept a gathering from being whole, if one did. The client asks nothing for a while after a refusal,
 * so the service's status may be from before the gathering: the evidence says it, or, when there is none, the status that still stands.
 */
export const refusalOf=(auto,status)=>auto?.refused??(!auto?.items?.length&&status?.state==='error'&&refusalCodes.has(status.code)?status.code:undefined)

const count=value=>Number.isSafeInteger(value)&&value>0?value:undefined
const time=value=>typeof value==='string'&&Number.isFinite(Date.parse(value))?value:undefined
const one=(value,...of)=>of.includes(value)?value:undefined
const known=object=>Object.fromEntries(Object.entries(object).filter(([,value])=>value!==undefined))
const limits=raw=>{
  const day=count(raw?.day), month=count(raw?.month)
  return day||month?known({day,month}):undefined
}

/** What the service said about an allowance beside its code, as the Host keeps it. Also reads one the Host kept. */
export function refusalDetail(raw){
  const flag=value=>typeof value==='boolean'?value:undefined
  return known({
    period:one(raw?.period,'day','month'),scope:one(raw?.scope,'device','account','network'),
    resetAt:time(raw?.reset_at??raw?.resetAt??raw?.until),
    signIn:flag(raw?.sign_in_raises??raw?.signIn),signInLimits:limits(raw?.sign_in??raw?.signInLimits),
    planRaises:flag(raw?.plan_raises??raw?.planRaises),purchasable:flag(raw?.purchasable),
  })
}

// Where the Host's own words in the conversation send the owner.
const settings='右上角“设置 → 数据服务”'
// 1 月 1 日, in Beijing.
const date=value=>{const d=new Date(Date.parse(value)+28_800_000);return d.getUTCMonth()+1+' 月 '+d.getUTCDate()+' 日'}
const today=now=>Math.floor((now+28_800_000)/86_400_000)
const back=(detail,now)=>!detail.resetAt?detail.period==='month'?'下个月 1 日恢复':'明天恢复'
  :today(Date.parse(detail.resetAt))===today(now)+1&&detail.period!=='month'?'明天恢复':date(detail.resetAt)+'恢复'

/**
 * The way on: signing in when it raises the allowance, a plan when one can be
 * bought, and the group when the month is used up and one can only be asked for.
 */
export const wayOn=detail=>detail.signIn?'sign-in':!detail.planRaises?undefined
  :detail.purchasable?'buy':detail.period==='month'?'group':undefined

/** What signing in gives: 每月 20 只、每天最多 3 只. */
const gives=({day,month}={})=>[month&&'每月 '+month+' 只',day&&(month?'每天最多 ':'每天 ')+day+' 只'].filter(Boolean).join('、')

/**
 * An allowance that ended, in short sentences: {what, back, way}. what names
 * it ("这个月的研究额度用完了"), back is when it returns, way the way on without
 * naming a button, which the caller has or has not. kind: research | quote.
 */
export function usedUp(detail,{kind='research',now=Date.now()}={}){
  const way=wayOn(detail), given=gives(detail.signInLimits), look=kind==='quote'?'看':'研究'
  return {
    what:(detail.scope==='network'?'这个网络':'')+(detail.period==='month'?'这个月':'今天')+(kind==='quote'?'能看的个股行情用完了':'的研究额度用完了'),
    back:back(detail,now),
    way:way==='sign-in'?(given?'登录后'+given.replace(/^每(月|天)/,'每$1'+look):detail.scope==='network'?'登录后可以继续':'登录后可以'+look+'更多')+'，不收费'
      :way==='buy'?'开通套餐可以马上继续'
      :way==='group'?'想继续用，可以加 QQ 群 '+qqGroup.number+' 找群主开通套餐':undefined,
  }
}

/**
 * The conversation's sentence for stocks whose live price the day's allowance left out. Only the day has such an
 * allowance, so it comes back tomorrow; the service says of signing in whether it raises it, and of a plan nothing.
 */
export const leftOutSentence=(count,asked,signIn)=>'今天能看的实时价用完了，问到的 '+(count<asked?asked+' 只里有 '+count+' 只':asked+' 只都')+'没有实时价。'+
  (signIn?'登录后可以看更多，到'+settings+'登录；不登录的话明天恢复。':'明天恢复。')

/** A block, in one sentence. */
export function blockedText(detail){
  if(detail.scope==='network'&&detail.signIn!==false)return '这个网络不登录时用不了数据服务，登录后可以继续。'
  return (detail.scope==='account'?'这个账户':'这台电脑')+'的数据服务暂停了'+(detail.resetAt?'，'+date(detail.resetAt)+'恢复':'')+'。有疑问可以加 QQ 群 '+qqGroup.number+' 找群主。'
}

/** The conversation's sentence for a refused read, or undefined for a refusal this module has no words for. left: what did not happen, e.g. 这次没有开始研究. */
export function refusalSentence(status,left,now=Date.now()){
  const detail=refusalDetail(status)
  if(status?.code==='CLOUD_BLOCKED'){
    const text=blockedText(detail)
    return left+'。'+text+(detail.scope==='network'&&detail.signIn!==false?'请到'+settings+'登录。':'')
  }
  if(status?.code!=='CLOUD_QUOTA_EXHAUSTED'||!detail.period)return undefined
  const said=usedUp(detail,{now}), way=wayOn(detail)
  return said.what+'，'+left+'。'+said.back+'。'+(!said.way?'':said.way+
    (way==='sign-in'?'，到'+settings+'登录':way==='buy'?'，到'+settings+'查看':'，入群二维码在“设置”最下面')+'。')
}
