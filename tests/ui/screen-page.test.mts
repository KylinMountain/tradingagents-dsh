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
export const jsx=(type,props)=>({type,props}), jsxs=jsx
export default {Fragment}`
type Element={type:unknown;props:Record<string,any>}
const elements=(node:unknown):Element[]=>Array.isArray(node)?node.flatMap(elements):!node||typeof node!=='object'?[]:[node as Element,...elements((node as Element).props.children)]
async function load(t:TestContext){
  const dir=await mkdtemp(join(tmpdir(),'ta-screen-'))
  t.after(()=>rm(dir,{recursive:true,force:true}))
  await build({stdin:{contents:"export * from './src/ui/Screen.tsx';export {AllowNotices} from './src/ui/ScreenAuto.tsx';export {fresh,rewind,settle} from 'react'",resolveDir:process.cwd(),loader:'ts'},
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

test('a strategy is said, followed and answered on the page, and a rule the assistant kept is read at once',async t=>{
  const page=await load(t), sent:string[]=[]
  let reads=0
  const real=globalThis.fetch
  Object.assign(globalThis,{document:{hidden:false,addEventListener(){},removeEventListener(){}}})
  t.after(()=>{globalThis.fetch=real;delete (globalThis as {document?:unknown}).document})
  globalThis.fetch=(async(url:string)=>{if(url.endsWith('?screens=1'))reads++;return new Response(JSON.stringify({ok:true,screens:{max:30,items:[]}}))}) as typeof fetch
  const tick=()=>new Promise(done=>setTimeout(done,5))
  let screening:Record<string,unknown>={ask:(text:string)=>{sent.push(text);return true},busy:false}
  page.fresh()
  const draw=()=>{page.rewind();const all=elements(page.Screens({screening}));page.settle();return all}
  const submit=()=>draw().find(e=>e.props.className==='screen-ask')!.props.onSubmit({preventDefault(){}})
  const box=()=>draw().find(e=>e.type==='textarea')!, button=()=>draw().find(e=>e.props['data-primary'])!.props
  draw();await tick()
  box().props.onChange({currentTarget:{value:' 市值不超过 200 亿 '}})
  submit()
  assert.deepEqual([sent,box().props.value],[['选股：市值不超过 200 亿'],''])
  // While it is answered another may be typed, and is sent once the first is done.
  screening={...screening,busy:true,mark:'a/thinking/0',answer:'WORK'}
  box().props.onChange({currentTarget:{value:'放宽到 300 亿'}})
  assert.deepEqual([button().disabled,button().children],[true,'筛选中…'])
  submit()
  assert.equal(sent.length,1)
  await tick();const before=reads
  draw();await tick()
  assert.equal(reads,before)
  screening={...screening,busy:false,mark:'a/answered/1'}
  draw();await tick()
  assert.deepEqual([reads,button().disabled],[before+1,false])
  submit()
  assert.equal(sent.at(-1),'选股：放宽到 300 亿')
  // One that was not sent stays in the box.
  screening={...screening,ask:()=>false}
  box().props.onChange({currentTarget:{value:'再来'}})
  submit()
  assert.equal(box().props.value,'再来')
})
