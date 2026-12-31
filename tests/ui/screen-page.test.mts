import assert from 'node:assert/strict'
import {mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
import test,{type TestContext} from 'node:test'
import {build} from 'esbuild'

/** React stands in for one component drawn again and again: state, refs and effects that run when what they rest on changed. */
const react=`
let slots=[],waiting=[],at=0
export const fresh=()=>{slots=[];waiting=[];at=0}
export const rewind=()=>{at=0}
export const settle=()=>{for(const run of waiting.splice(0))run()}
const slot=first=>{const i=at++;if(!(i in slots))slots[i]=typeof first==='function'?first():first;return i}
export const useState=first=>{const i=slot(first);return [slots[i],value=>{slots[i]=typeof value==='function'?value(slots[i]):value}]}
export const useRef=first=>slots[slot(()=>({current:first}))]
export const useMemo=make=>make()
export const useEffect=(run,on)=>{const i=slot(()=>({}));const held=slots[i],key=JSON.stringify(on);if(held.key===key)return
  held.key=key;waiting.push(()=>{held.off?.();held.off=run()})}
export const useLayoutEffect=()=>{}
export const useCallback=f=>f
export const Fragment='fragment'
export const jsx=(type,props,key)=>({type,props,key}), jsxs=jsx
export default {Fragment}`
type Element={type:unknown;key?:unknown;props:Record<string,any>}
const elements=(node:unknown):Element[]=>Array.isArray(node)?node.flatMap(elements):!node||typeof node!=='object'?[]:[node as Element,...elements((node as Element).props.children)]
async function load(t:TestContext){
  const dir=await mkdtemp(join(tmpdir(),'ta-screen-'))
  t.after(()=>rm(dir,{recursive:true,force:true}))
  await build({stdin:{contents:"export * from './src/ui/Screen.tsx';export {AllowNotices} from './src/ui/ScreenAuto.tsx';export {AgentSteps,AssistantTicker} from './src/ui/SeatTicker.tsx';export {fresh,rewind,settle} from 'react'",resolveDir:process.cwd(),loader:'ts'},
    bundle:true,format:'esm',platform:'browser',jsx:'automatic',outfile:join(dir,'out.mjs'),logLevel:'silent',
    plugins:[{name:'react',setup(on){
      on.onResolve({filter:/^react(\/jsx-runtime)?$/},()=>({path:'react',namespace:'stub'}))
      on.onLoad({filter:/./,namespace:'stub'},()=>({contents:react,loader:'js'}))
    }}]})
  return import(pathToFileURL(join(dir,'out.mjs')).href)
}
const rule={scope:{},where:[{field:'pb',max:3}]}
const result=(date:string,total=1,asOf?:string)=>({date,stocks:5000,inScope:5000,total,steps:[{met:total,left:total,unknown:0}],fields:[{key:'pb',label:'市净率',unit:'',group:'',means:'',...(asOf?{asOf}:{})}],rows:[]})

test('what is being typed stays when the same rule has run elsewhere, and goes when the rule is another',async t=>{
  const page=await load(t)
  const draw=(props:object)=>{page.rewind();page.ScreenRuleView(props);page.settle();page.rewind();return elements(page.ScreenRuleView(props))}
  const field=(all:Element[])=>all.find(e=>e.props['aria-label']==='市净率上限')!, words=(all:Element[])=>JSON.stringify(all.find(e=>String(e.props.className).includes('screen-caption'))?.props.children)
  let all=draw({rule,result:result('2026-12-29')})
  field(all).props.onChange({currentTarget:{value:'2'}})
  all=draw({rule,result:result('2026-12-30',7,'2026-12-29')})
  assert.equal(field(all).props.value,'2')
  assert.match(words(all),/2026-12-30.*市净率截至 12-29/)
  all=draw({rule:{scope:{},where:[{field:'pb',max:5}]},result:result('2026-12-30')})
  assert.deepEqual([field(all).props.value,/截至/.test(words(all))],['5',false])
})

test('leaving a part of the plan holds back no button, and what is pressed to leave it comes after it is written',async t=>{
  const page=await load(t), sent:string[]=[], answers:(()=>void)[]=[]
  const item={id:'a',name:'甲',rule,result:result('2026-12-30')}, screens={ok:true,screens:{max:30,items:[item]}}
  const real=globalThis.fetch
  t.after(()=>{globalThis.fetch=real})
  globalThis.fetch=(async(_:string,options?:RequestInit)=>{
    if(options?.body)sent.push(JSON.parse(String(options.body)).action)
    if(options?.body)await new Promise<void>(done=>answers.push(done))
    return new Response(JSON.stringify(screens))
  }) as typeof fetch
  const tick=()=>new Promise(done=>setTimeout(done,5))
  // The list draws each rule; one is taken from it and drawn by itself.
  page.fresh();const list=()=>{page.rewind();const all=elements(page.Screens({}));page.settle();return all}
  Object.assign(globalThis,{document:{hidden:false,addEventListener(){},removeEventListener(){}}})
  t.after(()=>{delete (globalThis as {document?:unknown}).document})
  list();await tick()
  const saved=list().find(e=>e.props.item)!
  page.fresh()
  const draw=()=>{page.rewind();const all=elements((saved.type as (props:object)=>unknown)(saved.props));page.settle();return all}
  draw().find(e=>e.props.className==='screen-name')!.props.onClick()
  const plan=draw().find(e=>e.props.save)!
  plan.props.save({exit:'涨 8% 就走'})
  await tick()
  const again=draw().find(e=>e.props['data-primary'])!
  assert.deepEqual([sent,again.props.disabled],[['screen_plan'],false])
  again.props.onClick()
  await tick()
  assert.deepEqual(sent,['screen_plan'])
  answers.shift()!();await tick()
  assert.deepEqual(sent,['screen_plan','screen_rerun'])
  answers.shift()!();await tick()
})

test('a daily run whose notifications were never allowed offers to, and says so when they are refused',async t=>{
  const page=await load(t), asked:string[]=[]
  const heard=new EventTarget()
  const notices={permission:'default',requestPermission:async()=>{asked.push('asked');notices.permission='granted';return 'granted'}}
  Object.assign(globalThis,{window:Object.assign(heard,{Notification:notices}),Notification:notices})
  t.after(()=>{delete (globalThis as {window?:unknown}).window;delete (globalThis as {Notification?:unknown}).Notification})
  const draw=()=>{page.rewind();page.AllowNotices();page.settle();page.rewind();return page.AllowNotices()}
  const button=draw()
  assert.equal(button.props.children,'允许系统通知')
  button.props.onClick()
  await new Promise(done=>setTimeout(done,5))
  assert.deepEqual([asked,draw()],[['asked'],null])
  notices.permission='denied';heard.dispatchEvent(new Event('focus'))
  assert.equal(draw().props.children,'系统通知未允许')
})

test('a strategy pressed is run on the newest session, once, and one already run on it is only shown',async t=>{
  const page=await load(t), sent:string[]=[], real=globalThis.fetch
  t.after(()=>{globalThis.fetch=real})
  const tick=()=>new Promise(done=>setTimeout(done,5))
  Object.assign(globalThis,{document:{hidden:false,addEventListener(){},removeEventListener(){}}})
  t.after(()=>{delete (globalThis as {document?:unknown}).document})
  // The page itself has no box to say one in: it leads to the conversation.
  const said:string[]=[], screens={ok:true,screens:{max:30,items:[{id:'a',name:'甲',rule,result:result('2026-12-29')}]}}
  globalThis.fetch=(async(_:string,options?:RequestInit)=>{
    if(options?.body)sent.push(JSON.parse(String(options.body)).action)
    return new Response(JSON.stringify(screens))
  }) as typeof fetch
  page.fresh()
  const list=()=>{page.rewind();const all=elements(page.Screens({say:(text:string)=>said.push(text)}));page.settle();return all}
  list();await tick()
  const saved=list().find(e=>e.props.item)!
  assert.equal(list().some(e=>e.type==='textarea'),false)
  list().find(e=>e.props['data-primary'])!.props.onClick()
  assert.deepEqual(said,['选股：'])
  const press=async(newest?:string,times=1)=>{
    page.fresh()
    const draw=()=>{page.rewind();const all=elements((saved.type as (props:object)=>unknown)({...saved.props,newest:async()=>newest}));page.settle();return all}
    for(let i=0;i<times;i++){draw().find(e=>e.props.className==='screen-name')!.props.onClick();await tick()}
    return draw().find(e=>e.props.className==='screen-name')!.props['aria-expanded']
  }
  assert.deepEqual([await press('2026-12-29'),await press(),sent],[true,true,[]])
  assert.deepEqual([await press('2026-12-30'),sent],[true,['screen_rerun']])
  // Closing it runs nothing.
  assert.deepEqual([await press('2026-12-30',2),sent.length],[false,2])
})

test('a press asks which session is the newest, and what was typed or run here meanwhile stays',async t=>{
  const page=await load(t), sent:string[]=[], real=globalThis.fetch
  t.after(()=>{globalThis.fetch=real})
  Object.assign(globalThis,{document:{hidden:false,addEventListener(){},removeEventListener(){}}})
  t.after(()=>{delete (globalThis as {document?:unknown}).document})
  const tick=()=>new Promise(done=>setTimeout(done,5))
  const screens={ok:true,screens:{max:30,items:[{id:'a',name:'甲',rule,result:result('2026-12-29')}]}}
  let day='2026-12-29', down=false
  globalThis.fetch=(async(url:string,options?:RequestInit)=>{
    if(options?.body){sent.push(JSON.parse(String(options.body)).action);return new Response(JSON.stringify(screens))}
    if(!url.includes('screenFields'))return new Response(JSON.stringify(screens))
    return new Response(JSON.stringify(down?{ok:false,code:'CLOUD_UNAVAILABLE'}:{ok:true,vocabulary:{date:day,fields:[{key:'pb',label:'市净率',unit:'',group:'估值',means:''}]}}))
  }) as typeof fetch
  page.fresh()
  const list=()=>{page.rewind();const all=elements(page.Screens({}));page.settle();return all}
  list();await tick()
  const saved=()=>list().find(e=>e.props.item)!
  // The page has been open since before the figures came in.
  day='2026-12-30'
  assert.equal(await saved().props.newest(),'2026-12-30')
  down=true
  assert.equal(await saved().props.newest(),'2026-12-30')
  const held=saved()
  let answer:(day:string)=>void=()=>{}
  const open=()=>{page.fresh();return ()=>{page.rewind();const all=elements((held.type as (props:object)=>unknown)({...held.props,newest:()=>new Promise(done=>{answer=done})}));page.settle();return all}}
  const name=(all:Element[])=>all.find(e=>e.props.className==='screen-name')!, view=(all:Element[])=>all.find(e=>e.type===page.ScreenRuleView)!
  // Run by the press, the view is the same one, with what is typed in it; run by its button, it begins anew.
  let draw=open()
  name(draw()).props.onClick()
  const key=view(draw()).key
  answer('2026-12-30');await tick()
  assert.deepEqual([sent,view(draw()).key===key],[['screen_rerun'],true])
  draw().find(e=>e.props['data-primary'])!.props.onClick();await tick()
  assert.deepEqual([sent.length,view(draw()).key===key],[2,false])
  // Other numbers were run here before the answer came.
  draw=open()
  name(draw()).props.onClick()
  view(draw()).props.changed({rule,result:result('2026-12-30')});draw()
  answer('2026-12-30');await tick()
  assert.equal(sent.length,2)
})

test('what the assistant did is a list while it works, folded away once it has answered, and said once',async t=>{
  const page=await load(t)
  const turn={requestId:'question-0001',text:'选股：小市值',status:'thinking',steps:[{text:'查看可用的条件',state:'done',found:'86 项'},{text:'按 2 个条件筛选',state:'doing'}]}
  assert.equal(page.AgentSteps({turn:{...turn,steps:undefined}}),null)
  assert.equal(page.AgentSteps({turn}).type,'ol')
  const marks=(answering:boolean)=>elements(page.AgentSteps({turn,answering})).flatMap(e=>e.props['data-state']??[])
  assert.deepEqual([marks(false),marks(true)],[['done','doing'],['done','done']])
  const done=page.AgentSteps({turn:{...turn,status:'answered',reply:'答'}})
  assert.deepEqual([done.type,elements(done).find(e=>e.type==='summary')!.props.children.join('')],['details','查了 2 步'])
  const bar=(row:object)=>elements(page.AssistantTicker({rows:[row],preview:{requestId:turn.requestId,text:'',phase:'screen'},asked:{}})).some(e=>e.props.className==='ticker-phase')
  assert.deepEqual([bar(turn),bar({...turn,steps:undefined})],[false,true])
})
