import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import test from 'node:test'

// The components as the page has them, bundled by the build's own tool. They hold no state,
// so an element is its markup and React itself is not needed.
type Props={children?:unknown;className?:string}&Record<string,unknown>
const flat=(v:unknown):string=>Array.isArray(v)?v.map(flat).join(''):v===null||v===undefined||typeof v==='boolean'?'':String(v)
const keys:string[]=[]
const jsx=(type:string|((p:Props)=>unknown),props:Props,key?:string)=>{
  if(key!==undefined)keys.push(key)
  return typeof type==='string'?'<'+type+(props.className?' class="'+props.className+'"':'')+'>'+flat(props.children)+'</'+type+'>':flat(type(props))
}
const code=execFileSync(process.env.ESBUILD||'esbuild',[fileURLToPath(new URL('../../src/ui/EarningsCalendar.tsx',import.meta.url)),'--bundle','--format=cjs',
  '--platform=browser','--target=es2022','--jsx=automatic','--external:react','--external:react/jsx-runtime'],{encoding:'utf8'})
const loaded={exports:{} as Record<string,(p:Props)=>unknown>}
new Function('module','exports','require',code)(loaded,loaded.exports,()=>({jsx,jsxs:jsx}))
const {EarningsStrip,EarningsLine}=loaded.exports
const strip=(items:unknown[])=>flat(jsx(EarningsStrip,{items}))
const line=(of?:unknown)=>flat(jsx(EarningsLine,{of}))
const spans=(html:string)=>[...html.matchAll(/<span[^>]*>(.*?)<\/span>/g)].map(m=>m[1])

const inDays=(n:number)=>new Date(Date.now()+8*3_600_000+n*86_400_000).toISOString().slice(0,10)
const year='2026-12-31', quarter='2027-03-31'
const stock=(i:number,...next:object[])=>({symbol:String(600000+i)+'.SH',name:'样例'+i,earnings:{next}})

test('the strip lists each report of its window, and says how many stocks it leaves out after eight',()=>{
  assert.equal(strip([]),'')
  assert.equal(strip([stock(1,{period:year,on:inDays(40)})]),'')
  keys.length=0
  const two=strip([stock(1,{period:year,on:inDays(5)},{period:quarter,on:inDays(8)})])
  assert.match(two,/^<p class="earnings-strip"><b>两周内预约披露<\/b>/)
  assert.deepEqual(spans(two),['样例1 '+inDays(5).slice(5)+' 年报','样例1 '+inDays(8).slice(5)+' 一季报'])
  assert.equal(new Set(keys).size,2) // one stock twice, two keys
  assert.deepEqual(spans(strip([stock(1,{period:year,on:inDays(5)},{period:quarter,on:inDays(5)})])),['样例1 '+inDays(5).slice(5)+' 年报、一季报'])
  const many=(n:number)=>Array.from({length:n},(_,i)=>stock(i,{period:year,on:inDays(i%14)},...(i?[]:[{period:quarter,on:inDays(13)}])))
  assert.equal(spans(strip(many(8))).length,9) // eight stocks, one of them with two reports
  assert.doesNotMatch(strip(many(8)),/还有/)
  assert.equal(spans(strip(many(11))).at(-1),'还有 3 只')
  assert.equal(spans(strip(many(11))).length,10)
})

test('a stock\'s line has its plan and the company\'s figures, a one-ended forecast as one',()=>{
  assert.equal(line(),'')
  assert.equal(line({}),'')
  const on=inDays(10), day=on.slice(5), forecast={period:year,published:'2026-12-20',type:'预增'}
  assert.equal(line({next:[{period:year,on}],forecast:{...forecast,change:{min:50}}}),
    '<p class="earnings-line"><span class="earnings-plan">年报 预约 '+day+' 披露</span><span>年报业绩预告 预增 不低于 50% · 12-20 公告</span></p>')
  assert.deepEqual(spans(line({forecast:{...forecast,type:'首亏',profit:{max:-9000}}})),['年报业绩预告 首亏 净利润 不高于 -9000 万元 · 12-20 公告'])
  assert.deepEqual(spans(line({next:[{period:year,on,before:'2027-03-30'},{period:quarter,on}]})),['年报（原定 03-30）、一季报 预约 '+day+' 披露'])
})
