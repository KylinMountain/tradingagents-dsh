import assert from 'node:assert/strict'
import {mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
import test from 'node:test'
import {build} from 'esbuild'
import type {TerminalRun} from '../../src/ui/terminal-model.ts'

/**
 * The report's buttons, pressed. React is the shell's and is not installed
 * here, so a few lines stand in for it: components are called, and hooks keep
 * their state in the order they are called.
 */
const react=`
const slots=[];let at=0
export const rewind=()=>{at=0}
const slot=first=>{const i=at++;if(!(i in slots))slots[i]=typeof first==='function'?first():first;return i}
export const useState=first=>{const i=slot(first);return [slots[i],value=>{slots[i]=value}]}
export const useRef=first=>slots[slot(()=>({current:first}))]
export const useMemo=make=>make()
export const useEffect=()=>{}
export const useCallback=f=>f
export const Fragment='fragment'
export const jsx=(type,props)=>({type,props}), jsxs=jsx
export default {Fragment}`
type Element={type:unknown;props:Record<string,unknown>&{children?:unknown}}
/** Every plain element of a tree, its components called. */
function elements(node:unknown):Element[]{
  if(Array.isArray(node))return node.flatMap(elements)
  if(!node||typeof node!=='object')return []
  const {type,props}=node as Element
  return typeof type==='function'?elements(type(props)):[node as Element,...elements(props.children)]
}

const run:TerminalRun={runId:'ta-x',symbol:'600000.SH',name:'甲股份',asOf:'2026-12-28',status:'completed',stage:'complete',outcome:'approved_for_research',mode:'standard',
  report:{kind:'published',outcome:'approved_for_research',proposal:{stage:'research',role:'research_manager',title:'t',text:'小结。',evidenceIds:[],basis:['甲'],risks:['乙']}}}

test('the picture is a press away on a finished report, and the button waits until the press is answered',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'ta-report-'))
  t.after(()=>rm(dir,{recursive:true,force:true}))
  await build({stdin:{contents:"export {Report} from './src/ui/Report.tsx';export {rewind} from 'react'",resolveDir:process.cwd(),loader:'ts'},
    bundle:true,format:'esm',platform:'browser',jsx:'automatic',outfile:join(dir,'report.mjs'),logLevel:'silent',
    plugins:[{name:'react',setup(on){
      on.onResolve({filter:/^react(\/jsx-runtime)?$/},()=>({path:'react',namespace:'stub'}))
      on.onLoad({filter:/./,namespace:'stub'},()=>({contents:react,loader:'js'}))
    }}]})
  const {Report,rewind}=await import(pathToFileURL(join(dir,'report.mjs')).href)
  const shown=(study:TerminalRun)=>{rewind();return elements(Report({run:study,open(){}}))}
  const button=()=>shown(run).find(e=>e.type==='button'&&e.props.children==='分享图片')!
  const status=()=>shown(run).find(e=>e.props.role==='status')?.props.children
  assert.deepEqual(shown(run).filter(e=>e.type==='button').map(e=>e.props.children).slice(0,3),['复制报告','下载 Markdown','分享图片'])
  assert.equal(button().props.disabled,false)
  // This page has no canvas, so the press ends in a plain word and not in a button that stays shut.
  Object.assign(globalThis,{document:{createElement:()=>({getContext:()=>null})}})
  t.after(()=>{delete (globalThis as Record<string,unknown>).document})
  ;(button().props.onClick as()=>void)()
  assert.equal(button().props.disabled,true)
  for(let i=0;i<100&&button().props.disabled;i++)await new Promise(done=>setTimeout(done,5))
  assert.equal(button().props.disabled,false)
  assert.equal(status(),'图片没有生成')
  assert.deepEqual(shown({...run,status:'failed'}),[])
  assert.deepEqual(shown({...run,report:null}),[])
})
