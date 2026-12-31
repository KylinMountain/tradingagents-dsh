import assert from 'node:assert/strict'
import test from 'node:test'
import {answerCards,parseAnswerCards,placeCards} from '../../src/ui/answer-cards.ts'
import {markdownBlocks} from '../../src/ui/markdown.ts'
import {boundsOf,changeText,createScreenClient,onScreens,parseResult,parseScreens,typed,withBounds,type ScreenRule} from '../../src/ui/screen-api.ts'

const rule:ScreenRule={scope:{},where:[{field:'total_mv',max:200,assumed:true},{any:[{field:'pb',max:3},{field:'amount_ratio',min:2}]}]}
const field=(key:string)=>({key,label:key,unit:'倍',means:'',group:''})
const result={date:'2026-12-29',stocks:5216,inScope:5000,total:1,steps:[{met:9,left:9,unknown:0},{met:1,left:1,unknown:2}],fields:['total_mv','pb','amount_ratio'].map(field),rows:[['300001.SZ','甲','','创业板',60,null,2.5]]}

test('a result is taken in whole or not at all, and a row of another shape is left out',()=>{
  assert.deepEqual(parseResult(result,rule),result)
  assert.equal(parseResult({...result,rows:[...result.rows,['300001','x','','',1,1,1],['300002.SZ','乙','','',1,1]]},rule)!.rows.length,1)
  for(const bad of [{...result,steps:result.steps.slice(1)},{...result,date:'20261229'},{...result,total:-1},{...result,fields:[{key:'pb'}]},null])assert.equal(parseResult(bad,rule),undefined)
})

test('bounds are changed one by one, a condition taken out, and an any left with one is that one',()=>{
  assert.deepEqual(boundsOf(rule).map(({at,nth})=>[at,nth]),[[0,undefined],[1,0],[1,1]])
  const [mv,pb,ratio]=boundsOf(rule).map(({bound})=>bound)
  assert.deepEqual(withBounds(rule,[mv,pb,ratio]),rule)
  assert.deepEqual(withBounds(rule,[{field:'total_mv',max:100},pb,null]).where,[{field:'total_mv',max:100},{field:'pb',max:3}])
  assert.deepEqual(withBounds(rule,[null,null,null]).where,[])
  assert.deepEqual([typed(' 1,000 '),typed('-3.5'),typed('.5'),typed(''),typed('十'),typed('1e9'),typed('0x10')],[1000,-3.5,.5,undefined,null,null,null])
})

test('saved rules are read, and what came and went is said in a line',()=>{
  const item={id:'a',name:'小市值',rule,result,change:{since:'2026-12-28',entered:[{symbol:'300001.SZ',name:'甲'}],left:[]}}
  const saved=parseScreens({screens:{max:30,items:[item,{id:'b',name:'坏',rule:{}},{...item,id:'c',result:{}}]}})!
  assert.deepEqual([saved.max,saved.items.map(i=>[i.id,!!i.result,!!i.change])],[30,[['a',true,true],['c',false,false]]])
  assert.equal(changeText(saved.items[0].change!),'和 12-28 比：新进 1 只（甲）')
  assert.equal(changeText({since:'2026-12-28',entered:[],left:[]}),'和 12-28 比：没有变化')
  assert.equal(parseScreens({}),null)
  assert.deepEqual([parseScreens({screens:{items:[],setAside:'screens.unreadable-20261230-1a2b3c4d.json'}})!.setAside,parseScreens({screens:{items:[],setAside:'../x y'}})!.setAside],['screens.unreadable-20261230-1a2b3c4d.json',undefined])
})

test('the client says why a rule was not run',async()=>{
  const replies:[number,unknown][]=[[200,{ok:true,rule,result}],[422,{ok:false,code:'SCREEN_NAME_TAKEN'}],[200,{ok:false,code:'CLOUD_NOT_OFFERED'}],[200,{ok:true,rule,result:{}}]], sent:unknown[]=[]
  const client=createScreenClient(async(url,options)=>{sent.push([url,options?.body]);const [status,body]=replies.shift()!;return new Response(JSON.stringify(body),{status})})
  assert.deepEqual((await client.run(rule)).result.rows,result.rows)
  assert.deepEqual(sent[0],['/api/tradingagents/data',JSON.stringify({action:'screen_run',rule})])
  await assert.rejects(client.act({action:'screen_save',name:'x',rule}),/同名的策略/)
  await assert.rejects(client.vocabulary(),/还不支持选股/)
  await assert.rejects(client.run(rule),/未确认/)
})

test('a rule an answer ran stands after the words, and one alone is enough for cards',()=>{
  const cards=parseAnswerCards({screens:[{name:'小市值',rule,result},{name:'坏',rule,result:{}}]},()=>null)!
  assert.deepEqual(cards.screens!.map(s=>s.name),['小市值'])
  const drawn=answerCards(cards,'')
  assert.deepEqual(drawn.map(card=>card.key),['screen/小市值'])
  assert.deepEqual([...placeCards(markdownBlocks('剩 1 只。\n\n可以再改。',false),drawn).keys()],[1])
})

test('whoever shows a saved rule is told when one is changed on the page, and no more once it is gone',async()=>{
  const client=createScreenClient(async()=>new Response(JSON.stringify({ok:true,screens:{max:30,items:[{id:'a',name:'新名',rule}]}}))), told:string[]=[]
  const off=onScreens(({items})=>told.push(items.map(i=>i.name).join()))
  await client.act({action:'screen_rename',id:'a',name:'新名'})
  off()
  await client.act({action:'screen_remove',id:'b'})
  assert.deepEqual(told,['新名'])
})
