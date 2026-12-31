import assert from 'node:assert/strict'
import {mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
import test,{type TestContext} from 'node:test'
import {build} from 'esbuild'
import {createTrades} from '../../src/host/trades.mjs'

/** React stands in for one component drawn again and again, as for the page of the books. */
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
  const dir=await mkdtemp(join(tmpdir(),'ta-trade-page-'))
  t.after(()=>rm(dir,{recursive:true,force:true}))
  await build({stdin:{contents:"export * from './src/ui/Trades.tsx';export {viewsWith} from './src/ui/TradingTerminal.tsx';export {DetailRail} from './src/ui/Research.tsx';export {tradeCss} from './src/ui/trade-css.ts';export {TradeRefusal} from './src/ui/trade-api.ts';export {fresh,rewind,settle} from 'react'",resolveDir:process.cwd(),loader:'ts'},
    bundle:true,format:'esm',platform:'browser',jsx:'automatic',outfile:join(dir,'out.mjs'),logLevel:'silent',
    plugins:[{name:'react',setup(on){
      on.onResolve({filter:/^react(\/jsx-runtime)?$/},()=>({path:'react',namespace:'stub'}))
      on.onLoad({filter:/./,namespace:'stub'},()=>({contents:react,loader:'js'}))
    }}]})
  return import(pathToFileURL(join(dir,'out.mjs')).href)
}
const tick=()=>new Promise(done=>setTimeout(done,5))
const stocks=[['300750.SZ','宁德时代'],['600519.SH','贵州茅台'],['000858.SZ','五粮液'],['601318.SH','中国平安'],['000001.SZ','平安银行']]
/** The Host's own record behind the page's requests, with what the page asked of it. */
async function host(t:TestContext,seed:object[]=[]){
  const dir=await mkdtemp(join(tmpdir(),'ta-trade-host-'))
  const sent:unknown[]=[], asked:{url:string;action?:string}[]=[]
  const trades=createTrades({directory:dir,clock:()=>Date.parse('2026-12-31T04:00:00Z'),
    resolve:async(query:string)=>query==='平安'?[{symbol:'601318.SH',name:'中国平安'},{symbol:'000001.SZ',name:'平安银行'}]:stocks.filter(([symbol,name])=>query.includes(name)||query.includes(symbol.slice(0,6))).map(([symbol,name])=>({symbol,name})),
    review:async(rows:unknown[])=>{sent.push(rows);return {ok:true,open:false}}})
  t.after(async()=>{trades.close();await rm(dir,{recursive:true,force:true})})
  for(const trade of seed)assert.equal((await trades.change({action:'trade_add',trade,again:true})).ok,true)
  t.mock.method(globalThis,'fetch',async(url:string,options?:{body?:string})=>{
    const input=options?.body?JSON.parse(options.body):undefined
    asked.push({url,...(input?{action:input.action}:{})})
    const result=input?await trades.change(input):await trades.view()
    return new Response(JSON.stringify(result),{status:result.ok?200:422})
  })
  return {trades,sent,asked}
}
const T=(date:string,stock:string,side:string,price:number,shares:number,rest={})=>({date,stock,side,price,shares,...rest})
const record=[T('20260914','贵州茅台','buy',1420,100,{fees:35.5,note:'估值回到低位'}),T('20261009','宁德时代','buy',352.4,300,{fees:26.4}),T('20261103','贵州茅台','sell',1505.5,100,{fees:112.9}),
  T('20261118','宁德时代','sell',341.2,200,{fees:60,note:'跌破 20 日线'}),T('20261110','中国平安','buy',58.32,1000)]

test('the tab of the trades stands among the others for everyone, marked as an experiment, and so does the head of its page',async t=>{
  const page=await load(t)
  for(const book of [false,true]){
    const tab=page.viewsWith(book).find((v:{id:string})=>v.id==='trades')
    assert.deepEqual(tab,{id:'trades',name:'持仓分析',mark:'实验'})
  }
  // No other page is marked.
  assert.deepEqual(page.viewsWith(true).filter((v:{mark?:string})=>v.mark).map((v:{id:string})=>v.id),['trades'])
  await host(t)
  const g=globalThis as {document?:unknown}
  g.document={addEventListener(){},removeEventListener(){},querySelector:()=>null}
  t.after(()=>{delete g.document})
  page.fresh()
  const all=drawn(page.DetailRail({host:{},detail:{kind:'trades'},close(){},narrow:false,page:true}))
  const head=all.find(e=>e.type==='h2')!
  assert.equal(text(head),'持仓分析实验')
  assert.equal(all.find(e=>e.type==='em'&&e.props.className==='view-mark')&&text(all.find(e=>e.props.className==='view-mark')),'实验')
  assert.match(page.tradeCss,/\.view-mark\{/)
})

test('an empty record is said in a line, with where it is kept said once and nothing to analyse',async t=>{
  const page=await load(t)
  const {asked,sent}=await host(t)
  page.fresh()
  const draw=()=>{page.rewind();const all=page.Trades({});page.settle();return all}
  assert.match(text(draw()),/正在读取交易记录/)
  await tick();draw();await tick()
  const said=text(draw())
  assert.equal(said,'我的交易 0 笔 · 保存在这台电脑上记一笔分析还没有交易记录。')
  const analyse=drawn(draw()).find(e=>e.type==='button'&&text(e)==='分析')!
  assert.equal(analyse.props.disabled,true)
  // The page read the record, and asked for nothing else: no price, no quote, no review.
  assert.deepEqual(asked,[{url:'/api/tradingagents/data?trades=1'}])
  assert.deepEqual(sent,[])
})

test('the record shows what is held, the closed trades and every row, from the entered prices and fees alone',async t=>{
  const page=await load(t)
  const {asked,sent}=await host(t,record)
  page.fresh()
  const draw=()=>{page.rewind();const all=page.Trades({});page.settle();return all}
  draw();await tick();draw();await tick()
  const said=text(draw())
  for(const part of [/我的交易 5 笔 · 保存在这台电脑上记一笔分析/,/持仓2 只成本 93,568\.80已平仓2 笔已平仓盈亏\+6,084\.00按录入的价格和费用盈利笔数1 \/ 2/,
    /持仓 2 只股票股数每股成本成本最早买入宁德时代300750100352\.48835,248\.8010-09中国平安601318100058\.32058,320\.0011-10/,
    /已平仓 2 笔股票买入卖出股数持有盈亏（元）盈亏宁德时代30075010-09352\.4011-18341\.2020040 天-2,317\.60-3\.29%贵州茅台60051909-141420\.0011-031505\.5010050 天\+8,401\.60\+5\.92%/,
    /全部记录 5 笔股票日期方向价格股数金额费用备注操作宁德时代30075011-18卖出341\.2020068,240\.0060\.00跌破 20 日线修改删除/,/贵州茅台60051909-14买入1420\.00100142,000\.0035\.50估值回到低位修改删除/])assert.match(said,part)
  // Where it is kept is said once; nothing advises, forecasts, disclaims or explains.
  assert.equal(said.match(/这台电脑/g)?.length,1)
  assert.doesNotMatch(said,/建议|推荐|预测|看好|看空|仅供参考|胜率|跑赢|买点|卖点|上传|不构成|点击|先进先出/)
  const tones=drawn(draw()).filter(e=>e.type==='td'&&e.props['data-tone']).map(e=>[text(e),e.props['data-tone']])
  assert.deepEqual(tones,[['-2,317.60','down'],['-3.29%','down'],['+8,401.60','up'],['+5.92%','up']])
  assert.equal(drawn(draw()).some(e=>e.props.className==='trade-flag'),false)
  // A row is taken out when asked twice, and the figures follow.
  const button=(label:string,nth=0)=>drawn(draw()).filter(e=>e.type==='button'&&text(e)===label)[nth]
  assert.equal(button('确定删除'),undefined)
  button('删除')!.props.onClick()
  assert.ok(button('取消'))
  button('确定删除')!.props.onClick()
  await tick();draw();await tick()
  const after=text(draw())
  assert.match(after,/我的交易 4 笔/)
  assert.match(after,/宁德时代300750300352\.488105,746\.4010-09/)
  assert.match(after,/已平仓 1 笔/)
  assert.deepEqual(asked.map(a=>a.action??a.url),['/api/tradingagents/data?trades=1','trade_delete'])
  assert.deepEqual(sent,[])
})

test('what is wrong stands beside the row it concerns: a row entered twice on both, a missing purchase with its stock and days',async t=>{
  const page=await load(t)
  await host(t,[...record,T('20261110','中国平安','buy',58.32,1000),T('20261202','五粮液','sell',128.4,300),T('20261216','宁德时代','sell',355,300)])
  page.fresh()
  const draw=()=>{page.rewind();const all=page.Trades({});page.settle();return all}
  draw();await tick();draw();await tick()
  const rows=drawn(draw()).filter(e=>e.type==='tr'&&e.props['data-trade']!==undefined)
  const flagged=rows.filter(row=>row.props['data-flagged']).map(row=>drawn(row.props.children).filter(e=>e.props.className==='trade-flag').map(text).join())
  assert.deepEqual(flagged,['宁德时代 多卖 200 股，11-18 到 12-16 之间少一笔买入','五粮液 多卖 300 股，12-02 之前少一笔买入','同一笔记了 2 次','同一笔记了 2 次'])
  assert.equal(rows.length,8)
  // The flag is inside the row's own first cell, and the rows without one carry none.
  assert.equal(rows.filter(row=>!row.props['data-flagged']).every(row=>!drawn(row.props.children).some(e=>e.props.className==='trade-flag')),true)
})

test('the trades are sent for the review at the press of 分析 and not before, and a service that does not do it yet is 暂未开通',async t=>{
  const page=await load(t)
  const {asked,sent}=await host(t,record)
  page.fresh()
  const draw=()=>{page.rewind();const all=page.Trades({});page.settle();return all}
  draw();await tick();draw();await tick()
  assert.doesNotMatch(text(draw()),/暂未开通/)
  assert.deepEqual(sent,[])
  const analyse=()=>drawn(draw()).find(e=>e.type==='button'&&['分析','正在分析…'].includes(text(e)))!
  assert.equal(analyse().props.disabled,false)
  analyse().props.onClick()
  assert.deepEqual([text(analyse()),analyse().props.disabled],['正在分析…',true])
  await tick();draw();await tick()
  const said=text(draw())
  assert.match(said,/保存在这台电脑上记一笔分析暂未开通持仓/)
  const place=drawn(draw()).find(e=>e.props.className==='trade-review')!
  assert.deepEqual([place.type,place.props['data-open'],text(place)],['section',false,'暂未开通'])
  // Not an error: nothing is said as one.
  assert.equal(drawn(draw()).some(e=>e.props.role==='alert'||e.props.className==='watch-note'),false)
  assert.equal(sent.length,1)
  assert.deepEqual(asked.map(a=>a.action??a.url),['/api/tradingagents/data?trades=1','trade_review'])
})

test('a trade is typed into the form: what is wrong is said, several stocks are chosen among, and a row said twice is kept when it is a second one',async t=>{
  const page=await load(t)
  const saved:[object,boolean][]=[]
  let refuse:Error|undefined
  const props={save:async(trade:object,again:boolean)=>{saved.push([trade,again]);if(refuse)throw refuse},close(){}}
  page.fresh()
  const draw=()=>{page.rewind();const all=page.TradeForm(props);page.settle();return all}
  const field=(label:string)=>drawn(draw()).find(e=>e.type==='label'&&text(e.props.children[0])===label)!.props.children[1]
  const type=(label:string,value:string)=>field(label).props.onChange({currentTarget:{value}})
  const submit=()=>drawn(draw()).find(e=>e.type==='form')!.props.onSubmit({preventDefault(){}})
  const note=()=>drawn(draw()).filter(e=>e.props.role==='alert').map(text).join()
  assert.equal(text(draw()),'成交日期股票方向买入卖出价格（元）股数费用（元）备注保存取消')
  assert.deepEqual([field('成交日期').props.type,field('成交日期').props.max===field('成交日期').props.value,field('费用（元）').props.placeholder,field('备注').props.placeholder],['date',true,'选填','选填：为什么买，为什么卖'])
  submit()
  assert.equal(note(),'请填股票名称或代码。')
  type('股票','平安');type('价格（元）','58.32');type('股数','1000');type('成交日期','2026-11-10')
  const {TradeRefusal}=page
  refuse=new TradeRefusal('TRADE_AMBIGUOUS',{matches:[{symbol:'601318.SH',name:'中国平安'},{symbol:'000001.SZ',name:'平安银行'}]})
  submit();await tick()
  assert.equal(note(),'不止一只股票符合，请选一只。')
  assert.deepEqual(saved.at(-1),[{date:'20261110',stock:'平安',side:'buy',price:58.32,shares:1000},false])
  const choice=drawn(draw()).filter(e=>e.type==='button'&&/^(中国平安|平安银行)/.test(text(e)))
  assert.deepEqual(choice.map(text),['中国平安 601318','平安银行 000001'])
  // The one chosen is sent by its code; said to be there already, it is kept when it is said to be another.
  refuse=new TradeRefusal('TRADE_DUPLICATE',{same:[4]})
  choice[0].props.onClick();await tick()
  assert.deepEqual(saved.at(-1),[{date:'20261110',stock:'601318.SH',side:'buy',price:58.32,shares:1000},false])
  assert.equal(note(),'记录里已有相同的一笔。')
  const second=drawn(draw()).find(e=>e.type==='button'&&text(e)==='是另一笔，仍然保存')!
  refuse=undefined
  second.props.onClick();await tick()
  assert.deepEqual(saved.at(-1),[{date:'20261110',stock:'601318.SH',side:'buy',price:58.32,shares:1000},true])
  assert.equal(note(),'')
})
