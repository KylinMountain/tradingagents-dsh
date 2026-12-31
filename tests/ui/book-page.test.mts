import assert from 'node:assert/strict'
import {mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
import test,{type TestContext} from 'node:test'
import {build} from 'esbuild'
import {defaultSettings} from '../../src/host/book-rules.mjs'

/** React stands in for one component drawn again and again, as for the page of the strategies. */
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
export const memo=component=>component
export const Fragment='fragment'
export const jsx=(type,props,key)=>({type,props,key}), jsxs=jsx
export default {Fragment}`
type Element={type:unknown;key?:unknown;props:Record<string,any>}
/** Everything a component draws, the components inside it drawn too. */
const drawn=(node:unknown):Element[]=>Array.isArray(node)?node.flatMap(drawn):!node||typeof node!=='object'?[]:
  typeof (node as Element).type==='function'?drawn(((node as Element).type as (props:object)=>unknown)((node as Element).props)):[node as Element,...drawn((node as Element).props.children)]
const text=(node:unknown):string=>Array.isArray(node)?node.map(text).join(''):node===null||node===undefined||typeof node==='boolean'?'':typeof node!=='object'?String(node):
  typeof (node as Element).type==='function'?text(((node as Element).type as (props:object)=>unknown)((node as Element).props)):text((node as Element).props.children)
async function load(t:TestContext){
  // A page reads again every few minutes for as long as it is open: here nothing waits for that.
  t.mock.timers.enable({apis:['setInterval']})
  const dir=await mkdtemp(join(tmpdir(),'ta-book-'))
  t.after(()=>rm(dir,{recursive:true,force:true}))
  await build({stdin:{contents:"export * from './src/ui/Book.tsx';export {viewsWith} from './src/ui/TradingTerminal.tsx';export {Screens} from './src/ui/Screen.tsx';export {fresh,rewind,settle} from 'react'",resolveDir:process.cwd(),loader:'ts'},
    bundle:true,format:'esm',platform:'browser',jsx:'automatic',outfile:join(dir,'out.mjs'),logLevel:'silent',
    plugins:[{name:'react',setup(on){
      on.onResolve({filter:/^react(\/jsx-runtime)?$/},()=>({path:'react',namespace:'stub'}))
      on.onLoad({filter:/./,namespace:'stub'},()=>({contents:react,loader:'js'}))
    }}]})
  return import(pathToFileURL(join(dir,'out.mjs')).href)
}
const tick=()=>new Promise(done=>setTimeout(done,5))
const account={id:'b1',strategy:'s1',name:'小市值',settings:defaultSettings,opened:'2026-03-02T12:00:00.000Z',cash:500_000,value:510_000,equity:1_010_000,session:'2026-03-03',
  marks:[{session:'2026-03-02',cash:1_000_000,value:0,equity:1_000_000,ewPct:1,stale:0},{session:'2026-03-03',cash:500_000,value:510_000,equity:1_010_000,ewPct:0.5,stale:0}],
  holdings:[{code:'600001.SH',name:'甲',shares:49_200,cost:10.16,bought:'2026-03-03',held:1,high:10.2,last:10.2,traded:false}],
  orders:[{id:3,side:'sell',code:'600001.SH',name:'甲',decided:'2026-03-03',reason:'stop',state:'blocked',why:'limit'}],
  trades:[{order:1,session:'2026-03-03',side:'buy',code:'600001.SH',name:'甲',price:10.15,shares:49_200,amount:499_380,commission:149.81,stamp:0,transfer:4.99,slippage:249.69,cash:500_215.51,reason:'list',decided:'2026-03-02'}],
  lists:[{session:'2026-03-03',recordedAt:'2026-03-04T02:00:00.000Z',late:true,stocks:[{code:'600002.SH',name:'乙'}]},
    {session:'2026-03-02',recordedAt:'2026-03-02T12:00:00.000Z',late:false,stocks:[{code:'600001.SH',name:'甲',state:'done'},{code:'600003.SH',name:'丙',state:'cancelled',why:'limit'}]}]}
const books=(accounts:object[])=>({ok:true,book:{defaults:{settings:defaultSettings},accounts:accounts.map(({trades:_,lists:__,...rest}:any)=>rest)}})

test('the tab of the books stands among the others only for an installation that keeps them',async t=>{
  const page=await load(t)
  const without=page.viewsWith(false), withIt=page.viewsWith(true)
  assert.deepEqual(without.map((v:{id:string})=>v.id),['chat','market','boards','screens','trades','briefs','watchlist','history'])
  assert.doesNotMatch(JSON.stringify(without),/book|模拟持仓/)
  assert.deepEqual(withIt.map((v:{id:string;name:string})=>v.id+v.name),['chat研究','market大盘','boards板块','screens选股','book模拟持仓','trades持仓分析','briefs今日资讯','watchlist自选股','history历史研究'])
})

test('the page of the strategies offers a book only where books are kept, and only on a strategy that runs daily',async t=>{
  const page=await load(t)
  // Whether the system's notifications are allowed is asked of the window; here there is none to allow them.
  const g=globalThis as {window?:unknown}
  g.window={addEventListener(){},removeEventListener(){}}
  t.after(()=>{delete g.window})
  const rule={scope:{},where:[{field:'pb',max:3}]}
  const items=[{id:'s1',name:'甲策略',rule,auto:{time:'close'}},{id:'s2',name:'乙策略',rule,auto:{time:'close'}},{id:'s3',name:'丙策略',rule}]
  const asked:string[]=[]
  t.mock.method(globalThis,'fetch',async(url:string)=>{
    asked.push(url)
    return new Response(JSON.stringify(url.endsWith('?book=1')?books([account]):url.includes('screenFields')?{ok:true,vocabulary:{date:'2026-03-03',fields:[{key:'pb',label:'市净率',unit:'',group:'估值',means:''}]}}
      :url.includes('screenAuto')?{ok:true,runs:[]}:{ok:true,screens:{max:30,items}}))
  })
  async function words(props:object){
    page.fresh();asked.length=0
    const draw=()=>{page.rewind();const all=page.Screens(props);page.settle();return all}
    draw();await tick();draw();await tick()
    return text(draw())
  }
  const plain=await words({})
  assert.doesNotMatch(plain,/模拟持仓/)
  assert.ok(asked.every(url=>!url.includes('book')),asked.join())
  const kept=await words({book(){}})
  assert.ok(asked.some(url=>url.endsWith('?book=1')))
  // One has its book, one may open one, and one that does not run daily is offered none.
  assert.equal(kept.match(/模拟持仓运行中/g)?.length,1)
  assert.equal(kept.match(/开模拟持仓/g)?.length,1)
  assert.match(kept,/甲策略.*模拟持仓运行中 · 03-02 开看模拟持仓.*乙策略.*开模拟持仓.*丙策略(?!.*模拟持仓)/s)
})

test('an account shows what the rules did: its figures with their count, what it holds, what waits, each trade with why, and each day\'s list',async t=>{
  const page=await load(t)
  t.mock.method(globalThis,'fetch',async(url:string,options?:{body?:string})=>new Response(JSON.stringify(options?.body?books([{...account,closed:'2026-03-05T02:00:00.000Z',closedWhy:'owner'}])
    :url.endsWith('?book=1')?books([account]):{ok:true,account})))
  page.fresh()
  const draw=()=>{page.rewind();const all=page.Book({});page.settle();return all}
  assert.match(text(draw()),/正在读取模拟持仓/)
  await tick();draw();await tick()
  const said=text(draw())
  for(const part of [/我的模拟持仓 1 个在运行/,/小市值03-03 收盘 · 净值 1,010,000 · \+1\.00%/,/本金 100 万 · 最多 10 只/,/收益\+1\.00%同期等权\+0\.50%超额\+0\.50百分点最大回撤0\.00%成交1 笔已平仓 0 笔盈利占比—已平仓 0 笔平均持有—已平仓 0 笔运行交易日2自 03-02/,
    /持仓 1 \/ 10 只 · 现金 500,000/,/甲当日无成交600001/,/待成交 1 笔/,/卖出止损03-03 收盘—开盘跌停，顺延/,/03-03 开盘买入10\.1549200499,380404\.49进入名单03-02 收盘决定/,
    /03-03记录晚于次日 09:15，未下单乙未下单/,/03-02甲已买入丙未买入 · 开盘涨停/])assert.match(said,part)
  // Nothing on the page advises, forecasts or disclaims.
  assert.doesNotMatch(said,/建议|推荐|预测|看好|看空|仅供参考|胜率|跑赢|买点|卖点/)
  const all=drawn(draw())
  assert.equal(all.filter(e=>e.type==='path'&&e.props.d?.startsWith('M0.00 ')).length,2)
  // Closing is asked once, then done.
  const button=(label:string)=>drawn(draw()).find(e=>e.type==='button'&&text(e)===label)
  assert.equal(button('确定关闭'),undefined)
  button('关闭模拟持仓')!.props.onClick()
  assert.ok(button('取消'))
  button('确定关闭')!.props.onClick()
  await tick();draw();await tick()
  const after=text(draw())
  assert.match(after,/小市值已关闭/)
  assert.match(after,/03-05 · 手动关闭/)
  assert.equal(button('关闭模拟持仓'),undefined)
})

test('no book yet is said in a line, and a refusal is said in place of the page',async t=>{
  const page=await load(t)
  let reply:[number,object]=[200,books([])]
  t.mock.method(globalThis,'fetch',async()=>new Response(JSON.stringify(reply[1]),{status:reply[0]}))
  const shown=async()=>{page.fresh();const draw=()=>{page.rewind();const all=page.Book({});page.settle();return all};draw();await tick();return text(draw())}
  assert.equal(await shown(),'还没有模拟持仓。')
  reply=[503,{ok:false,code:'DATA_UNAVAILABLE'}]
  assert.match(await shown(),/暂时无法读取/)
})
