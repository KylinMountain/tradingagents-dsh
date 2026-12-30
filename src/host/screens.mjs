import { randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises'
import { isAbsolute, join } from 'node:path'
import { columnText, conditionText, orderText, readRule, sameRule, scopeText, wireRule } from './screen-rule.mjs'

// The owner's screening rules, kept on this computer with the last result of
// each. The service runs a rule; it is sent the fields, the numbers and what the
// rule is held to (for the watchlist, the codes on it), never what the owner
// typed or called it. Nothing runs by itself, and no rule comes with the plugin.
export const maxScreens=30
export const screenActions=['screen_run','screen_save','screen_rename','screen_rerun','screen_remove']
const maxName=30
export const screenName=value=>{
  const name=typeof value==='string'?value.replace(/[\u0000-\u001f]/g,' ').trim():''
  return name&&name.length<=maxName?name:undefined
}
const exact=(value,...keys)=>Object.keys(value).sort().join()===['action',...keys].sort().join()
// A list cut short at the most one answer holds says nothing of what is missing from it.
const found=(result,looked)=>result&&result.rows.length===result.total?{date:result.date,stocks:result.rows.map(([symbol,name])=>({symbol,name})),...(looked?{looked}:{})}:undefined

/**
 * Which stocks are new in a result and which are gone, against what the rule
 * found on an earlier session. looked: the watched stocks it was held to, when
 * it was; one the owner has since added or taken off neither came nor went.
 */
export function screenChange(before,after){
  if(!before||!after||before.date>=after.date)return undefined
  const beyond=(rows,other)=>rows.filter(({symbol})=>!other.stocks.some(stock=>stock.symbol===symbol)&&(!other.looked||other.looked.includes(symbol)))
  return {since:before.date,entered:beyond(after.stocks,before),left:beyond(before.stocks,after)}
}

/**
 * @param directory  private data directory; the rules are screens.json in it
 * @param deps.screen(rule,signal)  -> the service's result; throws with a code
 * @param deps.watched()            -> the symbols on the watchlist
 */
export function createScreens({directory,clock=Date.now,...deps}={}){
  const usable=typeof directory==='string'&&isAbsolute(directory), path=usable?join(directory,'screens.json'):undefined
  let tail=Promise.resolve(), unread=[]
  // The last runs, the newest first: a rule kept right after it ran keeps what the page shows of it, and is not run a second time.
  const recent=[], most=20
  const queued=work=>{const next=tail.then(work,work);tail=next.catch(()=>{});return next}
  async function load(){
    if(!path)return []
    let raw
    try{raw=JSON.parse(await readFile(path,'utf8'))}
    catch(error){if(error?.code==='ENOENT'){unread=[];return []}throw error}
    // Not a file of ours, or of a later version: written over, what is in it would be lost.
    if(raw?.version!==1||!Array.isArray(raw.items))throw Error('SCREENS_UNREADABLE')
    unread=[]
    return raw.items.flatMap(item=>{
      const {rule}=readRule(item?.rule)
      if(rule&&typeof item.id==='string'&&screenName(item.name))return [{...item,rule}]
      unread.push(item) // kept as it is, for a version that can read it
      return []
    })
  }
  async function save(items){
    await mkdir(directory,{recursive:true,mode:0o700})
    const temp=path+'.'+randomUUID()+'.tmp'
    try{
      await writeFile(temp,JSON.stringify({version:1,items:[...items,...unread]}),{flag:'wx',mode:0o600})
      await rename(temp,path)
    }finally{await unlink(temp).catch(()=>{})}
  }
  const view=items=>({ok:true,screens:{items:items.map(({looked:_,before:__,...item})=>item),max:maxScreens}})
  /** One rule run now: {ok:true,rule,result,looked?} or {ok:false,code,problems?}. looked: the watched stocks it was held to. */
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
    try{
      const made={ok:true,rule,result:await deps.screen(sent,signal),...(rule.scope.watchlist?{looked:sent.scope.codes}:{})}
      recent.splice(0,recent.length,made,...recent.filter(one=>!sameRule(one.rule,rule)).slice(0,most-1))
      return made
    }
    catch(error){return {ok:false,code:/^(?:CLOUD|SCREEN)_[A-Z_]{1,40}$/.test(error?.code??'')?error.code:'CLOUD_UNAVAILABLE',...(error?.problems?{problems:error.problems}:{})}}
  }
  const now=()=>new Date(clock()).toISOString()
  /** The item with a result just read. before is what it found on the session before this one, against which the change is told however often it runs today. */
  const withResult=(item,{result,looked})=>{
    const before=item.result?.date===result.date?item.before:found(item.result,item.looked), change=screenChange(before,found(result,looked))
    const {change:_,before:__,looked:___,...rest}=item
    return {...rest,result,ranAt:now(),...(looked?{looked}:{}),...(before?{before}:{}),...(change?{change}:{})}
  }
  /** Keep a rule under a name. With id it takes the place of that one; a name in use is refused, unless replace says it is that rule that is meant.
   * Also with id: no name leaves it the one it has, and was is the rule the page last knew it by, so that one changed since is not written over. */
  async function keep({name:given,rule:value,id,was,replace,result,looked},signal){
    const named=screenName(given), seen=was===undefined?undefined:readRule(was).rule
    if(!named&&(id===undefined||given!==undefined))return {ok:false,code:'SCREEN_NAME_INVALID'}
    const {rule,problems}=readRule(value)
    if(!rule)return {ok:false,code:'SCREEN_BAD_RULE',problems}
    // The rule is kept even when the service cannot run it now.
    let made=result?{result,looked}:recent.find(one=>sameRule(one.rule,rule))
    if(!made){
      const ran=await run(rule,signal)
      if(ran.ok)made=ran
      else if(ran.code==='SCREEN_BAD_RULE')return ran
    }
    return queued(async()=>{
      const items=await load(), own=id===undefined?undefined:items.find(item=>item.id===id), name=named??own?.name, namesake=items.find(item=>item.name===name)
      const old=id===undefined?replace===true?namesake:undefined:own
      if(id!==undefined&&!old)return {ok:false,code:'SCREEN_NOT_FOUND'}
      if(was!==undefined&&!(seen&&sameRule(seen,old.rule))&&!sameRule(old.rule,rule))return {ok:false,code:'SCREEN_CHANGED'}
      if(namesake&&namesake!==old)return {ok:false,code:'SCREEN_NAME_TAKEN'}
      if(!old&&items.length>=maxScreens)return {ok:false,code:'SCREEN_FULL'}
      const kept=old&&sameRule(old.rule,rule)?old:{id:old?.id??randomUUID(),savedAt:now()}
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
      if(!sameRule(held.rule,item.rule))return view(items)
      const next=items.map(one=>one===held?withResult(held,ran):one)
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
      if(input?.action==='screen_save')return exact(input,'name','rule')||typeof input.id==='string'&&exact(input,'id','rule',...['name','was'].filter(key=>Object.hasOwn(input,key)))?keep({name:input.name,rule:input.rule,id:input.id,was:input.was},signal):invalid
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
export function screenLines({rule,result},most=40,room=9000){
  const fields=byKey(result.fields)
  let used=0
  return {session:result.date,scope:scopeText(rule.scope)+'：'+result.inScope+' 只',
    conditions:rule.where.map((condition,i)=>{
      const step=result.steps[i]
      return conditionText(condition,fields)+(step?'：单独满足 '+step.met+' 只，到这一条还剩 '+step.left+' 只'+(step.unknown?'，'+step.unknown+' 只没有这项数据':''):'')
    }),
    total:result.total,order:orderText(rule.order,fields),
    stocks:result.rows.slice(0,most).map(([code,name,industry,,...values])=>name+'（'+code+(industry?'，'+industry:'')+'）'+(values.length?'：'+values.map((value,i)=>
      result.fields[i].label+' '+(value===null?'无':columnText(value,result.fields[i]))).join('，'):'')).filter(line=>(used+=Buffer.byteLength(line))<=room),
    ...(result.boardsAsOf?{membersAsOf:result.boardsAsOf}:{})}
}
/** The saved rules, for the conversation to find by name and to run or change. One that is long, or past the room there is, is given by its name alone. */
export function savedLines(items,room=8000){
  let left=room
  return items.map(({name,rule,result})=>{
    const size=Buffer.byteLength(JSON.stringify(rule)), fits=size<=2000&&size<=left
    if(fits)left-=size
    return {name,...(fits?{rule}:{tooLong:true}),...(result?{lastRun:{session:result.date,total:result.total}}:{})}
  })
}
