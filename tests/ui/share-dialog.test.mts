import assert from 'node:assert/strict'
import {mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
import test,{type TestContext} from 'node:test'
import {build} from 'esbuild'

/** React stands in as in report-actions.test.mts, but effects run, once each, when `settle` is called. */
const react=`
const slots=[],waiting=[];let at=0
export const rewind=()=>{at=0}
export const settle=()=>{for(const effect of waiting.splice(0))effect()}
const slot=first=>{const i=at++;if(!(i in slots))slots[i]=typeof first==='function'?first():first;return i}
export const useState=first=>{const i=slot(first);return [slots[i],value=>{slots[i]=typeof value==='function'?value(slots[i]):value}]}
export const useRef=first=>slots[slot(()=>({current:first}))]
export const useMemo=make=>make()
export const useEffect=run=>{slot(()=>{waiting.push(run);return true})}
export const useLayoutEffect=()=>{}
export const useCallback=f=>f
export const Fragment='fragment'
export const jsx=(type,props)=>({type,props}), jsxs=jsx
export default {Fragment}`
type Element={type:unknown;props:Record<string,unknown>&{children?:unknown}}
function elements(node:unknown):Element[]{
  if(Array.isArray(node))return node.flatMap(elements)
  if(!node||typeof node!=='object')return []
  return [node as Element,...elements((node as Element).props.children)]
}
async function load(t:TestContext,from:string){
  const dir=await mkdtemp(join(tmpdir(),'ta-share-'))
  t.after(()=>rm(dir,{recursive:true,force:true}))
  await build({stdin:{contents:"export * from '"+from+"';export {rewind,settle} from 'react'",resolveDir:process.cwd(),loader:'ts'},
    bundle:true,format:'esm',platform:'browser',jsx:'automatic',outfile:join(dir,'out.mjs'),logLevel:'silent',
    plugins:[{name:'react',setup(on){
      on.onResolve({filter:/^react(\/jsx-runtime)?$/},()=>({path:'react',namespace:'stub'}))
      on.onLoad({filter:/./,namespace:'stub'},()=>({contents:react,loader:'js'}))
    }}]})
  return import(pathToFileURL(join(dir,'out.mjs')).href)
}
function page(t:TestContext,parts:Record<string,unknown>){
  for(const [name,value] of Object.entries(parts)){
    const before=Object.getOwnPropertyDescriptor(globalThis,name)
    Object.defineProperty(globalThis,name,{configurable:true,writable:true,value})
    t.after(()=>{if(before)Object.defineProperty(globalThis,name,before);else delete (globalThis as Record<string,unknown>)[name]})
  }
}
const tick=()=>new Promise(done=>setTimeout(done,5))

async function opened(t:TestContext,image:Promise<Blob>){
  const {ShareDialog,rewind,settle}=await load(t,'./src/ui/Share.tsx')
  let answer=(_:boolean)=>{}
  const picture={name:'甲.png',image,copied:new Promise<boolean>(done=>{answer=done})}
  const shown=()=>{rewind();return elements(ShareDialog({picture,close(){}}))}
  shown();settle();await tick()
  return {answer,note:()=>shown().find(e=>e.props.role==='status')!.props.children,
    press:(name:string)=>(shown().find(e=>e.type==='button'&&e.props.children===name)!.props.onClick as()=>void)()}
}
const png=()=>Promise.resolve(new Blob(['png'],{type:'image/png'}))

test('the share window says what became of the picture',async t=>{
  for(const [copied,said] of [[true,'图片已复制，可以直接粘贴'],[false,'没能自动复制']] as const){
    const {answer,note}=await opened(t,png())
    assert.equal(note(),'正在复制…')
    answer(copied);await tick()
    assert.equal(note(),said)
  }
  const broken=Promise.reject(new Error('NO_PICTURE'));broken.catch(()=>{})
  assert.equal((await opened(t,broken)).note(),'图片没有生成')
})

test('an automatic copy that ends late does not speak over what was pressed since',async t=>{
  page(t,{window:{dshDesktop:{fileActions:{save:async()=>({status:'saved',path:'/x.png'})}}}})
  const {answer,note,press}=await opened(t,png())
  press('保存图片');await tick()
  assert.equal(note(),'已保存到“下载”')
  answer(false);await tick()
  assert.equal(note(),'已保存到“下载”')
})

test('Escape leaves a page or a panel, but not from under an open window',async t=>{
  class Node{closest(){return null}}
  for(const where of [{page:true,narrow:false},{page:false,narrow:false},{page:false,narrow:true}]){
    let modal=false,closed=0,press=(_:unknown)=>{}
    page(t,{HTMLElement:Node,document:{activeElement:new Node(),querySelector:()=>modal?new Node():null,
      addEventListener:(_:string,listen:typeof press)=>{press=listen},removeEventListener(){}}})
    const {DetailRail:Rail,rewind:again,settle:run}=await load(t,'./src/ui/Research.tsx')
    again()
    const root=elements(Rail({host:{},detail:{kind:'briefs'},close(){closed++},...where})).find(e=>e.props.ref&&(e.type==='section'||e.type==='aside'))!
    ;(root.props.ref as{current:unknown}).current={contains:()=>true}
    run()
    const escape=()=>{let kept=false;press({key:'Escape',defaultPrevented:false,target:new Node(),preventDefault(){kept=true}});return kept}
    modal=true
    assert.equal(escape(),false,JSON.stringify(where))
    assert.equal(closed,0)
    modal=false
    assert.equal(escape(),true)
    assert.equal(closed,1)
  }
})
