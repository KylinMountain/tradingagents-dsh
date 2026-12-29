import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import test from 'node:test'

// The lines as the page has them, bundled by the build's own tool. They hold no state, so an element is its markup.
type Props={children?:unknown}&Record<string,unknown>
const flat=(v:unknown):string=>Array.isArray(v)?v.map(flat).join(''):v===null||v===undefined||typeof v==='boolean'?'':String(v)
const presses:(()=>void)[]=[]
const jsx=(type:string|((p:Props)=>unknown),props:Props)=>{
  if(typeof type!=='string')return flat(type(props))
  if(typeof props.onClick==='function')presses.push(props.onClick as ()=>void)
  return '<'+type+(props['data-more']?' data-more':'')+(props['data-tone']?' '+props['data-tone']:'')+'>'+flat(props.children)+'</'+type+'>'
}
const code=execFileSync(process.env.ESBUILD||'esbuild',[fileURLToPath(new URL('../../src/ui/PageAlert.tsx',import.meta.url)),'--bundle','--format=cjs',
  '--platform=browser','--target=es2022','--jsx=automatic','--external:react','--external:react/jsx-runtime'],{encoding:'utf8'})
const loaded={exports:{} as Record<string,(p:Props)=>unknown>}
new Function('module','exports','require',code)(loaded,loaded.exports,()=>({jsx,jsxs:jsx}))
const {PageAlert,MoversAlert}=loaded.exports
const tags=(html:string)=>html.replace(/>[^<]+/g,'>').replace(/ (?:data-more|up|down)/g,'')

const surge={at:'2026-12-29T09:41:20+08:00',symbol:'300750.SZ',name:'宁德时代',kind:'surge',price:215,pct:3.4,change:3.21,window:5}

test('a mover and a check found stand in lines of one shape, each with its own way in and its own way out',()=>{
  const calls:string[]=[], press=(name:string)=>()=>{calls.push(name)}
  presses.length=0
  const mover=flat(jsx(MoversAlert,{newest:surge,fresh:1,open:press('movers'),seen:press('movers seen')}))
  const check=flat(jsx(PageAlert,{label:'自动检查',at:'2026-12-29T08:16:30.000Z',time:'今天 16:16',text:'自选股有 2 只出了新资料',open:press('list'),seen:press('list seen')}))
  assert.equal(mover,'<p up><span>自选异动</span><button><time>09:41</time><strong>宁德时代</strong><span>5 分钟内上涨 3.21%</span><i>查看 ›</i></button><button>知道了</button></p>')
  assert.equal(tags(mover).replace('<strong></strong>',''),tags(check))
  for(const go of presses)go()
  assert.deepEqual(calls.toSorted(),['list','list seen','movers','movers seen'])
})

test('several movers are counted, and the count can stand for the newest one where the line is narrow',()=>{
  assert.match(flat(jsx(MoversAlert,{newest:surge,fresh:4,seen(){}})),/^<p data-more up>.+<span>5 分钟内上涨 3\.21%<\/span><small>等 4 条<\/small><i>/)
  assert.equal(flat(jsx(MoversAlert,{newest:undefined,fresh:0,seen(){}})),'')
})
