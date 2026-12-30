/**
 * A screening rule as it is kept and shown. It is the owner's: nothing here
 * suggests one. A rule is
 *
 * {scope:{boards,all_boards,industries,markets,codes,watchlist,exclude_st}, where:[condition], order:{field,desc}}
 *
 * and a condition a figure between two bounds, {field,min?,max?,assumed?}, or
 * {any:[…]}, of which one is enough. assumed marks a bound the assistant chose
 * because the owner's words gave no number; the page says so beside it.
 * Used by the Host and by the page, so it reads no file and asks nobody.
 */
export const maxConditions=20
const maxNames=20, maxCodes=500
const record=value=>value!==null&&typeof value==='object'&&!Array.isArray(value)
const word=value=>typeof value==='string'&&/^[^\u0000-\u001f]{1,40}$/.test(value)
const symbol=value=>typeof value==='string'&&/^\d{6}\.(?:SH|SZ)$/.test(value)
const only=(value,keys)=>record(value)&&Object.keys(value).every(key=>keys.includes(key))
// A tool call may send null for what it leaves out.
const given=value=>value!==undefined&&value!==null

/** {rule} in its one form, or {problems} in English, for the model that wrote it. */
export function readRule(value){
  const problems=[]
  if(!record(value))return {problems:['a rule is an object with scope, where and order']}
  const scope={}, asked=given(value.scope)?value.scope:{}
  if(!only(asked,['boards','all_boards','industries','markets','codes','watchlist','exclude_st']))problems.push('scope takes boards, all_boards, industries, markets, codes, watchlist and exclude_st only')
  else{
    for(const [key,valid,most] of [['boards',word,maxNames],['industries',word,maxNames],['markets',word,maxNames],['codes',symbol,maxCodes]]){
      if(!given(asked[key]))continue
      if(!Array.isArray(asked[key])||!asked[key].every(valid))problems.push('scope.'+key+(key==='codes'?' must be symbols such as 600519.SH':' must be a list of names'))
      else if(asked[key].length>most)problems.push('scope.'+key+' takes at most '+most)
      else if(asked[key].length)scope[key]=[...new Set(asked[key])]
    }
    for(const key of ['all_boards','watchlist','exclude_st']){
      if(!given(asked[key]))continue
      if(typeof asked[key]!=='boolean')problems.push('scope.'+key+' is true or false')
      else if(asked[key])scope[key]=true
    }
  }
  let bounds=0
  const bound=raw=>{
    bounds++
    if(!only(raw,['field','min','max','assumed','any'])||given(raw.any)||typeof raw.field!=='string'||!/^[a-z][a-z0-9_]{0,40}$/.test(raw.field)){
      problems.push('a condition is {field, min, max, assumed}, or {any: [such conditions]}')
      return undefined
    }
    const numbers={}
    for(const key of ['min','max'])if(given(raw[key])){
      if(typeof raw[key]!=='number'||!Number.isFinite(raw[key]))problems.push(raw.field+' '+key+' must be a number')
      else numbers[key]=raw[key]
    }
    if(!Object.keys(numbers).length)problems.push(raw.field+' needs min, max or both')
    else if(numbers.min>numbers.max)problems.push(raw.field+' has min above max')
    return {field:raw.field,...numbers,...(raw.assumed===true?{assumed:true}:{})}
  }
  const where=[]
  if(given(value.where)&&!Array.isArray(value.where))problems.push('where is a list of conditions')
  else for(const raw of value.where??[]){
    if(record(raw)&&Array.isArray(raw.any)&&raw.any.length){
      if(given(raw.field)||given(raw.min)||given(raw.max))problems.push('a condition is either a field with its bounds or any, not both')
      // Marked as a whole, every number in it was chosen.
      const any=raw.any.map(one=>bound(raw.assumed===true&&record(one)?{...one,assumed:true}:one)).filter(Boolean)
      if(any.length)where.push(any.length===1?any[0]:{any})
    }else{
      const one=bound(raw)
      if(one)where.push(one)
    }
  }
  if(bounds>maxConditions)problems.push(bounds+' conditions, at most '+maxConditions)
  if(!bounds&&!scope.boards&&!scope.industries&&!scope.codes&&!scope.watchlist)problems.push('a rule needs a condition, or boards, industries, codes or the watchlist to look at')
  let order
  if(given(value.order)){
    if(!only(value.order,['field','desc'])||typeof value.order.field!=='string'||given(value.order.desc)&&typeof value.order.desc!=='boolean')problems.push('order is {field, desc}')
    else order={field:value.order.field,desc:value.order.desc===true}
  }
  if(!only(value,['scope','where','order']))problems.push('a rule takes scope, where and order only')
  return problems.length?{problems}:{rule:{scope,where,...(order?{order}:{})}}
}

/** The rule as the service takes it: what only this computer knows is taken out or put in. codes: the watched stocks, when the scope is they. */
export function wireRule(rule,codes=[]){
  const {watchlist,...scope}=rule.scope
  const bare=({assumed:_,any,...rest})=>any?{any:any.map(bare)}:rest
  return {scope:{...scope,...(watchlist?{codes:scope.codes?scope.codes.filter(code=>codes.includes(code)):codes}:{})},where:rule.where.map(bare),...(rule.order?{order:rule.order}:{})}
}

/** Whether two rules look for the same thing; who chose a number makes no difference. */
export const sameRule=(a,b)=>JSON.stringify([a.scope,wireRule(a).where,a.order])===JSON.stringify([b.scope,wireRule(b).where,b.order])

export const figure=value=>String(Math.round(value*100)/100)
const unit=field=>field?.unit?(field.unit==='%'?'%':' '+field.unit):''
/** One figure of a row with its unit; a dash where the stock has none. */
export const columnText=(value,field)=>typeof value==='number'?figure(value)+unit(field):'—'
/** A bound as it was given: rounded, it would be another rule. */
export const exact=value=>String(Number(value.toPrecision(12)))
/** A condition in words. fields: what is known of each figure, by its key. */
export function conditionText(condition,fields){
  if(condition.any)return condition.any.map(one=>conditionText(one,fields)).join('，或 ')
  const field=fields.get(condition.field), {min,max}=condition
  return (field?.label??condition.field)+' '+(min===undefined?'不高于 '+exact(max):max===undefined?'不低于 '+exact(min):min===max?'等于 '+exact(min):exact(min)+' 到 '+exact(max))+unit(field)
}

// Beside its conditions the owner may keep with a rule why, how they buy and when they leave, in their own words, and
// have it run by itself. None of it is sent to the data service.
export const planParts=[['why','为什么'],['buy','怎么买'],['exit','什么时候走']]
export const maxPlan=300
/** What was given of a plan, by part, each trimmed; '' takes a part away. Nothing when it is not one. */
export function readPlan(value){
  if(!record(value)||!only(value,planParts.map(([key])=>key)))return undefined
  const parts=Object.entries(value).filter(([,said])=>given(said))
  if(!parts.every(([,said])=>typeof said==='string'&&said.trim().length<=maxPlan))return undefined
  return Object.fromEntries(parts.map(([key,said])=>[key,said.replace(/[\u0000-\u0009\u000b-\u001f]/g,' ').trim()]))
}
/** From when, Beijing time, the figures of a session are looked for on its day. */
export const closeTime='16:15'
/** When a rule may run by itself: 'close', as soon as the day's figures are in; a later time of that evening; or one of the next morning, before the open. */
export const noticeTime=value=>value==='close'||typeof value==='string'&&/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value)&&(value>=closeTime||value>='06:00'&&value<='09:15')
export const nextMorning=time=>time!=='close'&&time<closeTime
export const noticeText=time=>time==='close'?'收盘后':(nextMorning(time)?'次日 ':'')+time

export const assumes=condition=>condition.any?condition.any.some(one=>one.assumed):condition.assumed===true
/** Which stocks a rule looks at, in words. */
export function scopeText(scope){
  const parts=[
    ...(scope.watchlist?['自选股']:[]),
    ...(scope.boards?[scope.boards.join(scope.all_boards?' 且 ':'、')+(scope.boards.length>1?scope.all_boards?'（同时属于）':'（任一）':'')]:[]),
    ...(scope.industries?[scope.industries.join('、')+'行业']:[]),
    ...(scope.markets?[scope.markets.join('、')]:[]),
    ...(scope.codes?['指定的 '+scope.codes.length+' 只']:[])]
  return (parts.length?parts.join(' · '):'沪深 A 股')+(scope.exclude_st?' · 不含 ST':'')
}
export const orderText=(order,fields)=>order?'按'+(fields.get(order.field)?.label??order.field)+(order.desc?'从高到低':'从低到高'):'按代码'

/**
 * The service's answer in the page's own form, or nothing when it is not one:
 * {date,stocks,inScope,total,boardsAsOf?,steps:[{met,left,unknown}],fields:[{key,label,unit,means,asOf}],rows:[[code,name,industry,market,…]]}.
 */
export function screenResult(data){
  const count=value=>Number.isSafeInteger(value)&&value>=0
  const date=dashed(data?.trade_date)
  if(!date||![data.stocks,data.in_scope,data.total].every(count)||!Array.isArray(data.steps)||!Array.isArray(data.columns)||!Array.isArray(data.items)||
    !data.steps.every(step=>[step?.met,step?.left,step?.unknown].every(count)))return undefined
  const fields=screenFields(data.columns)
  if(fields.length!==data.columns.length)return undefined
  const rows=data.items.filter(row=>Array.isArray(row)&&row.length===4+fields.length&&symbol(row[0])&&typeof row[1]==='string'&&row[1])
    .map(row=>[...row.slice(0,4).map(value=>typeof value==='string'?value:''),...row.slice(4).map(value=>typeof value==='number'&&Number.isFinite(value)?value:null)])
  return {date,stocks:data.stocks,inScope:data.in_scope,total:data.total,...(dashed(data.boards_as_of)?{boardsAsOf:dashed(data.boards_as_of)}:{}),
    steps:data.steps.map(({met,left,unknown})=>({met,left,unknown})),fields,rows}
}
const dashed=value=>typeof value==='string'&&/^\d{8}$/.test(value)?value.slice(0,4)+'-'+value.slice(4,6)+'-'+value.slice(6):undefined
const text=value=>typeof value==='string'?value:''
/** What a result rests on that is of an earlier day than its session, in words: some lists come in later than the close. Nothing when there is none. */
export function olderFigures({date,fields}){
  const days=new Map()
  for(const {label,asOf} of fields)if(asOf&&asOf<date)days.set(asOf,[...days.get(asOf)??[],label])
  return [...days].map(([day,labels])=>labels.join('、')+'截至 '+day.slice(5)).join('，')
}
/** The figures a rule may use, as the service tells of them. */
export const screenFields=rows=>(Array.isArray(rows)?rows:[]).filter(row=>record(row)&&typeof row.key==='string'&&text(row.label)).map(row=>({key:row.key,label:row.label,unit:text(row.unit),
  group:text(row.group),means:text(row.means),...(dashed(row.as_of)?{asOf:dashed(row.as_of)}:{}),...(Number.isSafeInteger(row.known)?{known:row.known}:{})}))
export function screenVocabulary(data){
  const date=dashed(data?.trade_date), fields=screenFields(data?.fields), names=value=>(Array.isArray(value)?value:[]).filter(word)
  return date&&fields.length?{date,stocks:Number.isSafeInteger(data.stocks)?data.stocks:undefined,fields,markets:names(data.markets),industries:names(data.industries),boards:names(data.boards),
    ...(dashed(data.boards_as_of)?{boardsAsOf:dashed(data.boards_as_of)}:{})}:null
}
