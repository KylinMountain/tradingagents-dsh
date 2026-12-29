import { randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises'
import { isAbsolute, join } from 'node:path'
import { conditionText, orderText, readRule, scopeText, wireRule } from './screen-rule.mjs'

// The owner's screening rules, kept on this computer with the last result of
// each. The service runs a rule; it is sent field names and numbers, never what
// the owner typed or called it. Nothing runs by itself, and no rule comes with
// the plugin.
export const maxScreens=30
export const screenActions=['screen_run','screen_save','screen_rename','screen_rerun','screen_remove']
const maxName=30
export const screenName=value=>{
  const name=typeof value==='string'?value.replace(/[\u0000-\u001f]/g,' ').trim():''
  return name&&name.length<=maxName?name:undefined
}
const exact=(value,...keys)=>Object.keys(value).sort().join()===['action',...keys].sort().join()
const same=(a,b)=>JSON.stringify(wireRule(a))===JSON.stringify(wireRule(b))&&!!a.scope.watchlist===!!b.scope.watchlist
// A list cut short at the most one answer holds says nothing of what is missing from it.
const whole=result=>result&&result.rows.length===result.total

/** Which stocks are new in a result and which are gone, against the rule's result of an earlier session. */
export function screenChange(before,after){
  if(!whole(before)||!whole(after)||before.date>=after.date)return undefined
  const stock=([symbol,name])=>({symbol,name}), codes=result=>new Set(result.rows.map(([symbol])=>symbol))
  const had=codes(before), has=codes(after)
  return {since:before.date,entered:after.rows.filter(([symbol])=>!had.has(symbol)).map(stock),left:before.rows.filter(([symbol])=>!has.has(symbol)).map(stock)}
}

/**
 * @param directory  private data directory; the rules are screens.json in it
 * @param deps.screen(rule,signal)  -> the service's result; throws with a code
 * @param deps.watched()            -> the symbols on the watchlist
 */
export function createScreens({directory,clock=Date.now,...deps}={}){
  const usable=typeof directory==='string'&&isAbsolute(directory), path=usable?join(directory,'screens.json'):undefined
  let tail=Promise.resolve()
  const queued=work=>{const next=tail.then(work,work);tail=next.catch(()=>{});return next}
  async function load(){
    if(!path)return []
    let raw
    try{raw=JSON.parse(await readFile(path,'utf8'))}
    catch(error){if(error?.code==='ENOENT')return [];throw error}
    return (Array.isArray(raw?.items)?raw.items:[]).flatMap(item=>{
      const {rule}=readRule(item?.rule)
      return rule&&typeof item.id==='string'&&screenName(item.name)?[{...item,rule}]:[]
    })
  }
  async function save(items){
    await mkdir(directory,{recursive:true,mode:0o700})
    const temp=path+'.'+randomUUID()+'.tmp'
    try{
      await writeFile(temp,JSON.stringify({version:1,items}),{flag:'wx',mode:0o600})
      await rename(temp,path)
    }finally{await unlink(temp).catch(()=>{})}
  }
  const view=items=>({ok:true,screens:{items,max:maxScreens}})
  /** One rule run now: {ok:true,rule,result} or {ok:false,code,problems?}. */
  async function run(value,signal){
    const {rule,problems}=readRule(value)
    if(!rule)return {ok:false,code:'SCREEN_BAD_RULE',problems}
    let codes=[]
    if(rule.scope.watchlist){
      codes=await deps.watched?.()??[]
      if(!codes.length)return {ok:false,code:'SCREEN_NO_WATCHLIST'}
    }
    const sent=wireRule(rule,codes)
    // No stock is on both lists: left to the service, an empty list would be read as every stock.
    if(rule.scope.watchlist&&!sent.scope.codes.length)return {ok:false,code:'SCREEN_NO_WATCHLIST'}
    try{return {ok:true,rule,result:await deps.screen(sent,signal)}}
    catch(error){return {ok:false,code:/^(?:CLOUD|SCREEN)_[A-Z_]{1,40}$/.test(error?.code??'')?error.code:'CLOUD_UNAVAILABLE',...(error?.problems?{problems:error.problems}:{})}}
  }
  const now=()=>new Date(clock()).toISOString()
  /** The item with a result just read: what changed is told against the result of an earlier session, and stays told for the rest of its own. */
  const withResult=(item,result)=>{
    const change=item.result?.date===result.date?item.change:screenChange(item.result,result)
    const {change:_,...rest}=item
    return {...rest,result,ranAt:now(),...(change?{change}:{})}
  }
  /** Keep a rule under a name. With id it takes the place of that one; a name in use is refused, unless replace says it is that rule that is meant. */
  async function keep({name:given,rule:value,id,replace,result},signal){
    const name=screenName(given)
    if(!name)return {ok:false,code:'SCREEN_NAME_INVALID'}
    const {rule,problems}=readRule(value)
    if(!rule)return {ok:false,code:'SCREEN_BAD_RULE',problems}
    // The rule is kept even when the service cannot run it now.
    let made=result
    if(!made){
      const ran=await run(rule,signal)
      if(ran.ok)made=ran.result
      else if(ran.code==='SCREEN_BAD_RULE')return ran
    }
    return queued(async()=>{
      const items=await load(), namesake=items.find(item=>item.name===name)
      const old=id===undefined?replace===true?namesake:undefined:items.find(item=>item.id===id)
      if(id!==undefined&&!old)return {ok:false,code:'SCREEN_NOT_FOUND'}
      if(namesake&&namesake!==old)return {ok:false,code:'SCREEN_NAME_TAKEN'}
      if(!old&&items.length>=maxScreens)return {ok:false,code:'SCREEN_FULL'}
      const kept=old&&same(old.rule,rule)?old:{id:old?.id??randomUUID(),savedAt:now()}
      const item={...kept,name,rule}, next=made?withResult(item,made):item
      await save(old?items.map(one=>one===old?next:one):[...items,next])
      return {...view(await load()),saved:next.id}
    })
  }
  async function rerun(id,signal){
    const item=(await queued(load)).find(one=>one.id===id)
    if(!item)return {ok:false,code:'SCREEN_NOT_FOUND'}
    const ran=await run(item.rule,signal)
    if(!ran.ok)return ran
    return queued(async()=>{
      const items=await load(), held=items.find(one=>one.id===id)
      if(!held)return {ok:false,code:'SCREEN_NOT_FOUND'}
      // Changed while it ran: the result is of the rule before, so it is not kept with this one.
      if(!same(held.rule,item.rule))return view(items)
      const next=items.map(one=>one===held?withResult(held,ran.result):one)
      await save(next)
      return view(next)
    })
  }
  return {
    run,
    view:()=>usable?queued(async()=>view(await load())):Promise.resolve({ok:false,code:'DATA_NOT_CONFIGURED'}),
    save:(input,signal)=>usable?keep(input,signal):Promise.resolve({ok:false,code:'DATA_NOT_CONFIGURED'}),
    async change(input,signal){
      const invalid={ok:false,code:'INVALID_INPUT'}
      if(input?.action==='screen_run')return exact(input,'rule')?run(input.rule,signal):invalid
      if(!usable)return {ok:false,code:'DATA_NOT_CONFIGURED'}
      if(input?.action==='screen_save')return exact(input,'name','rule')||exact(input,'name','rule','id')&&typeof input.id==='string'?keep({name:input.name,rule:input.rule,id:input.id},signal):invalid
      if(typeof input?.id!=='string')return invalid
      if(input.action==='screen_rerun')return exact(input,'id')?rerun(input.id,signal):invalid
      if(input.action==='screen_remove')return exact(input,'id')?queued(async()=>{
        const items=await load(), kept=items.filter(item=>item.id!==input.id)
        if(kept.length!==items.length)await save(kept)
        return view(kept)
      }):invalid
      if(input.action==='screen_rename'){
        const name=screenName(input.name)
        if(!exact(input,'id','name'))return invalid
        if(!name)return {ok:false,code:'SCREEN_NAME_INVALID'}
        return queued(async()=>{
          const items=await load()
          if(!items.some(item=>item.id===input.id))return {ok:false,code:'SCREEN_NOT_FOUND'}
          if(items.some(item=>item.name===name&&item.id!==input.id))return {ok:false,code:'SCREEN_NAME_TAKEN'}
          const next=items.map(item=>item.id===input.id?{...item,name}:item)
          await save(next)
          return view(next)
        })
      }
      return invalid
    },
  }
}

const byKey=fields=>new Map((fields??[]).map(field=>[field.key,field]))
/** A rule and what it found, as lines for the conversation: every condition with its count, then the first stocks. */
export function screenLines({rule,result},most=40){
  const fields=byKey(result.fields)
  return {session:result.date,scope:scopeText(rule.scope)+'：'+result.inScope+' 只',
    conditions:rule.where.map((condition,i)=>{
      const step=result.steps[i]
      return conditionText(condition,fields)+(step?'：单独满足 '+step.met+' 只，到这一条还剩 '+step.left+' 只'+(step.unknown?'，'+step.unknown+' 只没有这项数据':''):'')
    }),
    total:result.total,order:orderText(rule.order,fields),
    stocks:result.rows.slice(0,most).map(([code,name,industry,,...values])=>name+'（'+code+(industry?'，'+industry:'')+'）'+(values.length?'：'+values.map((value,i)=>
      result.fields[i].label+' '+(value===null?'无':String(Math.round(value*100)/100)+(result.fields[i].unit==='%'?'%':' '+result.fields[i].unit))).join('，'):'')),
    ...(result.boardsAsOf?{membersAsOf:result.boardsAsOf}:{})}
}
/** A saved rule, for the conversation to find by its name and to run or change. */
export const savedLine=item=>({name:item.name,rule:item.rule,...(item.result?{lastRun:{session:item.result.date,total:item.result.total}}:{})})
