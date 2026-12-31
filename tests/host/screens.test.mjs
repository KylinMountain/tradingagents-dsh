import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { screenCards, withCards } from '../../src/host/answer-cards.mjs'
import { cloudClient } from '../../src/host/cloud.mjs'
import { mountResearchRoute } from '../../src/host/research-host.mjs'
import { conversationReads, readsPrompt } from '../../src/host/conversation-reads.mjs'
import { conditionText, orderText, readRule, scopeText, screenResult, wireRule } from '../../src/host/screen-rule.mjs'
import { createScreens, maxScreens, savedLines } from '../../src/host/screens.mjs'

const field=(key,label,unit)=>({key,label,unit,group:'组',means:label+'的意思',as_of:'20261229',known:5000})
const mv=field('total_mv','总市值','亿元'), ratio=field('amount_ratio','放量倍数','倍'), ups=field('limit_ups_20','20 日涨停次数','次')
const vocabulary={trade_date:'20261229',stocks:5216,fields:[mv,{...ratio,known:3000},ups],markets:['主板','创业板'],industries:['银行'],boards:['机器人概念','人形机器人','白酒'],boards_as_of:'20260921'}
const answer=(rows,{day='20261229',total=rows.length,where=1}={})=>({trade_date:day,stocks:5216,in_scope:310,total,columns:[mv],boards_as_of:'20260921',
  steps:Array.from({length:where},(_,i)=>({met:200-i,left:rows.length,unknown:i})),fields:['ts_code','name','industry','market','total_mv'],items:rows.map(([code,name,value=60])=>[code,name,'机械','主板',value])})
const small={scope:{},where:[{field:'total_mv',max:200}]}
const A=['300001.SZ','甲'], B=['300002.SZ','乙'], C=['600003.SH','丙']

test('a rule is read into one form, and everything wrong with it is told at once',()=>{
  const {rule}=readRule({scope:{boards:['白酒','白酒'],industries:[],markets:null,exclude_st:false,watchlist:true},where:[{field:'total_mv',min:50,max:200,assumed:true,any:null},
    {any:[{field:'amount_ratio',min:1.5},{field:'limit_ups_20',min:1,assumed:false}]},{any:[{field:'pb',max:3}]}],order:{field:'total_mv'}})
  assert.deepEqual(rule,{scope:{boards:['白酒'],watchlist:true},where:[{field:'total_mv',min:50,max:200,assumed:true},{any:[{field:'amount_ratio',min:1.5},{field:'limit_ups_20',min:1}]},{field:'pb',max:3}],order:{field:'total_mv',desc:false}})
  assert.deepEqual(readRule(rule).rule,rule)
  const {problems}=readRule({scope:{codes:['600519'],boards:'白酒'},where:[{field:'pb'},{field:'pe_ttm',min:9,max:1},{field:'pb',min:'3'},{field:'Pb',min:1}],order:{by:'pb'}})
  assert.equal(problems.length,8)
  assert.match(problems.join('\n'),/list of names[\s\S]*600519\.SH[\s\S]*pb needs min[\s\S]*min above max[\s\S]*pb min must be a number/)
  for(const empty of [{},{scope:{exclude_st:true},where:[]},{scope:{markets:['主板']}}])assert.match(readRule(empty).problems[0],/needs a condition/)
  assert.match(readRule({where:Array.from({length:21},()=>({field:'pb',max:1}))}).problems[0],/21 conditions, at most 20/)
  assert.ok(readRule(null).problems)
})

test('the service is sent field names and numbers, and nothing this computer keeps to itself',()=>{
  const rule={scope:{watchlist:true,codes:['600003.SH','300001.SZ'],exclude_st:true},where:[{field:'total_mv',max:200,assumed:true},{any:[{field:'pb',max:3,assumed:true},{field:'pb',min:9}]}]}
  assert.deepEqual(wireRule(rule,['300001.SZ','300002.SZ']),{scope:{codes:['300001.SZ'],exclude_st:true},where:[{field:'total_mv',max:200},{any:[{field:'pb',max:3},{field:'pb',min:9}]}]})
  assert.deepEqual(wireRule({scope:{watchlist:true},where:[]},['300001.SZ']).scope,{codes:['300001.SZ']})
})

test('conditions, scope and order in words',()=>{
  const fields=new Map([mv,ratio].map(f=>[f.key,f]))
  assert.equal(conditionText({field:'total_mv',min:50,max:200},fields),'总市值 50 到 200 亿元')
  assert.equal(conditionText({any:[{field:'amount_ratio',min:1.5},{field:'x',max:3}]},fields),'放量倍数 不低于 1.5 倍，或 x 不高于 3')
  assert.equal(scopeText({}),'沪深 A 股')
  assert.equal(scopeText({boards:['白酒','机器人概念'],markets:['主板'],exclude_st:true}),'白酒、机器人概念（任一） · 主板 · 不含 ST')
  assert.equal(scopeText({watchlist:true,boards:['白酒'],all_boards:true}),'自选股 · 白酒')
  assert.equal(orderText(undefined,fields),'按代码')
  assert.equal(orderText({field:'total_mv',desc:true},fields),'按总市值从高到低')
})

test('the cloud runs a rule: its answer strictly read, a wrong rule with what is wrong, and the service\'s state untouched',async()=>{
  const sent=[]
  let reply=[200,{code:0,data:answer([A])}]
  const cloud=cloudClient({url:'https://cloud.test',fetch:async(url,options)=>{sent.push([url,options.method,options.body]);return new Response(JSON.stringify(reply[1]),{status:reply[0]})}})
  const got=await cloud.screen(small)
  assert.deepEqual(got.rows,[['300001.SZ','甲','机械','主板',60]])
  assert.deepEqual([got.date,got.total,got.steps[0],got.boardsAsOf],['2026-12-29',1,{met:200,left:1,unknown:0},'2026-09-21'])
  assert.deepEqual(sent[0],['https://cloud.test/v1/screen','POST',JSON.stringify(small)])
  assert.equal(cloud.status().state,'unused')
  const fails=async(status,body,code)=>{reply=[status,body];await assert.rejects(cloud.screen(small),error=>{assert.equal(error.code,code);return true})}
  await fails(400,{code:'BAD_RULE',problems:['no field "x"',7]},'SCREEN_BAD_RULE')
  await cloud.screen(small).catch(error=>assert.deepEqual(error.problems,['no field "x"']))
  await fails(429,{code:'RATE_LIMITED'},'CLOUD_RATE_LIMITED')
  await fails(404,{},'CLOUD_NOT_OFFERED')
  await fails(503,{code:'UNAVAILABLE'},'CLOUD_UNAVAILABLE')
  await fails(200,{code:0,data:answer([A],{where:2})},'CLOUD_UNAVAILABLE')
  await fails(200,{code:0,data:{...answer([A]),columns:[{key:7}]}},'CLOUD_UNAVAILABLE')
  assert.equal(cloud.status().state,'unused')
  reply=[200,{code:0,data:vocabulary}]
  assert.deepEqual((await cloud.screenFields()).fields.map(f=>f.key),['total_mv','amount_ratio','limit_ups_20'])
})

async function store(t,{results,watched=[],clock=()=>Date.parse('2026-12-30T01:00:00Z')}){
  const directory=await mkdtemp(join(tmpdir(),'ta-screens-'))
  t.after(()=>rm(directory,{recursive:true,force:true}))
  const asked=[]
  const make=()=>createScreens({directory,clock,watched:async()=>watched,
    screen:async rule=>{asked.push(rule);const next=results.length>1?results.shift():results[0];if(next instanceof Error)throw next;return screenResult(next)}})
  return {directory,asked,make,screens:make()}
}
const failure=(code,more)=>Object.assign(Error(code),{code,...more})

test('a rule is kept with its result, told of what came and went on a later session, and changed or removed',async t=>{
  const day=(rows,day)=>answer(rows,{day})
  const f=await store(t,{results:[day([A,B],'20261228'),day([B,C],'20261229'),day([B,C],'20261229'),day([C],'20261229')]})
  const saved=await f.screens.change({action:'screen_save',name:' 小市值 ',rule:small})
  const [item]=saved.screens.items
  assert.deepEqual([item.name,item.rule,item.result.date,item.change,saved.screens.max],['小市值',small,'2026-12-28',undefined,maxScreens])
  const later=(await f.screens.change({action:'screen_rerun',id:item.id})).screens.items[0]
  assert.deepEqual(later.change,{since:'2026-12-28',entered:[{symbol:'600003.SH',name:'丙'}],left:[{symbol:'300001.SZ',name:'甲'}]})
  // Run again the same day it still tells of the day before, not of itself.
  assert.deepEqual((await f.screens.change({action:'screen_rerun',id:item.id})).screens.items[0].change,later.change)
  // It is on disk, for its owner alone to read.
  assert.deepEqual((await f.make().view()).screens.items[0].change,later.change)
  assert.equal((await f.screens.change({action:'screen_save',name:'小市值',rule:small})).code,'SCREEN_NAME_TAKEN')
  // Another rule under the old id is not compared with what the old one found.
  const other={scope:{},where:[{field:'total_mv',max:100}]}
  const changed=(await f.screens.change({action:'screen_save',id:item.id,name:'小市值',rule:other})).screens.items
  assert.deepEqual([changed.length,changed[0].id,changed[0].rule,changed[0].change,changed[0].result.total],[1,item.id,other,undefined,1])
  assert.equal((await f.screens.change({action:'screen_rename',id:item.id,name:'微盘'})).screens.items[0].name,'微盘')
  assert.equal((await f.screens.change({action:'screen_rename',id:item.id,name:' '})).code,'SCREEN_NAME_INVALID')
  assert.deepEqual((await f.screens.change({action:'screen_remove',id:item.id})).screens.items,[])
  assert.equal((await f.screens.change({action:'screen_rerun',id:item.id})).code,'SCREEN_NOT_FOUND')
  for(const bad of [{action:'screen_save',name:'x',rule:small,extra:1},{action:'screen_remove'},{action:'screen_run',id:'x'},{action:'other'},null])
    assert.equal((await f.screens.change(bad)).code,'INVALID_INPUT')
})

test('a list cut short is not compared, and the service failing neither loses nor stops a rule',async t=>{
  const short=await store(t,{results:[answer([A],{day:'20261228',total:300}),answer([B])]})
  const {saved:id}=await short.screens.save({name:'长',rule:small})
  assert.equal((await short.screens.change({action:'screen_rerun',id})).screens.items[0].change,undefined)
  const f=await store(t,{results:[failure('CLOUD_UNAVAILABLE')]})
  const saved=await f.screens.save({name:'甲',rule:small})
  assert.deepEqual([saved.ok,saved.screens.items[0].result],[true,undefined])
  assert.deepEqual(await f.screens.change({action:'screen_rerun',id:saved.saved}),{ok:false,code:'CLOUD_UNAVAILABLE'})
  assert.equal((await f.screens.view()).screens.items.length,1)
  const wrong=await store(t,{results:[failure('SCREEN_BAD_RULE',{problems:['no field']})]})
  assert.deepEqual(await wrong.screens.save({name:'甲',rule:small}),{ok:false,code:'SCREEN_BAD_RULE',problems:['no field']})
  // A file that cannot be read is not taken for an empty one and written over: it is set aside as it is.
  await writeFile(join(f.directory,'screens.json'),'{broken')
  const {setAside}=(await f.screens.save({name:'乙',rule:small})).screens
  assert.equal(await readFile(join(f.directory,setAside),'utf8'),'{broken')
})

test('there are only so many, and the watchlist is looked up each time a rule runs',async t=>{
  const f=await store(t,{results:[answer([A])],watched:['300001.SZ']})
  for(let i=0;i<maxScreens;i++)assert.equal((await f.screens.save({name:'规则'+i,rule:small})).ok,true)
  assert.equal((await f.screens.save({name:'再来一条',rule:small})).code,'SCREEN_FULL')
  await f.screens.run({scope:{watchlist:true},where:[]})
  assert.deepEqual(f.asked.at(-1),{scope:{codes:['300001.SZ']},where:[]})
  const count=f.asked.length
  assert.equal((await f.screens.run({scope:{watchlist:true,codes:['600003.SH']},where:[]})).code,'SCREEN_NO_WATCHLIST')
  assert.equal(f.asked.length,count)
  assert.equal((await (await store(t,{results:[answer([A])]})).screens.run({scope:{watchlist:true},where:[]})).code,'SCREEN_NO_WATCHLIST')
})

const tools=desk=>Object.fromEntries(conversationReads(desk,{source:'TradingAgents-AShare Cloud'}).map(tool=>[tool.name,tool.read]))
test('the assistant reads what there is, runs the owner\'s rule and is told each condition\'s part in it',async t=>{
  const f=await store(t,{results:[answer([A,B],{where:2})]})
  const words=(await cloudClient({url:'https://cloud.test',fetch:async()=>new Response(JSON.stringify({code:0,data:vocabulary}))}).screenFields())
  const desk={screenFields:async()=>words,screens:f.screens}, read=tools(desk)
  const listed=await read.ta_screen_fields({})
  assert.deepEqual(listed.fields.slice(0,2),['total_mv 总市值（亿元）：总市值的意思','amount_ratio 放量倍数（倍）：放量倍数的意思；3000 只有数据'])
  assert.deepEqual([listed.session,listed.boards,listed.saved],['2026-12-29','机器人概念、人形机器人、白酒',undefined])
  assert.match(listed.note,/put no other figure in its place/)
  let cards
  const ask={name:'小市值',scope:{boards:['白酒概念']},where:[{field:'total_mv',max:200},{field:'total_mv',min:20,assumed:true}],save:true}
  const got=await read.ta_screen_stocks(ask,{show:made=>{cards=made}})
  assert.deepEqual(got.conditions,['总市值 不高于 200 亿元：单独满足 200 只，到这一条还剩 2 只','总市值 不低于 20 亿元：单独满足 199 只，到这一条还剩 2 只，1 只没有这项数据'])
  assert.deepEqual([got.scope,got.total,got.order,got.stocks[0],got.assumed,got.saved],['白酒：310 只',2,'按代码','甲（300001.SZ，机械）：总市值 60 亿元',['总市值 不低于 20 亿元'],true])
  assert.match(got.note,/no ranking and no recommendation[\s\S]*you chose one/)
  assert.deepEqual(f.asked[0].scope.boards,['白酒'])
  assert.deepEqual([cards.screens[0].name,cards.screens[0].rule.where[1].assumed],['小市值',true])
  assert.deepEqual((await read.ta_screen_fields({})).saved.map(s=>[s.name,s.lastRun.total]),[['小市值',2]])
  // The name is taken: nothing is written over unless the owner asked for that.
  assert.match((await read.ta_screen_stocks(ask)).saving,/Ask whether to replace it/)
  assert.equal((await read.ta_screen_stocks({...ask,replace:true})).saved,true)
  assert.equal((await f.screens.view()).screens.items.length,1)
  // Another board's name is never put in its place, however alike: only a 概念 or 板块 at the end is let go.
  for(const [asked,near] of [['人形机器人执行器','; near it: 机器人概念、人形机器人'],['酱香白酒','; near it: 白酒'],['固态电池','']]){
    const unsure=await read.ta_screen_stocks({name:'x',scope:{boards:[asked]},where:[]})
    assert.deepEqual([unsure.available,unsure.problems],[false,['no one board named '+asked+near]])
  }
  assert.match((await read.ta_screen_stocks({name:'',scope:{},where:[]})).problems.join(),/name is 1 to 30.*needs a condition/)
})

test('screening that is not there is said to be so, and no stock is named from memory',async()=>{
  const old=tools({screenFields:async()=>{throw failure('CLOUD_NOT_OFFERED')},screens:{run:async()=>({ok:false,code:'CLOUD_NOT_OFFERED'}),view:async()=>({ok:false})}})
  for(const got of [await old.ta_screen_fields({}),await old.ta_screen_stocks({name:'x',scope:{},where:small.where})])
    assert.match(got.note,/does not offer screening yet.*name no stock from memory/)
  assert.equal((await tools({}).ta_screen_stocks({name:'x',scope:{},where:small.where})).available,false)
  assert.match(readsPrompt,/add no condition they did not state/)
  assert.match(readsPrompt,/When they give no condition at all .*run nothing/)
})

test('a rule run again under its name takes its own card\'s place, and an answer keeps the last three',()=>{
  const card=(name,total)=>screenCards(name,small,{total})
  let kept=withCards(undefined,{evidence:[{id:'mkt',summary:'大盘'}]})
  assert.equal('screens' in kept,false)
  for(const [name,total] of [['甲',1],['乙',2],['甲',3]])kept=withCards(kept,card(name,total))
  assert.deepEqual(kept.screens.map(s=>[s.name,s.result.total]),[['甲',3],['乙',2]])
  for(const name of ['丙','丁'])kept=withCards(kept,card(name,9))
  assert.deepEqual([kept.screens.map(s=>s.name),kept.evidence.length],[['乙','丙','丁'],1])
})

test('numbers chosen for a whole any are marked, and a bound is told as it is',()=>{
  const {rule}=readRule({where:[{any:[{field:'pb',max:3},{field:'pe_ttm',max:20}],assumed:true}]})
  assert.deepEqual(rule.where,[{any:[{field:'pb',max:3,assumed:true},{field:'pe_ttm',max:20,assumed:true}]}])
  assert.equal(conditionText({field:'x',min:.004,max:.3},new Map()),'x 0.004 到 0.3')
})

test('what came and went is told against the session before, however often today is run and whatever was changed by hand',async t=>{
  const on=(day,...rows)=>answer(rows,{day}), watched=['300001.SZ','300002.SZ']
  const f=await store(t,{watched,results:[on('20261228',A,B),on('20261229',B,C),on('20261229',A,B)]})
  const {saved:id}=await f.screens.save({name:'甲',rule:small}), rerun=async()=>(await f.screens.change({action:'screen_rerun',id})).screens.items[0]
  assert.deepEqual((await rerun()).change.entered.map(s=>s.name),['丙'])
  // The figures of the day were worked out again: the list is the first one's, and so nothing came or went.
  const again=await rerun()
  assert.deepEqual([again.change,'before' in again,'looked' in again],[{since:'2026-12-28',entered:[],left:[]},false,false])

  // A stock put on the watchlist or taken off it did not come or go.
  const own=await store(t,{watched,results:[on('20261228',A,B),on('20261229',B,C)]})
  const kept=await own.screens.save({name:'自选',rule:{...small,scope:{watchlist:true}}})
  watched.splice(0,2,'300002.SZ','600003.SH')
  assert.deepEqual((await own.screens.change({action:'screen_rerun',id:kept.saved})).screens.items[0].change,{since:'2026-12-28',entered:[],left:[]})

  // Held to other stocks it is another rule, though the watchlist is part of both.
  const codes=code=>({...small,scope:{watchlist:true,codes:[code]}})
  const two=await store(t,{watched:['300001.SZ','300002.SZ'],results:[on('20261228',A),on('20261229',B)]})
  const first=await two.screens.save({name:'乙',rule:codes('300001.SZ')})
  assert.equal((await two.screens.save({name:'乙',id:first.saved,rule:codes('300002.SZ')})).screens.items[0].change,undefined)
})

test('a rule changed while it ran keeps no result of the rule before',async t=>{
  let go
  const f=await store(t,{results:[answer([A])]})
  const {saved:id}=await f.screens.save({name:'甲',rule:small})
  const slow=createScreens({directory:f.directory,watched:async()=>[],screen:()=>new Promise(done=>{go=()=>done(screenResult(answer([A,B,C])))})})
  const running=slow.change({action:'screen_rerun',id})
  while(!go)await new Promise(done=>setTimeout(done,1))
  await f.screens.save({name:'甲',id,rule:{scope:{},where:[{field:'total_mv',max:9}]}})
  go()
  assert.equal((await running).screens.items[0].result.total,1)
})

test('changes made at once are all kept, and what this version cannot read is not lost',async t=>{
  const f=await store(t,{results:[answer([A])]}), path=join(f.directory,'screens.json')
  await Promise.all(['甲','乙','丙'].map(name=>f.screens.save({name,rule:small})))
  const file=JSON.parse(await readFile(path,'utf8'))
  assert.deepEqual(file.items.map(i=>i.name).sort(),['丙','乙','甲'].sort())
  const later={id:'later',name:'新版',rule:{scope:{region:'华东'},where:[]}}
  await writeFile(path,JSON.stringify({version:1,items:[later,...file.items]}))
  const seen=await f.screens.change({action:'screen_rename',id:file.items[0].id,name:'丁'})
  assert.equal(seen.screens.items.length,3)
  assert.deepEqual(JSON.parse(await readFile(path,'utf8')).items.at(-1),later)
  for(const other of ['null','{"version":2,"items":[]}','[]']){
    await writeFile(path,other)
    await assert.rejects(f.screens.save({name:'戊',rule:small}))
    assert.equal(await readFile(path,'utf8'),other)
  }
})

test('the assistant is told when rules cannot be read, which account trouble it is, and no more than it can use',async()=>{
  const words=await cloudClient({url:'https://cloud.test',fetch:async()=>new Response(JSON.stringify({code:0,data:vocabulary}))}).screenFields()
  const unread=await tools({screenFields:async()=>words,screens:{view:async()=>{throw Error('x')}}}).ta_screen_fields({})
  assert.match(unread.savedUnread,/Do not say there are none/)
  const refused=await tools({screenFields:async()=>{throw failure('CLOUD_AUTH_FAILED')}}).ta_screen_fields({})
  assert.match(refused.note,/登录已失效，读不到选股数据/)
  const long={scope:{codes:Array.from({length:500},(_,i)=>String(600000+i)+'.SH')},where:[]}
  const lines=savedLines([{name:'长',rule:long},...Array.from({length:29},(_,i)=>({name:'规则'+i,rule:small}))])
  assert.deepEqual([lines[0],lines[1].rule],[{name:'长',tooLong:true},small])
  assert.ok(Buffer.byteLength(JSON.stringify(savedLines(Array.from({length:30},()=>({name:'x',rule:{scope:{codes:long.scope.codes.slice(0,100)},where:[]}})))))<10_000)
})

test('the data route serves the rules and what they are made of to the owner, held to the watchlist kept beside them',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'ta-screen-route-'));t.after(()=>rm(dir,{recursive:true,force:true}))
  let route
  const sent=[], ctx={webServer:{register(r){if(r.path.endsWith('/data'))route=r}}}
  const cloud=cloudClient({url:'https://cloud.test',fetch:async(url,options)=>{
    if(url.endsWith('/v1/screen'))sent.push(JSON.parse(options.body))
    return new Response(JSON.stringify({code:0,data:url.endsWith('/fields')?vocabulary:answer([A],{where:sent.at(-1).where.length})}))
  }})
  mountResearchRoute(ctx,{receiptDirectory:dir},undefined,undefined,undefined,cloud)
  async function call(query,action,kind='owner'){
    const text=JSON.stringify(action??null), res={writeHead(status){this.status=status},end(str){this.body=JSON.parse(str)}}
    const req={method:action?'POST':'GET',url:'/api/tradingagents/data'+query,headers:{'content-type':'application/json','content-length':String(Buffer.byteLength(text))},async *[Symbol.asyncIterator](){yield Buffer.from(text)}}
    await route.handler(req,res,{principal:{kind}})
    return [res.status,res.body]
  }
  assert.deepEqual(await call('?screens=1'),[200,{ok:true,screens:{items:[],max:maxScreens}}])
  assert.equal((await call('?screenFields=1'))[1].vocabulary.fields.length,3)
  for(const query of ['?screens=1','?screenFields=1'])assert.equal((await call(query,undefined,'guest'))[0],403)
  assert.equal((await call('',{action:'screen_run',rule:small},'guest'))[0],403)
  assert.equal((await call('',{action:'screen_run',rule:small}))[1].result.total,1)
  const own={scope:{watchlist:true},where:[]}
  assert.equal((await call('',{action:'screen_run',rule:own}))[1].code,'SCREEN_NO_WATCHLIST')
  await mkdir(join(dir,'data'),{recursive:true})
  await writeFile(join(dir,'data','watchlist.json'),JSON.stringify({version:1,items:[{symbol:'300001.SZ',name:'甲',addedAt:'2026-12-29T17:04:18.668Z'}]}))
  assert.equal((await call('',{action:'screen_run',rule:own}))[1].ok,true)
  assert.deepEqual(sent.at(-1).scope,{codes:['300001.SZ']})
  const [,saved]=await call('',{action:'screen_save',name:'甲',rule:small})
  assert.deepEqual([(await call('?screens=1'))[1].screens.items.map(i=>i.name),(await call('',{action:'screen_remove',id:saved.saved}))[1].screens.items],[['甲'],[]])
})

test('a card of an older answer changes only the rule it knew, and leaves the name the owner has since given it',async t=>{
  const f=await store(t,{results:[answer([A])]}), max=n=>({scope:{},where:[{field:'total_mv',max:n}]}), save=input=>f.screens.change({action:'screen_save',...input})
  const {saved:id}=await save({name:'旧名',rule:max(1)})
  await f.screens.change({action:'screen_rename',id,name:'新名'})
  // Its numbers are as the card knew them: the change is kept, under the name it has now.
  assert.deepEqual((await save({id,rule:max(2),was:max(1)})).screens.items.map(i=>[i.name,i.rule]),[['新名',max(2)]])
  // Changed since the card last knew it: refused, and nothing is written. The same change made again is no conflict.
  assert.deepEqual(await save({id,rule:max(3),was:max(1)}),{ok:false,code:'SCREEN_CHANGED'})
  assert.deepEqual((await f.screens.view()).screens.items.map(i=>[i.name,i.rule]),[['新名',max(2)]])
  assert.equal((await save({id,rule:max(2),was:max(1)})).ok,true)
  assert.equal((await save({id,name:'再改',rule:max(3),was:max(2)})).screens.items[0].name,'再改')
  assert.equal((await save({id,rule:max(4),was:null})).code,'SCREEN_CHANGED')
  assert.equal((await save({id:'gone',rule:max(4)})).code,'SCREEN_NOT_FOUND')
  assert.equal((await save({id,name:' ',rule:max(4)})).code,'SCREEN_NAME_INVALID')
  assert.equal((await save({rule:max(4),was:max(3)})).code,'INVALID_INPUT')
})

test('a rule saved after it ran keeps what it found, though the service would not run it again',async t=>{
  const f=await store(t,{results:[answer([A]),answer([A,B]),failure('CLOUD_RATE_LIMITED')]}), other={scope:{},where:[{field:'total_mv',max:100}]}
  const {saved:id}=await f.screens.save({name:'甲',rule:small})
  assert.equal((await f.screens.change({action:'screen_run',rule:other})).result.total,2)
  assert.equal((await f.screens.change({action:'screen_save',id,rule:other,was:small})).screens.items[0].result.total,2)
  assert.equal(f.asked.length,2)
})

test('a rule saved long after it ran, or after a newer session was seen, is run anew and keeps no old result as today\'s',async t=>{
  let now=Date.parse('2026-12-28T08:30:00Z')
  const other={scope:{},where:[{field:'total_mv',max:100}]}, old=answer([A],{day:'20261228'})
  const f=await store(t,{results:[old,failure('CLOUD_UNAVAILABLE'),answer([A,B]),old,answer([B]),answer([C])],clock:()=>now})
  await f.screens.change({action:'screen_run',rule:small})
  now=Date.parse('2026-12-30T08:30:00Z')
  // The service out of reach: kept without a result, not with one of two days ago.
  const [kept]=(await f.screens.change({action:'screen_save',name:'甲',rule:small})).screens.items
  assert.deepEqual([kept.result,kept.ranAt,f.asked.length],[undefined,undefined,2])
  assert.equal((await f.screens.change({action:'screen_save',name:'乙',rule:small})).screens.items[1].result.date,'2026-12-29')
  // Run a moment ago, but a run since was of a newer session.
  await f.screens.change({action:'screen_run',rule:other})
  await f.screens.change({action:'screen_run',rule:small})
  const last=(await f.screens.change({action:'screen_save',name:'丙',rule:other})).screens.items[2]
  assert.deepEqual([last.result.date,last.result.rows[0][0],f.asked.length],['2026-12-29',C[0],6])
})

test('a file of rules that is empty or cut short is set aside as it is, said so, and the rules begin anew',async t=>{
  const f=await store(t,{results:[answer([A])]}), path=join(f.directory,'screens.json')
  for(const broken of ['','{"version":1,"items":[{"id":"a","na']){
    await writeFile(path,broken)
    const {ok,screens}=await f.make().view()
    assert.deepEqual([ok,screens.items],[true,[]])
    assert.match(screens.setAside,/^screens\.unreadable-[\w-]+\.json$/)
    assert.equal(await readFile(join(f.directory,screens.setAside),'utf8'),broken)
    await assert.rejects(readFile(path),{code:'ENOENT'})
  }
  assert.equal((await readdir(f.directory)).length,2)
  // Said to whoever reads, the page among them, and still when a rule has been kept since.
  await writeFile(path,'')
  const screens=f.make(), {setAside}=(await screens.view()).screens
  const kept=await screens.save({name:'甲',rule:small})
  assert.deepEqual([kept.screens.items.length,kept.screens.setAside,(await screens.view()).screens.setAside],[1,setAside,setAside])
  assert.equal((await readdir(f.directory)).length,4)
  assert.equal((await f.make().view()).screens.setAside,undefined)
})

test('nothing is saved for a message that ended while its rule ran',async t=>{
  const f=await store(t,{results:[answer([A])]}), read=tools({screens:f.screens}), ask={name:'甲',scope:{},where:small.where}
  const check=()=>{throw Error('Conversation turn changed')}
  await assert.rejects(read.ta_screen_stocks({...ask,save:true},{check}),/turn changed/)
  assert.deepEqual((await f.screens.view()).screens.items,[])
  assert.equal((await read.ta_screen_stocks({...ask,save:true},{check(){}})).saved,true)
})

test('a plan and the daily switch stay with a rule through every change, and a rule from before them is as it was',async t=>{
  const f=await store(t,{results:[answer([A])]}), path=join(f.directory,'screens.json')
  const {saved:id}=await f.screens.save({name:'甲',rule:small,plan:{why:' 跌够了 ',exit:'涨 8%',buy:''}})
  const item=async()=>(await f.screens.view()).screens.items[0]
  assert.deepEqual([(await item()).plan,'auto' in await item()],[{why:'跌够了',exit:'涨 8%'},false])
  const {since,...auto}=(await f.screens.change({action:'screen_auto',id,auto:{time:'21:00',daily:true}})).screens.items[0].auto
  assert.deepEqual([auto,since],[{time:'21:00',daily:true},'2026-12-30T01:00:00.000Z'])
  await f.screens.change({action:'screen_rename',id,name:'乙'})
  await f.screens.change({action:'screen_rerun',id})
  await f.screens.change({action:'screen_save',id,rule:{scope:{},where:[{field:'total_mv',max:9}]},was:small})
  const later=await item()
  assert.deepEqual([later.name,later.plan,later.auto],['乙',{why:'跌够了',exit:'涨 8%'},{time:'21:00',daily:true,since}])
  // Only the parts that were said anew change, and an empty one is taken away.
  await f.screens.save({name:'乙',rule:later.rule,replace:true,plan:{why:'',buy:'每跌 2% 一格'}})
  assert.deepEqual((await item()).plan,{exit:'涨 8%',buy:'每跌 2% 一格'})
  assert.equal('plan' in (await f.screens.change({action:'screen_plan',id,plan:{}})).screens.items[0],false)
  // Told every day or not is no reason to begin anew; another time is.
  const slow=createScreens({directory:f.directory,clock:()=>Date.parse('2026-12-31T01:00:00Z'),watched:async()=>[],screen:async()=>screenResult(answer([A]))})
  assert.equal((await slow.change({action:'screen_auto',id,auto:{time:'21:00'}})).screens.items[0].auto.since,since)
  assert.notEqual((await slow.change({action:'screen_auto',id,auto:{time:'close'}})).screens.items[0].auto.since,since)
  assert.equal('auto' in (await slow.change({action:'screen_auto',id,auto:null})).screens.items[0],false)
  for(const bad of [{auto:{time:'14:30'}},{auto:{time:'09:16'}},{auto:{time:'05:59'}},{auto:{time:'24:00'}},{auto:{time:'close',daily:1}},{auto:{time:'close',more:1}},{auto:7},{},{auto:null,x:1}])
    assert.equal((await slow.change({action:'screen_auto',id,...bad})).code,'INVALID_INPUT',JSON.stringify(bad))
  for(const plan of [{why:7},{when:'x'},{why:'长'.repeat(301)},null])assert.equal((await slow.change({action:'screen_plan',id,plan})).code,'INVALID_INPUT')
  assert.equal((await slow.change({action:'screen_auto',id:'gone',auto:null})).code,'SCREEN_NOT_FOUND')
  // A switch written by hand to a time there is none for is off; the rule stays.
  const file=JSON.parse(await readFile(path,'utf8'))
  file.items[0].auto={time:'14:30',since}
  await writeFile(path,JSON.stringify(file))
  assert.deepEqual([(await item()).name,(await item()).auto],['乙',undefined])
})

test('the assistant keeps the user\'s own words with a rule, and has it run daily only after another message of theirs',async t=>{
  const f=await store(t,{results:[answer([A])]}), read=tools({screens:f.screens}).ta_screen_stocks
  const ask={name:'甲',scope:{},where:small.where,save:true}, item=async()=>(await f.screens.view()).screens.items[0]
  const first=await read({...ask,why:'跌够了',exit:'涨 8%',notify_at:'close'},{turn:'1'})
  assert.match(first.runsDaily,/Not on yet.*ask the user to confirm it: 收盘后，有新进的股票时通知/)
  assert.match(first.note,/nothing watches a price/)
  assert.deepEqual([(await item()).plan,(await item()).auto],[{why:'跌够了',exit:'涨 8%'},undefined])
  // Asked and answered in one message is no yes of the user's.
  assert.match((await read({...ask,notify_at:'close'},{turn:'1'})).runsDaily,/Not on yet/)
  // The user said yes, and to another time.
  assert.match((await read({...ask,notify_at:'21:00',notify_daily:true},{turn:'2'})).runsDaily,/^On: 21:00，每天都通知.*caught up with/)
  assert.deepEqual([(await item()).auto.time,(await item()).auto.daily,(await item()).plan],['21:00',true,{why:'跌够了',exit:'涨 8%'}])
  // One that is on may be moved or stopped at once.
  assert.match((await read({...ask,notify_at:'08:30'},{turn:'3'})).runsDaily,/^On: 次日 08:30/)
  assert.equal((await read({...ask,notify_at:'off'},{turn:'4'})).runsDaily,'Turned off.')
  assert.equal((await item()).auto,undefined)
  assert.match((await read({...ask,notify_at:'close'},{turn:'5'})).runsDaily,/Not on yet/)
  for(const [more,problem] of [[{notify_at:'14:30'},/no time while the market is open/],[{save:false,why:'x'},/go with save/],[{notify_daily:true},/goes with notify_at/],[{why:'长'.repeat(301)},/at most 300/]])
    assert.match((await read({...ask,...more},{turn:'6'})).problems.join(),problem)
  // Another rule under the name still takes the user's word to be written over.
  const other={...ask,where:[{field:'total_mv',max:9}],notify_at:'close'}
  assert.match((await read(other,{turn:'7'})).saving,/Ask whether to replace it/)
  const words=await cloudClient({url:'https://cloud.test',fetch:async()=>new Response(JSON.stringify({code:0,data:vocabulary}))}).screenFields()
  await read({...ask,notify_at:'close'},{turn:'8'})
  const [saved]=(await tools({screenFields:async()=>words,screens:f.screens}).ta_screen_fields({})).saved
  assert.deepEqual([saved.why,saved.exit,saved.runsDaily],['跌够了','涨 8%','收盘后'])
})
