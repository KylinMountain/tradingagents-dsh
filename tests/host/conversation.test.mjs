import assert from 'node:assert/strict'
import test from 'node:test'
import { mkdtemp, rm, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { setTimeout as wait } from 'node:timers/promises'
import { EventEmitter } from 'node:events'
import { conversationPath, mountConversationRoute } from '../../src/host/conversation.mjs'
import { createLicense, holdLicense } from '../../src/host/license.mjs'
import { conversationStore } from '../../src/host/conversation-store.mjs'
import { replyStreamPath } from '../../src/host/reply-stream.mjs'

const model=()=>({provider:'local-fixture',model:'fixture'})
const A='ta-'+'a'.repeat(32),B='ta-'+'b'.repeat(32),C='ta-'+'c'.repeat(32)
const old={symbol:'600519.SH',asOf:'2026-01-02'}
const target={symbol:'000858.SZ',asOf:'2026-01-02'}
const noReply='CONVERSATION_ENDED_NO_CONFIRMED_REPLY'
const follow={requestId:'followup-0001',text:'A 上一份为什么没有现金流？不要重跑。'}
const future={requestId:'research-0001',text:'按 2026-01-02 再研究五粮液'}
const nowPublished={kind:'published',text:'某项证据不足',limitations:['缺现金流'],evidenceIds:['e1']}
const done={status:'completed',report:{kind:'published',synthesis:nowPublished,risk:nowPublished}}
async function until(predicate) {
  for(let step=0;step<200;step++){
    if(await predicate())return
    await wait(5)
  }
  assert.fail('Expected a state change before the deadline')
}
async function fixture(t,extra={}) {
  const dir=await mkdtemp(join(tmpdir(),'ta-conversation-'))
  const prompts=[],starts=[],creates=[],events=[],tools=new Map()
  let modelNotice=false
  const rows=new Map([
    [A,{runId:A,...old,...done,requestId:'old-request-A',researchQuestion:'之前那份',rootSessionId:'secret-session',
      evidence:[{id:'e1',summary:'事实',path:'hidden-path'}],products:[nowPublished,{kind:'draft',text:'hidden-draft'}]}],
    [B,{runId:B,...old,status:'running',requestId:'old-request-B',researchQuestion:'这次继续'}],
  ])
  const service={
    historyForConversation:async()=>[...rows.values()],
    recover:async jobId=>[...rows.values()].find(r=>r.requestId===jobId),
    read:async id=>rows.get(id),
    resolve:async()=>[target],
    pin:async()=>({ok:true,evidenceVersion:'pinned-v1',pinnedEvidence:{items:['snapshot-only']}}),
    rootActive:async id=>!['completed','failed'].includes(rows.get(id)?.status),
    start:async(input,options)=>{
      starts.push({input,options})
      const receipt={...input,runId:C,status:'queued'}
      rows.set(C,receipt)
      return {ok:true,receipt}
    },
  }
  let currentAgent,dispose,turn=0,step=0,header,masked=false,running=false
  const inspections={state:0,history:0,projections:0}
  const listeners=new Map(),routes=new Map()
  function event(type,data,notify=true,metadata={}){
    const row={seq:events.length,type,data,...metadata}
    events.push(row)
    if(notify)listeners.get('session/event')?.(currentAgent.session,row)
  }
  function request(){
    event('step/start',{turn,step:++step})
    header=masked?{}:{tools:[{name:'ta_respond'}]}
    event('request/header',{header})
  }
  const ctx={
    webServer:{register(row){routes.set(row.path,row)}},
    tools:{register(tool){tools.set(tool.name,tool);return ()=>tools.delete(tool.name)}},
    on(name,cb){listeners.set(name,cb);return ()=>listeners.delete(name)},
    get(name){assert.equal(name,'agentPresets');return {presetForSession:session=>session.preset}},
    agentDefaultModel:{currentSelection:model},
    agents:{get:id=>currentAgent?.id===id?currentAgent:undefined},
    sessionController:{
      async create({sessionId:id,agentPreset}){
        creates.push(id)
        currentAgent={id,model:{current:model},session:{id,preset:agentPreset,get seq(){return events.length},
          snapshotEvents:()=>[...events],requestHeader:()=>header},
          ctx:{tools:{restrict(rule){assert.deepEqual(rule,{allow:[]});masked=true;return ()=>{masked=false}}}}}
        return {sessionId:id,agentPreset}
      },
      async resolveAgent(){throw Error('Must reuse the live native foreground')},
      async prompt(req){
        prompts.push(req)
        running=true
        event('turn/start',{turn:++turn})
        event('user/message',{source:{kind:'user',rpcId:req.requestId}})
        event('user/message',{source:{kind:'runtime-context'}})
        if(modelNotice)event('user/message',{source:{kind:'model-selection',form:'notice'}})
        request()
        return {accepted:true}
      },
      async state({sessionId}){
        inspections.state++
        assert.equal(sessionId,currentAgent.id)
        const active=!!ctx.agents.get(sessionId)
        return {cursor:events.length-1,active,running:active&&running,queue:active?[]:null,pendingInput:[]}
      },
      async events({address,throughSeq}){
        inspections.history++
        assert.deepEqual(address,{kind:'session',sessionId:currentAgent.id})
        return {cursor:throughSeq,records:events.slice(0,throughSeq+1).map(event=>({type:'event',event}))}
      },
      async projections({sessionId}){
        inspections.projections++
        assert.equal(sessionId,currentAgent.id)
        return {kind:'sequenced',asOfSeq:events.length-1,
          values:{agentPreset:currentAgent.session.preset,inbox:{'next-turn':[],'next-step':[]}}}
      },
    },
  }
  function mount(){
    dispose?.()
    const {market:_,desk:__,book:___,trades:____,license,...config}=extra
    const row={receiptDirectory:dir,...config}
    if(license)holdLicense(row,license)
    dispose=mountConversationRoute(ctx,row,service,{
      interval:8,authorizeModel:async()=>true,body:async req=>req.value,respond:(_,status,data)=>({status,...data}),market:extra.market,desk:extra.desk,book:extra.book,trades:extra.trades,
    })
    assert.equal(routes.get(conversationPath).auth,'required')
    assert.equal(routes.get(replyStreamPath).auth,'required')
  }
  mount()
  t.after(async()=>{dispose();await rm(dir,{recursive:true,force:true})})
  const cards=(id,kind='owner')=>routes.get(conversationPath).handler({method:'GET',url:conversationPath+'?cards='+id},{},{principal:{kind}})
  const send=(value,kind='owner')=>routes.get(conversationPath).handler({method:value?'POST':'GET',value},{},{principal:{kind}})
  const turns=async()=>(await send()).turns
  const exec=(name,args,override={})=>tools.get(name).execute(args,{agent:currentAgent,concludeTurn(){},...override})
  function committed(parts,extra={},notify=true) {
    event('assistant/message',{turn,step,message:{content:parts},...extra},notify)
  }
  function finish(reason='completed',parts=[],notify=true){
    if(parts.length)committed(parts,{},notify)
    event('turn/end',{turn,reason:{kind:reason}},notify)
    running=false
  }
  function ptc(source={kind:'ptc-mode'},metadata={surfaceOp:'append'}){
    event('user/message',{role:'user',id:'fixture-native-ptc-notice',source,
      content:[{type:'text',text:'PRIVATE_PTC_NOTICE'}]},true,metadata)
  }
  async function arm(prelude=[]){
    const call={type:'tool-call',name:'ta_respond',id:'public-reply',arguments:'{}'}
    committed([...prelude,call])
    await exec('ta_respond',{},{callId:call.id})
    assert.equal(masked,true)
    request()
  }
  function frame(value,agent=currentAgent){
    listeners.get('agent/assistant-stream')({agent,frame:value})
  }
  function subscribe(kind='owner',signal){
    const values=[],res=new EventEmitter()
    res.writeHead=(status,headers)=>{res.status=status;assert.match(headers['Content-Type'],/^text\/event-stream/)}
    res.write=raw=>{values.push(JSON.parse(raw.slice(6)));return true}
    res.end=()=>res.emit('close')
    const result=routes.get(replyStreamPath).handler({method:'GET'},res,{principal:{kind},signal})
    return {values,res,result}
  }
  return {dir,ctx,rows,starts,prompts,tools,creates,events,service,send,cards,turns,exec,finish,mount,ptc,inspections,
    arm,frame,subscribe,committed,event,request,
    set modelNotice(on){modelNotice=on},
    get agent(){return currentAgent},get position(){return {turn,step}},get masked(){return masked}}
}

test('owner stream: A remains readable during B; one new study waits, survives restart and is published once',async t=>{
  const f=await fixture(t)
  // Two studies of one stock on one day: A froze the session at 10:02, B rests on closes.
  const spot={at:'2026-01-02T10:02:59+08:00',price:11,pct:1.5}
  f.rows.set(A,{...f.rows.get(A),spot})
  assert.deepEqual((await f.turns()).map(row=>row.runId),[A,B])
  assert.deepEqual((await f.turns()).map(row=>row.spot),[spot,undefined])
  assert.equal((await f.send(follow)).turn.status,'thinking')
  await until(()=>f.prompts.length===1)
  const prompt=f.prompts[0]
  assert.equal(prompt.mode,'queue')
  assert.notEqual(prompt.requestId,follow.requestId)
  const input=JSON.parse(prompt.content[0].text.split('\n').at(-1))
  assert.equal(input.text,follow.text)
  assert.deepEqual(input.history.map(row=>row.runId),[A,B])
  // The agent can tell them apart, and is told that neither replaces the other.
  assert.deepEqual(input.history.map(row=>[row.asOf,row.spot]),[[old.asOf,spot],[old.asOf,undefined]])
  assert.match(prompt.content[0].text,/Studies of one stock on one day are separate and none replaces another/)
  const published=await f.exec('ta_read_research',{runId:A})
  assert.deepEqual(published.spot,spot)
  assert.equal(published.products.length,1)
  assert.deepEqual(published,JSON.parse(JSON.stringify(published)))
  assert.notEqual(published.report.synthesis.evidenceIds,published.products[0].evidenceIds)
  assert.equal(published.report.synthesis.text,nowPublished.text)
  assert.doesNotMatch(JSON.stringify(published),/hidden-|secret-session/)
  await f.arm()
  f.finish('completed',[{type:'text',text:'原有资料缺现金流'}])
  assert.equal((await f.turns()).at(-1).reply,'原有资料缺现金流')
  assert.equal(f.rows.get(B).status,'running')
  assert.equal(f.starts.length,0)
  await Promise.all([f.send(future),f.send(future)])
  await until(()=>f.prompts.length===2)
  assert.equal(f.prompts[1].sessionId,prompt.sessionId)
  const attempts=await Promise.allSettled([f.exec('ta_enqueue_research',target),f.exec('ta_enqueue_research',target)])
  assert.equal(attempts.filter(x=>x.status==='fulfilled').length,1)
  f.finish()
  f.mount()
  assert.equal((await f.send(future)).turn.status,'queued')
  assert.equal((await f.send({...future,text:'另一个请求'})).status,409)
  await wait(25)
  assert.equal((await f.turns()).at(-1).position,1)
  assert.doesNotMatch(JSON.stringify(await f.turns()),/snapshot-only|hidden-|secret-session/)
  assert.equal(f.starts.length,0)
  Object.assign(f.rows.get(B),done)
  await until(()=>f.starts.length===1)
  const start=f.starts[0]
  assert.equal(start.input.question,future.text)
  assert.notEqual(start.input.requestId,future.requestId)
  assert.deepEqual(start.options,{expectedEvidenceVersion:'pinned-v1',pinnedEvidence:{items:['snapshot-only']}})
  f.mount()
  Object.assign(f.rows.get(C),done)
  await until(async()=>(await f.turns()).at(-1).status==='completed')
  assert.deepEqual((await f.turns()).flatMap(row=>row.runId?[row.runId]:[]),[A,B,C])
  assert.equal(f.starts.length,1)
  assert.equal(f.creates.length,1)
  assert.equal(f.prompts.length,2)
  if(process.platform!=='win32')assert.equal((await stat(join(f.dir,'conversation.sqlite'))).mode&0o077,0)
})

test('the assistant gives no direction of its own unless the operator\'s config asks for a stance',async t=>{
  const plain=await fixture(t)
  await plain.send({requestId:'no-stance-turn-0001',text:'五粮液现在偏多还是偏空？'})
  await until(()=>plain.prompts.length===1)
  const text=plain.prompts[0].content[0].text
  assert.match(text,/\nGive no directional view of a stock and no forecast of its price, in any wording, even if asked/)
  assert.match(text,/name them 有利的论据 and 不利的论据和风险, never by field name/)
  assert.match(text,/Never give buy, sell or hold calls[^\n]*仅为研究参考，不构成投资建议。/)
  assert.doesNotMatch(text,/Describe any directional view/)
  const stated=await fixture(t,{stance:true})
  await stated.send({requestId:'stance-turn-000001',text:'五粮液现在偏多还是偏空？'})
  await until(()=>stated.prompts.length===1)
  assert.match(stated.prompts[0].content[0].text,/\nDescribe any directional view only as 偏多, 中性 or 偏空/)
  assert.doesNotMatch(stated.prompts[0].content[0].text,/Give no directional view/)
})

test('a granted licence lets the conversation describe a direction, and a refused one does not',async t=>{
  const secret='ta_lic_'+'a1B2'.repeat(10)
  for(const [answer,expected,refusedWording] of [[{granted:true},/\nDescribe any directional view only as 偏多, 中性 or 偏空/,/Give no directional view/],
    [{granted:false,code:'LICENSE_EXPIRED'},/\nGive no directional view of a stock/,/Describe any directional view/]]){
    const f=await fixture(t,{license:createLicense({cloud:{configured:()=>true,license:async()=>answer},secret})})
    await f.send({requestId:'license-turn-'+(answer.granted?'granted0':'refused0'),text:'五粮液现在偏多还是偏空？'})
    await until(()=>f.prompts.length===1)
    assert.match(f.prompts[0].content[0].text,expected)
    assert.doesNotMatch(f.prompts[0].content[0].text,refusedWording)
  }
})

test('the tools for the owner\'s own trades are there for everyone, and a trade said is kept only at a later message\'s same call',async t=>{
  const kept=[], weighed=[]
  const row=given=>({date:given.date,code:'300750.SZ',name:'宁德时代',side:given.side,price:given.price,shares:given.shares,source:'said'})
  const trades={view:async()=>({ok:true,trades:{rows:kept.map((r,i)=>({id:i+1,...r})),held:[],closed:[],figures:{rows:kept.length,held:0,cost:0,closed:0,gained:0,gain:0}}}),
    weigh:async given=>{weighed.push(given);return {ok:true,row:row(given)}},
    change:async(input,signal,source)=>{assert.ok(signal instanceof AbortSignal);kept.push({...row(input.trade),source});return {ok:true,added:kept.length}}}
  const f=await fixture(t,{trades})
  assert.ok(f.tools.has('ta_read_trades')&&f.tools.has('ta_add_trade'))
  const said={date:'20261203',stock:'宁德时代',side:'buy',price:380,shares:200}
  await f.send({requestId:'trade-turn-0001',text:'12月3日买入宁德时代200股，380元'})
  await until(()=>f.prompts.length===1)
  const text=f.prompts[0].content[0].text
  assert.match(text,/ta_read_trades and ta_add_trade: the trades the user really made/)
  assert.match(text,/Its first call keeps nothing/)
  const live=f.subscribe()
  const asked=await f.exec('ta_add_trade',said)
  assert.deepEqual(live.values.at(-1),{requestId:'trade-turn-0001',phase:'trades'})
  assert.deepEqual([asked.state,asked.understood],['asked','2026-12-03 买入 宁德时代（300750.SZ）200 股，每股 380 元，金额 76,000.00 元'])
  // Within the message that showed it, calling again keeps nothing.
  assert.equal((await f.exec('ta_add_trade',said)).state,'asked')
  assert.deepEqual(kept,[])
  await assert.rejects(f.exec('ta_add_trade',{...said,account:'x'}),/Invalid conversation arguments/)
  await assert.rejects(f.exec('ta_add_trade',{date:'20261203',stock:'宁德时代'}),/Invalid conversation arguments/)
  live.res.end()
  f.finish()
  // The owner's yes is a message of its own.
  await f.send({requestId:'trade-turn-0002',text:'对，记下吧'})
  await until(()=>f.prompts.length===2)
  assert.equal((await f.exec('ta_add_trade',said)).state,'saved')
  assert.deepEqual(kept.map(r=>[r.date,r.shares,r.source]),[['20261203',200,'said']])
  const read=await f.exec('ta_read_trades',{})
  assert.deepEqual([read.available,read.count,read.rows[0].date],[true,1,'2026-12-03'])
  await assert.rejects(f.exec('ta_read_trades',{all:true}),/Invalid conversation arguments/)
})

test('the book\'s tool is mounted and named only while the licence carries the book',async t=>{
  const secret='ta_lic_'+'a1B2'.repeat(10)
  const account={id:'book-1',strategy:'s1',name:'小市值',rule:{},settings:{capital:1_000_000,names:10,hold:20,leave:true,stop:0,trail:0},costs:{},opened:'2026-03-02T12:00:00.000Z',
    cash:500_000,value:510_000,equity:1_010_000,session:'2026-03-03',marks:[{session:'2026-03-02',equity:1_000_000,ewPct:1},{session:'2026-03-03',equity:1_010_000,ewPct:0.5}],
    holdings:[{code:'600001.SH',name:'甲',shares:49_200,cost:10.16,bought:'2026-03-03',held:1,high:10.2,last:10.2,traded:true}],orders:[]}
  const book={view:async()=>({ok:true,book:{accounts:[account]}}),
    read:async id=>id===account.id?{ok:true,account:{...account,trades:[{order:1,session:'2026-03-03',side:'buy',code:'600001.SH',name:'甲',price:10.15,shares:49_200,amount:499_380,commission:149.81,stamp:0,transfer:4.99,slippage:249.69,cash:500_215.51,reason:'list',decided:'2026-03-02'}],
      lists:[{session:'2026-03-02',recordedAt:'2026-03-02T12:00:00.000Z',late:false,stocks:[{code:'600001.SH',name:'甲',state:'done'},{code:'600002.SH',name:'乙',state:'cancelled',why:'limit'},{code:'600003.SH',name:'丙'}]}]}}:{ok:false,code:'BOOK_NOT_FOUND'}}
  const named=/ta_read_book/
  // Without a licence, with one for the stance alone, and with no book to read: the seven, and not a word of it.
  for(const [n,extra] of [{book},{book,license:createLicense({cloud:{configured:()=>true,license:async()=>({granted:true})},secret})},
    {license:createLicense({cloud:{configured:()=>true,license:async()=>({granted:true,book:true})},secret})}].entries()){
    const f=await fixture(t,extra)
    await f.send({requestId:'book-turn-without-'+n,text:'我的模拟持仓怎么样了？'})
    await until(()=>f.prompts.length===1)
    assert.doesNotMatch(f.prompts[0].content[0].text,/book|模拟持仓.*ta_|paper account/i)
    assert.match(f.prompts[0].content[0].text,/ta_screen_stocks, ta_read_trades, ta_add_trade, ta_respond and ta_enqueue_research/)
    assert.equal(f.tools.has('ta_read_book'),false)
  }
  let answer={granted:true,book:true}, now=Date.parse('2026-03-04T00:00:00Z')
  const f=await fixture(t,{book,license:createLicense({cloud:{configured:()=>true,license:async()=>answer},secret,clock:()=>now})})
  // Nothing is mounted before a message has found the licence to carry it.
  assert.equal(f.tools.has('ta_read_book'),false)
  const question={requestId:'book-turn-with-0001',text:'我的模拟持仓怎么样了？'}
  await f.send(question)
  await until(()=>f.prompts.length===1)
  const text=f.prompts[0].content[0].text
  assert.match(text,/ta_screen_stocks, ta_read_trades, ta_add_trade, ta_read_book, ta_respond and ta_enqueue_research/)
  assert.match(text,/ta_read_book: the owner's strategy books/)
  assert.match(text,/call them no result\. Draw no conclusion about the strategy or any stock from it, and forecast nothing/)
  const live=f.subscribe()
  const all=await f.exec('ta_read_book',{})
  assert.deepEqual(live.values.at(-1),{requestId:question.requestId,phase:'book'})
  assert.deepEqual([all.available,all.count,all.accounts[0].id,all.accounts[0].state,all.accounts[0].markedAt,all.accounts[0].equity],[true,1,'book-1','running','2026-03-03',1_010_000])
  assert.deepEqual(all.accounts[0].figures,{sessions:2,changePct:1,equalWeightPct:0.5,excessPoints:0.5,largestDrawdownPct:0,trades:1,closedTrades:0,tooFewToJudge:true})
  assert.equal(all.accounts[0].trades,undefined)
  assert.match(all.note,/nothing was bought or sold for real.*call them no result.*Recommend nothing, forecast nothing/)
  const one=await f.exec('ta_read_book',{account:'book-1'})
  assert.deepEqual(one.account.trades.map(t=>[t.session,t.side,t.name,t.reason,t.costs]),[['2026-03-03','buy','甲','on the list of the day it was decided',404.49]])
  assert.deepEqual(one.account.lists[0].stocks,['甲（600001.SH） bought','乙（600002.SH） not bought: opened at its price limit','丙（600003.SH） not ordered'])
  assert.equal((await f.exec('ta_read_book',{account:'nope'})).available,false)
  await assert.rejects(f.exec('ta_read_book',{account:7}),/Invalid conversation arguments/)
  await assert.rejects(f.exec('ta_read_book',{id:'book-1'}),/Invalid conversation arguments/)
  live.res.end()
  // The licence stops carrying it: the tool refuses at once, and the next message neither has it nor hears of it.
  answer={granted:true};now+=11*60_000
  f.finish()
  await f.send({requestId:'book-turn-after-0001',text:'我的模拟持仓怎么样了？'})
  await until(()=>f.prompts.length===2)
  assert.doesNotMatch(f.prompts[1].content[0].text,named)
  assert.equal(f.tools.has('ta_read_book'),false)
})

test('a new turn binds an explicit user date without relying on the model argument',async t=>{
  const f=await fixture(t)
  f.rows.delete(B)
  const pins=[]
  f.service.pin=async input=>{
    pins.push(input)
    return {ok:true,evidenceVersion:'historic-evidence',pinnedEvidence:{symbol:input.symbol,asOf:input.asOf}}
  }
  const text='截至 2026-01-05 研究五粮液，参考 2026-01-02 公告'
  await f.send({requestId:'explicit-date-0001',text})
  await until(()=>f.prompts.length===1)
  const prompt=JSON.parse(f.prompts[0].content[0].text.split('\n').at(-1))
  assert.equal(prompt.researchDate.selected,'2026-01-05')
  const queued=await f.exec('ta_enqueue_research',{symbol:target.symbol})
  assert.equal(queued.asOf,'2026-01-05')
  f.finish()
  await until(()=>f.starts.length===1)
  assert.equal(pins.length,1)
  assert.equal(pins[0].asOf,'2026-01-05')
  assert.equal(f.starts[0].input.asOf,'2026-01-05')
  assert.equal(f.starts[0].options.pinnedEvidence.asOf,'2026-01-05')
})

test('tool date drift and ambiguous, invalid or future cutoffs produce one durable reply and no research',async t=>{
  const f=await fixture(t)
  f.rows.delete(B)
  f.service.pin=async()=>assert.fail('Bookkeeping must not substitute a data date')
  const cases=[
    ['用 2026-01-05 的资料研究五粮液','today','DATE_CONFLICT',/指定.*2026-01-05.*没有开始研究/],
    ['按 2026-01-05 研究五粮液','2026-01-02','DATE_CONFLICT',/指定.*2026-01-05.*没有开始研究/],
    ['请比较 2026-01-05、2026-01-06 的资料研究五粮液',undefined,'DATE_NEEDS_CLARIFICATION',/截至哪一天/],
    ['研究截止到前一交易日',undefined,'DATE_NEEDS_CLARIFICATION',/截至哪一天/],
    ['截至 2026-02-29 研究五粮液',undefined,'INVALID_RESEARCH_DATE',/日期无效/],
    ['研究 2099-01-05 的五粮液',undefined,'DATE_IN_FUTURE',/还没到/],
    ['研究五粮液','2026-01-02','DATE_NOT_REQUESTED',/没有指定其他日期/],
  ]
  for(const [index,[text,asOf,code,reply]] of cases.entries()){
    const input={requestId:'date-refusal-'+index.toString().padStart(4,'0'),text}
    await f.send(input)
    await until(()=>f.prompts.length===index+1)
    const clock=JSON.parse(f.prompts[index].content[0].text.split('\n').at(-1)).researchDate.today
    const args={symbol:target.symbol,...(asOf&&{asOf:asOf==='today'?clock:asOf})}
    let concluded=0
    assert.deepEqual(await f.exec('ta_enqueue_research',args,{concludeTurn(){concluded++}}),{queued:false,code})
    assert.equal(concluded,1)
    await assert.rejects(f.exec('ta_enqueue_research',{symbol:target.symbol}))
    f.finish()
    const duplicate=await f.send(input)
    assert.equal(duplicate.turn.status,'answered')
    assert.match(duplicate.turn.reply,reply)
    const rows=(await f.turns()).filter(row=>row.requestId===input.requestId)
    assert.equal(rows.length,1)
    assert.equal(rows[0].runId,undefined)
    assert.equal(rows[0].asOf,undefined)
  }
  assert.equal(f.starts.length,0)
})

test('the default and an explicit today are not replaced by a local packet or a news date',async t=>{
  const f=await fixture(t)
  const pins=[]
  f.service.pin=async input=>{pins.push(input);return {ok:false,code:'EVIDENCE_UNAVAILABLE'}}
  const requests=['研究五粮液','看了 2026-01-05 发布的新闻，帮我按今天研究五粮液']
  for(const [index,text] of requests.entries()){
    const owner={requestId:'exact-date-gap-'+index,text}
    await f.send(owner)
    await until(()=>f.prompts.length===index+1)
    const date=JSON.parse(f.prompts[index].content[0].text.split('\n').at(-1)).researchDate.today
    assert.deepEqual(await f.exec('ta_enqueue_research',{symbol:target.symbol}),
      {queued:false,asOf:date,code:'EVIDENCE_UNAVAILABLE'})
    assert.equal(pins[index].asOf,date)
    f.finish()
    const result=(await f.send(owner)).turn
    assert.equal(result.status,'answered')
    assert.match(result.reply,/现有资料截至 2026-01-02，没有用它替代/)
  }
  assert.equal(f.starts.length,0)
})

test('when the cloud cannot supply a study, the host says why and how to go on',async t=>{
  const f=await fixture(t)
  const cases=[['CLOUD_QUOTA_EXHAUSTED',/额度用完了.*0 点恢复.*设置 → 数据服务.*套餐/],['CLOUD_AUTH_FAILED',/登录已失效.*设置 → 数据服务/],
    ['CLOUD_UNAVAILABLE',/暂时连不上.*请稍后再试/],['CLOUD_NOT_CONFIGURED',/还没开通/]]
  for(const [index,[code,reply]] of cases.entries()){
    f.service.pin=async()=>({ok:false,code})
    const owner={requestId:'cloud-refusal-'+index,text:'研究五粮液'}
    await f.send(owner)
    await until(()=>f.prompts.length===index+1)
    assert.equal((await f.exec('ta_enqueue_research',{symbol:target.symbol})).code,code)
    f.finish()
    const result=(await f.send(owner)).turn
    assert.equal(result.status,'answered')
    assert.match(result.reply,reply)
    assert.match(result.reply,/没有开始研究/)
  }
  assert.equal(f.starts.length,0)
})

test('a dated follow-up reads the existing report during another run without requesting new evidence',async t=>{
  const f=await fixture(t)
  f.service.pin=async()=>assert.fail('A dated follow-up must not reserve a study')
  await f.send({requestId:'dated-followup-001',text:'2026-01-02 那份茅台报告为什么没分析现金流？'})
  await until(()=>f.prompts.length===1)
  const published=await f.exec('ta_read_research',{runId:A})
  assert.equal(published.asOf,'2026-01-02')
  await f.arm()
  f.finish('completed',[{type:'text',text:'这份报告的已授权资料缺现金流。'}])
  assert.equal((await f.turns()).at(-1).reply,'这份报告的已授权资料缺现金流。')
  assert.equal(f.rows.get(B).status,'running')
  assert.equal(f.starts.length,0)
})

test('reject untrusted owner, foreign and stale calls; only direct native public text is projected',async t=>{
  const f=await fixture(t)
  assert.equal((await f.send(future,'guest')).status,403)
  assert.equal((await f.send({...future,sessionId:'forged'})).status,422)
  assert.equal((await f.send({...future,text:' '.repeat(30)})).status,422)
  assert.equal((await f.send({...future,text:'x'.repeat(1001)})).status,422)
  await f.send(follow)
  await until(()=>f.prompts.length===1)
  await assert.rejects(f.exec('ta_enqueue_research',target,{agent:{...f.agent}}))
  await assert.rejects(f.exec('ta_enqueue_research',target,{parent:{}}))
  await assert.rejects(f.exec('ta_enqueue_research',{...target,sessionId:'arbitrary'}))
  await assert.rejects(f.exec('ta_read_research',{runId:C}))
  assert.equal((await f.exec('ta_enqueue_research',old)).queued,false)
  await f.arm([{type:'text',text:'do not publish private draft'}])
  await assert.rejects(f.exec('ta_enqueue_research',target))
  f.finish('completed',[{type:'thinking',text:'private'},{type:'text',text:'无需重跑。'}])
  await assert.rejects(f.exec('ta_enqueue_research',target))
  assert.equal((await f.turns()).at(-1).reply,'无需重跑。')
  await f.send(future)
  await until(()=>f.prompts.length===2)
  f.events.push({type:'user/message',data:{source:{kind:'user',rpcId:'another-owner'}}})
  await assert.rejects(f.exec('ta_enqueue_research',target))
  assert.equal(f.starts.length,0)
})

test('after lost start acknowledgement do not replay; reconcile only from confirmed matching receipt',async t=>{
  const f=await fixture(t)
  f.rows.delete(B)
  // Research reserves the receipt before any native work, so a lost
  // acknowledgement still leaves one to reconcile from.
  f.service.start=async input=>{f.starts.push(input);f.rows.set(C,{...input,runId:C,status:'starting'});throw Error('lost receipt')}
  await f.send(future)
  await until(()=>f.prompts.length===1)
  await f.exec('ta_enqueue_research',target)
  f.finish()
  await until(async()=>(await f.turns()).at(-1).status==='reconciliation_needed')
  f.mount()
  await wait(30)
  assert.equal(f.starts.length,1)
  const [input]=f.starts
  f.rows.set(C,{...input,runId:C,status:'completed',report:null})
  await wait(30)
  assert.equal((await f.turns()).at(-1).status,'reconciliation_needed')
  Object.assign(f.rows.get(C),done)
  await until(async()=>(await f.turns()).at(-1).status==='completed')
  assert.equal(f.starts.length,1)
})

test('two SQLite writers cannot claim the same or different jobs while one is active',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'ta-conversation-'))
  const a=conversationStore(dir),b=conversationStore(dir)
  t.after(async()=>{a.close();b.close();await rm(dir,{recursive:true,force:true})})
  for(const input of [follow,future]){
    const {rpcId}=a.submit(input)
    assert.equal(b.submit(input),undefined)
    assert.equal(a.enqueue(rpcId,target,{evidenceVersion:'v1',pinnedEvidence:{}}),true)
    assert.equal(b.enqueue(rpcId,target,{evidenceVersion:'v1',pinnedEvidence:{}}),false)
  }
  const first=a.claim()
  assert.equal(first.requestId,follow.requestId)
  assert.equal(b.claim(),undefined)
  assert.equal(b.move(first,'running',{runId:B}),true)
  assert.equal(a.move(first,'completed',{runId:B}),false)
  assert.equal(a.claim(),undefined)
  assert.equal(b.move(b.active(),'completed',{runId:B}),true)
  assert.equal(a.claim().requestId,future.requestId)
})

test('a lost foreground turn/end is reconciled from passive history; missing history is never re-prompted',async t=>{
  const f=await fixture(t)
  await f.send(follow)
  await until(()=>f.prompts.length===1)
  await f.arm()
  const original=f.ctx.agents.get
  f.ctx.agents.get=()=>undefined
  f.mount()
  await until(()=>f.inspections.history===1&&f.inspections.state===2)
  assert.equal((await f.send(follow)).turn.status,'thinking')
  f.finish('completed',[{type:'text',text:'已恢复的回复'}],false)
  f.mount()
  await until(async()=>(await f.turns()).at(-1).status==='answered')
  assert.equal((await f.turns()).at(-1).reply,'已恢复的回复')
  assert.equal(f.inspections.projections,4)
  assert.equal(f.prompts.length,1)
  assert.equal(f.starts.length,0)
  f.ctx.agents.get=original
})

test('a completed owner turn with an exact native PTC notice but no grant resolves without revealing its draft',async t=>{
  const f=await fixture(t)
  await f.send(follow)
  await until(()=>f.prompts.length===1)
  f.ptc()
  f.finish('completed',[{type:'text',text:'PRIVATE_PTC_DRAFT'}],false)
  f.mount()
  await until(async()=>(await f.turns()).at(-1).status==='failed')
  const row=(await f.turns()).at(-1)
  assert.deepEqual([row.text,row.code,row.reply,row.runId],[follow.text,noReply,undefined,undefined])
  assert.doesNotMatch(JSON.stringify(row),/PRIVATE_PTC/)
  assert.equal(f.inspections.state,2)
  assert.equal(f.inspections.history,1)
  assert.equal(f.prompts.length,1)
  assert.equal(f.starts.length,0)
})

test('an exact host PTC notice does not refuse a live owner tool, but a mixed public step stays private',async t=>{
  const f=await fixture(t)
  const sub=f.subscribe()
  await f.send(follow)
  await until(()=>f.prompts.length===1)
  f.ptc()
  assert.equal((await f.exec('ta_read_research',{runId:A})).report.kind,'published')
  await f.arm()
  f.finish('completed',[{type:'text',text:'照常发出经授权的答复'}])
  assert.equal((await f.turns()).at(-1).reply,'照常发出经授权的答复')
  await f.send({...follow,requestId:'followup-mixed-002'})
  await until(()=>f.prompts.length===2)
  await f.arm()
  f.frame({type:'start',...f.position,attemptId:'mixed-step',revision:1})
  f.ptc()
  f.frame({type:'chunk',attemptId:'mixed-step',revision:2,index:0,chunk:{type:'text-delta',text:'PRIVATE_MIXED'}})
  f.finish('completed',[{type:'text',text:'PRIVATE_MIXED'}])
  assert.deepEqual([(await f.turns()).at(-1).code,(await f.turns()).at(-1).reply],[noReply,undefined])
  assert.doesNotMatch(JSON.stringify(sub.values),/PRIVATE_/)

  await f.send(future)
  await until(()=>f.prompts.length===3)
  f.ptc()
  assert.equal((await f.exec('ta_enqueue_research',target)).queued,true)
  f.finish()
  assert.equal((await f.turns()).at(-1).status,'queued')
  assert.equal(f.starts.length,0)
})

test('a genuine second owner input or a forged PTC marker does not acquire or settle the original RPC',async t=>{
  const f=await fixture(t)
  const extra=[
    ()=>f.event('user/message',{role:'user',source:{kind:'user',rpcId:'second-native-owner'}}),
    ()=>f.ptc({kind:'ptc-mode',rpcId:'pretended-rpc'}),
    ()=>f.ptc({kind:'ptc-mode',principal:{kind:'owner'}}),
    ()=>f.ptc({kind:'ptc-mode'},{surfaceOp:'replace'}),
  ]
  for(let n=0;n<extra.length;n++){
    const post={...follow,requestId:'foreign-second-'+n}
    await f.send(post)
    await until(()=>f.prompts.length===n+1)
    extra[n]()
    await assert.rejects(f.exec('ta_read_research',{runId:A}),/No open owner message/)
    f.finish('completed',[{type:'text',text:'PRIVATE_DRAFT'}],false)
    const before=f.inspections.state
    f.mount()
    await until(()=>f.inspections.state===before+2)
    // The turn ended with no reply attributable to this RPC: the row ends
    // instead of waiting forever, and the private draft is never published.
    await until(async()=>(await f.send(post)).turn.status==='failed')
    const row=(await f.send(post)).turn
    assert.equal(row.code,'CONVERSATION_ENDED_NO_CONFIRMED_REPLY')
    assert.equal(row.reply,undefined)
  }
  assert.equal(f.prompts.length,4)
  assert.equal(f.starts.length,0)
})

test('unconfirmed, pending and changing native states leave original rows untouched; unbound rows end',async t=>{
  const f=await fixture(t)
  await f.send(follow)
  await until(()=>f.prompts.length===1)
  f.ptc()
  f.finish('completed',[{type:'text',text:'PRIVATE_DRAFT'}],false)
  const realState=f.ctx.sessionController.state
  const realProjections=f.ctx.sessionController.projections
  for(const alter of [
    state=>({...state,running:true}),
    state=>({...state,queue:[{rpcId:'pending-owner'}]}),
    state=>({...state,pendingInput:['approval']}),
    (state,index)=>({...state,cursor:state.cursor+index}),
  ]){
    let samples=0
    f.ctx.sessionController.state=async req=>alter(await realState(req),samples++)
    f.mount()
    await until(()=>samples>0)
    await wait(12)
    assert.equal((await f.send(follow)).turn.status,'thinking')
  }
  f.ctx.sessionController.state=realState
  f.ctx.agents.get=()=>undefined
  for(const alter of [
    projection=>({...projection,asOfSeq:projection.asOfSeq-1}),
    projection=>({...projection,values:{...projection.values,inbox:{'next-turn':[{id:'parked'}],'next-step':[]}}}),
  ]){
    const before=f.inspections.projections
    f.ctx.sessionController.projections=async req=>alter(await realProjections(req))
    f.mount()
    await until(()=>f.inspections.projections>before)
    assert.equal((await f.send(follow)).turn.status,'thinking')
  }
  assert.equal(f.prompts.length,1)
  assert.equal(f.starts.length,0)
  const unbound=await fixture(t)
  const store=conversationStore(unbound.dir)
  store.reserveSession()
  store.submit(follow)
  store.close()
  unbound.mount()
  await wait(15)
  assert.equal(unbound.inspections.state,0)
  // A session is bound before any prompt is sent, so an unbound row never
  // reached the model and ends without being prompted.
  const ended=(await unbound.send(follow)).turn
  assert.equal(ended.status,'failed')
  assert.equal(ended.code,'CONVERSATION_UNAVAILABLE')
  assert.equal(unbound.prompts.length,0)
})

test('recover an unbound native id after an early create error, but never replace a bound session',async t=>{
  const f=await fixture(t)
  const original=f.ctx.sessionController.create
  let firstId
  f.ctx.sessionController.create=async({sessionId})=>{firstId=sessionId;throw Error('not created')}
  f.ctx.sessionController.resolveAgent=async()=>({error:{code:'session/not-found'}})
  await f.send(follow)
  await until(async()=>(await f.turns()).at(-1).status==='failed')
  f.ctx.sessionController.create=original
  await f.send(future)
  await until(()=>f.prompts.length===1)
  assert.equal(f.prompts[0].sessionId,firstId)
  f.finish('completed',[{type:'text',text:'可以。'}])
  f.ctx.agents.get=()=>undefined
  await f.send({...follow,requestId:'third-entry-00001'})
  await until(async()=>(await f.turns()).at(-1).status==='failed')
  assert.equal(f.creates.length,1)
  assert.equal(f.prompts.length,1)
})

test('only public text streams as the reply, and what comes before it only as thinking; reconnect, replacement, and durable takeover keep one reply',async t=>{
  const f=await fixture(t)
  const first=f.subscribe()
  assert.equal(first.res.status,200)
  assert.deepEqual(first.values,[{}])
  assert.equal(f.subscribe('guest').result.status,403)
  await f.send(follow)
  await until(()=>f.prompts.length===1)
  const chunk=(attemptId,revision,index,kind,text,agent)=>f.frame({type:'chunk',attemptId,revision,index,
    chunk:{type:kind,text,argumentsDelta:text}},agent)
  f.frame({type:'start',...f.position,attemptId:'private',revision:1})
  chunk('private',2,0,'text-delta','PRE_PUBLIC_SENTINEL')
  chunk('private',3,1,'tool-call-delta','TOOL_ARGUMENT_SENTINEL')
  // A draft before the public step is shown as thinking and never as the reply; a tool's arguments are not shown at all.
  assert.deepEqual(first.values,[{},{requestId:follow.requestId,thinking:'PRE_PUBLIC_SENTINEL'}])
  await assert.rejects(f.exec('ta_respond',{text:'not allowed'}))
  await f.arm([{type:'text',text:'PRE_PUBLIC_SENTINEL'}])
  f.frame({type:'start',...f.position,attemptId:'approved',revision:4})
  chunk('approved',5,0,'reasoning-delta','REASONING_SENTINEL')
  assert.deepEqual(first.values.at(-1),{requestId:follow.requestId,thinking:'REASONING_SENTINEL'})
  chunk('approved',6,1,'text-delta','第一段')
  assert.deepEqual(first.values.at(-1),{requestId:follow.requestId,text:'第一段'})
  chunk('approved',7,2,'text-delta','和第二段')
  assert.equal((await f.turns()).at(-1).status,'thinking')
  assert.equal((await f.turns()).at(-1).reply,undefined)
  const second=f.subscribe()
  assert.deepEqual(second.values,[{requestId:follow.requestId,text:'第一段和第二段'}])
  await until(()=>first.values.at(-1).text==='第一段和第二段')
  // A private/session-forged frame and duplicate revision cannot modify the preview.
  chunk('approved',8,3,'text-delta','FOREIGN_SENTINEL',{...f.agent})
  chunk('approved',7,3,'text-delta','STALE_SENTINEL')
  f.frame({type:'end',attemptId:'approved',revision:8,index:3,outcome:{kind:'committed',eventType:'assistant/attempt'}})
  assert.deepEqual(first.values.at(-1),{})
  f.frame({type:'start',...f.position,attemptId:'replacement',revision:9})
  f.frame({type:'start',...f.position,attemptId:'approved',revision:4})
  chunk('replacement',10,0,'text-delta','替换')
  assert.deepEqual(first.values.at(-1),{requestId:follow.requestId,text:'替换'})
  first.res.emit('close')
  chunk('replacement',11,1,'text-delta','正文')
  f.committed([{type:'reasoning',text:'FINAL_REASONING_SENTINEL'},{type:'text',text:'替换正文'}])
  f.frame({type:'end',attemptId:'replacement',revision:12,index:2,outcome:{kind:'committed',eventType:'assistant/message'}})
  f.finish()
  assert.equal(f.masked,false)
  assert.deepEqual(second.values.at(-1),{requestId:follow.requestId,settled:true})
  assert.deepEqual(first.values.at(-1),{requestId:follow.requestId,text:'替换'})
  const seen=[...first.values,...second.values]
  assert.doesNotMatch(JSON.stringify(seen.map(value=>value.text)),/SENTINEL/)
  assert.doesNotMatch(JSON.stringify(seen),/TOOL_ARGUMENT|FINAL_REASONING|FOREIGN|STALE|replacement|approved|private/)
  const replies=(await f.turns()).filter(row=>row.requestId===follow.requestId)
  assert.equal(replies.length,1)
  assert.equal(replies[0].reply,'替换正文')
  assert.deepEqual(f.subscribe().values,[{}])
})

test('missing public permit, mixed tools, or interrupted public attempt never become durable replies',async t=>{
  const f=await fixture(t)
  const sub=f.subscribe()
  await f.send(follow)
  await until(()=>f.prompts.length===1)
  f.finish('completed',[{type:'text',text:'UNAPPROVED_SENTINEL'}])
  const one=(await f.turns()).at(-1)
  assert.equal(one.status,'failed')
  assert.equal(one.reply,undefined)
  for(const [part,ending] of [['tool-call','completed'],['text','aborted']]){
    await f.send({...follow,requestId:'extra-case-'+part})
    await until(()=>f.prompts.length===(part==='tool-call'?2:3))
    await f.arm()
    f.frame({type:'start',...f.position,attemptId:'attempt',revision:1})
    f.frame({type:'chunk',attemptId:'attempt',revision:2,index:0,chunk:{type:'text-delta',text:'在生成的正文'}})
    assert.equal(sub.values.at(-1).text,'在生成的正文')
    if(part==='tool-call')f.frame({type:'chunk',attemptId:'attempt',revision:3,index:1,
      chunk:{type:'tool-call-delta',argumentsDelta:'TOOL_ARGUMENT_SENTINEL'}})
    f.finish(ending,[{type:part,text:'UNFINISHED_SENTINEL'}])
    assert.deepEqual(sub.values.at(-1),{})
    assert.equal(f.masked,false)
    assert.equal((await f.turns()).at(-1).reply,undefined)
  }
  assert.doesNotMatch(JSON.stringify(sub.values),/SENTINEL/)
})

test('a start that ended without any receipt ends the study instead of blocking the queue',async t=>{
  const f=await fixture(t)
  f.rows.delete(B)
  f.service.start=async input=>{f.starts.push(input);throw Error('rejected before reservation')}
  await f.send(future)
  await until(()=>f.prompts.length===1)
  await f.exec('ta_enqueue_research',target)
  f.finish()
  await until(async()=>(await f.turns()).at(-1).status==='failed')
  assert.equal((await f.turns()).at(-1).code,'START_NOT_ADMITTED')
  await wait(30)
  assert.equal(f.starts.length,1)
})

test('the owner can abandon a study that needs reconciliation; nothing is relaunched',async t=>{
  const f=await fixture(t)
  f.rows.delete(B)
  f.service.start=async input=>{f.starts.push(input);f.rows.set(C,{...input,runId:C,status:'starting'});throw Error('lost receipt')}
  await f.send(future)
  await until(()=>f.prompts.length===1)
  await f.exec('ta_enqueue_research',target)
  f.finish()
  await until(async()=>(await f.turns()).at(-1).status==='reconciliation_needed')
  const study=(await f.turns()).at(-1)
  assert.equal((await f.send({action:'abandon',requestId:'missing-request-0001'})).status,409)
  assert.equal((await f.send({action:'abandon',requestId:study.requestId},'peer')).status>=400,true)
  const result=await f.send({action:'abandon',requestId:study.requestId})
  assert.equal(result.turn.status,'failed')
  assert.equal(result.turn.code,'ABANDONED_BY_OWNER')
  assert.equal((await f.send({action:'abandon',requestId:study.requestId})).status,409)
  await wait(30)
  assert.equal(f.starts.length,1)
  // The study's own record was never closed; the assistant is told that it is over, and why.
  f.rows.get(C).status='reconciliation_needed'
  await f.send({requestId:'ask-to-go-on-01',text:'继续研究'})
  await until(()=>f.prompts.length===2)
  const {status,abandoned,canContinue}=await f.exec('ta_read_research',{runId:C})
  assert.deepEqual({status,abandoned,canContinue},{status:'failed',abandoned:true,canContinue:false})
  assert.equal('abandoned' in await f.exec('ta_read_research',{runId:A}),false)
  assert.match(f.prompts[1].content[0].text,/with abandoned true that the user gave it up/)
  f.finish()
})

test('an older run whose coordinator is not loaded here does not hold up a new study',async t=>{
  const f=await fixture(t)
  f.service.rootActive=async()=>false
  await f.send(future)
  await until(()=>f.prompts.length===1)
  await f.exec('ta_enqueue_research',target)
  f.finish()
  await until(()=>f.starts.length===1)
  assert.equal(f.rows.get(B).status,'running')
})

test('after the owner switches DSH to another authorized model, the conversation follows it',async t=>{
  const f=await fixture(t)
  const selects=[]
  const create=f.ctx.sessionController.create
  f.ctx.sessionController.create=async p=>{
    const result=await create(p)
    let current={provider:'old-route',model:'old-model'}
    f.agent.model={current:()=>current,select(next){selects.push(next);current=next}}
    return result
  }
  assert.equal((await f.send(follow)).turn.status,'thinking')
  await until(()=>f.prompts.length===1)
  assert.deepEqual(selects,[{provider:'local-fixture',model:'fixture'}])
})

test("DSH's model-change notice inside a turn does not hide the owner's message from the tools",async t=>{
  const f=await fixture(t)
  f.modelNotice=true
  assert.equal((await f.send(follow)).turn.status,'thinking')
  await until(()=>f.prompts.length===1)
  const published=await f.exec('ta_read_research',{runId:A})
  assert.equal(published.products.length,1)
})

test('desktop CUA advertisement streams the public text, and a tool action withdraws it',async t=>{
  for(const kind of ['text','reasoned','thought','call','extra','mixed']){
    const f=await fixture(t)
    const sub=f.subscribe()
    await f.send(follow)
    await until(()=>f.prompts.length===1)
    await f.arm()
    const header=f.agent.session.requestHeader()
    header.tools=[{name:'cua_run_code'}]
    if(kind==='extra')header.tools.push({name:'other'})
    f.event('developer/message',{...f.position,message:{source:{kind:'tool-registry'}}})
    f.frame({type:'start',...f.position,attemptId:'desktop',revision:1})
    f.frame({type:'chunk',attemptId:'desktop',revision:2,index:0,chunk:{type:'text-delta',text:'已读'}})
    // Any other tool beside it means the step is not the public one.
    assert.deepEqual(sub.values.at(-1),{requestId:follow.requestId,...(kind==='extra'?{phase:'writing'}:{text:'已读'})})
    if(kind==='call'){
      f.event('tool/call',{...f.position,name:'cua_run_code'})
      assert.deepEqual(sub.values.at(-1),{})
    }
    f.finish('completed',[...(['reasoned','thought'].includes(kind)?[{type:'reasoning',text:'先想一想'}]:[]),
      ...(kind==='thought'?[]:[{type:'text',text:'已读报告'}]),...(kind==='mixed'?[{type:'tool-call'}]:[])])
    // What the model thought before it answered neither costs the answer nor shows in it.
    assert.equal((await f.turns()).at(-1).reply,['text','reasoned'].includes(kind)?'已读报告':undefined)
  }
})

test('resume belongs to the owner and atomically claims the failed study without a new prompt',async t=>{
  const f=await fixture(t)
  f.rows.delete(B)
  await f.send(future)
  await until(()=>f.prompts.length===1)
  await f.exec('ta_enqueue_research',target)
  f.finish()
  await until(()=>f.rows.has(C))
  const run=f.rows.get(C)
  Object.assign(run,{status:'failed',code:'NATIVE_RESEARCH_ENDED_WITHOUT_REPORT',resumeVersion:32})
  await until(async()=>(await f.turns()).at(-1).resumeVersion===32)
  // The assistant is told whether the study can be gone on with, so that it never points to a button that is not there.
  await f.send({requestId:'ask-to-go-on-01',text:'继续研究'})
  await until(()=>f.prompts.length===2)
  assert.match(f.prompts[1].content[0].text,/With canContinue false there is no such button/)
  assert.equal((await f.exec('ta_read_research',{runId:C})).canContinue,true)
  run.resumeVersion=undefined
  assert.equal((await f.exec('ta_read_research',{runId:C})).canContinue,false)
  assert.equal('canContinue' in await f.exec('ta_read_research',{runId:A}),false)
  run.resumeVersion=32
  f.finish()
  const study=async()=>(await f.turns()).find(row=>row.requestId===future.requestId)
  let claims=0
  f.service.resume=async(id,job,version,claim)=>{
    if(id!==C||job!==run.requestId||version!==32||!claim())return false
    claims++
    Object.assign(run,{status:'running',code:undefined,resumeVersion:undefined})
    return true
  }
  const action={action:'resume',requestId:future.requestId,version:32}
  assert.equal((await f.send(action,'guest')).code,'OWNER_REQUIRED')
  assert.equal((await f.send({...action,version:31})).code,'NOT_RESUMABLE')
  const results=await Promise.all([f.send(action),f.send(action)])
  assert.equal(results.filter(r=>r.ok).length,1)
  assert.equal(claims,1)
  assert.equal((await study()).status,'running')
  Object.assign(run,done)
  await until(async()=>(await study()).status==='completed')
  assert.equal(f.prompts.length,2)
  assert.equal(f.starts.length,1)
})

test('an everyday word that is also a padded stock name does not block the stock meant; one named outright does',async t=>{
  const f=await fixture(t)
  f.rows.delete(B)
  const word={symbol:'000061.SZ',name:'农 产 品'}
  f.service.resolve=async()=>[word]
  await f.send({requestId:'everyday-word-0001',text:'再研究一下它，重点看农产品价格的影响'})
  await until(()=>f.prompts.length===1)
  assert.deepEqual(await f.exec('ta_enqueue_research',{symbol:target.symbol}),{queued:false,code:'UNRESOLVED_SECURITY'})
  f.service.resolve=async()=>[{...word,loose:true}]
  assert.equal((await f.exec('ta_enqueue_research',{symbol:target.symbol})).queued,true)
  f.finish()
  await until(()=>f.starts.length===1)
  assert.equal(f.starts[0].input.symbol,target.symbol)
})

test('what was thought before a study is asked for stays while its evidence is gathered, however briefly it was thought',async t=>{
  const f=await fixture(t),sub=f.subscribe()
  await f.send({requestId:'thinking-study-0001',text:'分析一下贵州茅台'})
  await until(()=>f.prompts.length===1)
  // All at once, and the tool is called before the interval between two frames is over.
  f.frame({type:'start',...f.position,attemptId:'own',revision:1})
  for(const [index,text] of ['用户要','研究','贵州茅台。'].entries())
    f.frame({type:'chunk',attemptId:'own',revision:index+2,index,chunk:{type:'reasoning-delta',text}})
  await f.exec('ta_enqueue_research',{symbol:target.symbol})
  assert.deepEqual(sub.values.filter(value=>value.phase),[{requestId:'thinking-study-0001',phase:'gathering',thinking:'用户要研究贵州茅台。'}])
  sub.res.end()
})

test('a message says what is being done until its first words: reading a study, then writing',async t=>{
  const f=await fixture(t),sub=f.subscribe()
  await f.send(follow)
  await until(()=>f.prompts.length===1)
  await assert.rejects(f.exec('ta_read_research',{runId:'ta-'+'9'.repeat(32)}))
  assert.deepEqual(sub.values,[{}])
  await f.exec('ta_read_research',{runId:A})
  assert.deepEqual(sub.values.at(-1),{requestId:follow.requestId,phase:'reading'})
  await f.arm()
  f.frame({type:'start',...f.position,attemptId:'first',revision:1})
  assert.deepEqual(sub.values.at(-1),{requestId:follow.requestId,phase:'writing'})
  f.frame({type:'chunk',attemptId:'first',revision:2,index:0,chunk:{type:'text-delta',text:'第一句'}})
  assert.deepEqual(sub.values.at(-1),{requestId:follow.requestId,text:'第一句'})
})

test('a question about the whole market is answered from the day\'s figures, read without a study',async t=>{
  let view={date:'2026-01-02',source:'TradingAgents-AShare Cloud',facts:['上涨 62.10%，涨跌中位数 +0.41%','收盘涨停 58 只、跌停 3 只'],
    indices:'指数（2026-01-02）：上证指数收 3533.79 点，当日 +0.83%。'}
  const asked=[]
  const f=await fixture(t,{market:async signal=>{asked.push(signal instanceof AbortSignal);if(view==='down')throw Error('down');return view}})
  const question={requestId:'market-question-0001',text:'今天大盘怎么样，情绪如何？'}
  assert.equal((await f.send(question)).turn.status,'thinking')
  await until(()=>f.prompts.length===1)
  const text=f.prompts[0].content[0].text
  assert.match(text,/Your only available tools are ta_read_research, ta_read_market, ta_read_boards, ta_read_news, ta_read_intraday, ta_read_stock, ta_read_watchlist, ta_screen_fields, ta_screen_stocks, ta_read_trades, ta_add_trade, ta_respond and ta_enqueue_research/)
  assert.match(text,/call ta_read_market, with the tools below when the question reaches further, then ta_respond\(\{\}\) in its own tool step/)
  assert.match(text,/forecast nothing: no view of where the market goes next/)
  // The owner is told what is being read while there is nothing to show yet.
  const live=f.subscribe()
  const got=await f.exec('ta_read_market',{})
  assert.deepEqual(got,{available:true,session:'2026-01-02',source:'TradingAgents-AShare Cloud',market:view.facts,indices:view.indices,
    note:'Closed sessions only: these are the figures of 2026-01-02, not of a session still under way.'})
  assert.deepEqual(asked,[true])
  assert.deepEqual(live.values.at(-1),{requestId:question.requestId,phase:'market'})
  // With the market's state: its rule, and the word that it says nothing of what comes next. What followed it, only when handed over, and as history.
  const bare=view
  view={...bare,state:'市场状态（2026-01-02 收盘）：上升，已持续 2 个交易日（自 2025-12-31）。'}
  const stated=await f.exec('ta_read_market',{})
  assert.equal(stated.state,view.state)
  assert.match(stated.note,/give the rule and its figures with the name, and say nothing of what the market does next/)
  assert.equal('stateHistory' in stated||/stateHistory/.test(stated.note),false)
  view={...view,stateHistory:['历史上处于「上升」的 62 段、612 天里……']}
  const told=await f.exec('ta_read_market',{})
  assert.deepEqual(told.stateHistory,view.stateHistory)
  assert.match(told.note,/only as history and with its sample .*never as what will happen or how likely it is/)
  view=bare
  assert.equal(f.starts.length,0)
  // It takes no arguments, and names no stock.
  await assert.rejects(f.exec('ta_read_market',{symbol:'600519.SH'}),/Invalid conversation arguments/)
  // Nothing to read, or a service that fails, is said and not made up for.
  for(const state of [null,'down',{date:'2026-01-02',facts:[]}]){
    view=state
    const none=await f.exec('ta_read_market',{})
    assert.equal(none.available,false)
    assert.match(none.note,/do not answer about the market from memory/)
  }
  live.res.end()
})

test('what was read for an answer is kept with it for the page to draw, and stays after the answer',async t=>{
  const view={date:'2026-01-02',source:'TradingAgents-AShare Cloud',facts:['上涨 62.10%，涨跌中位数 +0.41%'],indices:'指数（2026-01-02）：上证指数收 3533.79 点，当日 +0.83%。'}
  const boards={date:'2026-01-02',sessions:20,kind:'concept',boards:[{name:'白酒',count:20,medianPct:1,median5:2,median20:3}]}
  const f=await fixture(t,{market:async()=>view,desk:{boards:async()=>boards}})
  const question={requestId:'market-question-0009',text:'今天大盘怎么样，哪些概念强？'}
  await f.send(question)
  await until(()=>f.prompts.length===1)
  assert.match(f.prompts[0].content[0].text,/The page itself draws what .* So write no table/)
  const turn=async()=>(await f.send()).turns.at(-1)
  assert.equal((await turn()).cards,undefined)
  await f.exec('ta_read_market',{})
  assert.equal((await turn()).cards,1)
  await f.exec('ta_read_boards',{})
  assert.equal((await turn()).cards,2)
  // Beside them, what the assistant did, for the owner to follow.
  assert.deepEqual((await turn()).steps,[{text:'读大盘数据',state:'done'},{text:'读板块排名',state:'done'}])
  const got=(await f.cards(question.requestId)).cards
  assert.deepEqual(got.evidence.map(item=>item.id),['mkt-2026-01-02','mkt-idx-2026-01-02'])
  assert.equal(got.lists[0].groups[0].name,'当日')
  // Another message has none, and only the owner may ask.
  assert.equal((await f.cards('market-question-0000')).cards,null)
  assert.equal((await f.cards(question.requestId,'guest')).code,'OWNER_REQUIRED')
})

test('without a market to read the tool says so; outside an open owner message it is refused',async t=>{
  const f=await fixture(t)
  await assert.rejects(f.exec('ta_read_market',{}))
  await f.send({requestId:'market-question-0002',text:'大盘趋势怎么样'})
  await until(()=>f.prompts.length===1)
  assert.equal((await f.exec('ta_read_market',{})).available,false)
})

test('the conversation reads what the pages show: each tool says what is being read, takes its own arguments only, and belongs to an open owner message',async t=>{
  const boards={date:'2026-01-02',sessions:20,kind:'concept',boards:[{name:'白酒',count:20,medianPct:1,median5:2,median20:3}]}
  const read=[]
  const f=await fixture(t,{desk:{source:'TradingAgents-AShare Cloud',boards:async signal=>{read.push(signal instanceof AbortSignal);return boards},
    briefs:async()=>[{slot:'2026-01-02 08:30',kind:'早报',title:'题',content:'文'}],spot:async()=>[],
    stock:async symbol=>({asOf:'2026-01-02',items:[{id:'chip-2026-01-02',summary:'筹码分布（'+symbol+'）'}]}),
    watchlist:async()=>({ok:true,watchlist:{items:[],max:30}})}})
  await assert.rejects(f.exec('ta_read_boards',{}))
  const question={requestId:'boards-question-0001',text:'最近什么概念表现的最好？'}
  await f.send(question)
  await until(()=>f.prompts.length===1)
  const text=f.prompts[0].content[0].text
  assert.match(text,/ta_read_boards: any question about boards, sectors, concepts or industries/)
  assert.match(text,/name no board or stock as one to buy, sell or watch, and forecast nothing/)
  const live=f.subscribe()
  const ranking=await f.exec('ta_read_boards',{})
  assert.equal(ranking.available,true)
  assert.equal(ranking.kind,'概念')
  assert.equal(ranking.source,'TradingAgents-AShare Cloud')
  assert.deepEqual(read,[true])
  assert.deepEqual(live.values.at(-1),{requestId:question.requestId,phase:'boards'})
  for(const [name,args,phase] of [['ta_read_news',{},'news'],['ta_read_intraday',{scope:'market'},'intraday'],
    ['ta_read_stock',{symbol:target.symbol},'stock'],['ta_read_watchlist',{},'watchlist'],['ta_screen_fields',{},'screen'],['ta_screen_stocks',{name:'小市值',scope:{},where:[{field:'total_mv',max:50}]},'screen']]){
    const got=await f.exec(name,args)
    assert.equal(typeof got.available,'boolean',name)
    assert.deepEqual(live.values.at(-1),{requestId:question.requestId,phase},name)
  }
  // The stock tool resolves the message's own text, as a new study does.
  assert.equal((await f.exec('ta_read_stock',{symbol:target.symbol})).evidence[0].id,'chip-2026-01-02')
  assert.equal(f.starts.length,0)
  for(const [name,args] of [['ta_read_boards',{name:'白酒'}],['ta_read_news',{limit:9}],['ta_read_intraday',{}],['ta_read_stock',{}],['ta_read_watchlist',{symbol:'x'}]])
    await assert.rejects(f.exec(name,args),/Invalid conversation arguments/,name)
  live.res.end()
})

test('thinking before the reply is shown as its end only, the conversation\'s own and no seat\'s, and is gone with the turn',async t=>{
  const f=await fixture(t)
  const live=f.subscribe()
  const question={requestId:'thinking-question-01',text:'今天大盘怎么样'}
  await f.send(question)
  await until(()=>f.prompts.length===1)
  const chunk=(attemptId,index,kind,text,agent)=>f.frame({type:'chunk',attemptId,revision:index+2,index,chunk:{type:kind,text}},agent)
  // A study's seat streams through the same event while the owner talks.
  const seat={id:'seat-agent',session:{id:'seat-agent',snapshotEvents:()=>{throw Error('a seat\'s journal is never read')}}}
  f.frame({type:'start',...f.position,attemptId:'own',revision:1})
  f.frame({type:'start',turn:0,step:0,attemptId:'seat',revision:1},seat)
  chunk('seat',0,'reasoning-delta','SEAT_SENTINEL',seat)
  assert.deepEqual(live.values,[{}])
  chunk('own',0,'reasoning-delta','先看是不是在问大盘。')
  assert.deepEqual(live.values.at(-1),{requestId:question.requestId,thinking:'先看是不是在问大盘。'})
  chunk('seat',1,'text-delta','SEAT_SENTINEL',seat)
  chunk('own',1,'reasoning-delta','长'.repeat(700))
  await until(()=>live.values.at(-1).thinking?.length===600)
  assert.equal(live.values.at(-1).thinking,'长'.repeat(600))
  // A chunk out of its place ends that step's thinking; what was shown is not added to.
  const before=live.values.length
  chunk('own',5,'reasoning-delta','GAP_SENTINEL')
  chunk('own',2,'reasoning-delta','AFTER_GAP_SENTINEL')
  await wait(90)
  assert.equal(live.values.length,before)
  // What is being read is said beside what was thought, which stays to be read; the next step thinks afresh.
  await f.exec('ta_read_market',{})
  assert.deepEqual(live.values.at(-1),{requestId:question.requestId,phase:'market',thinking:'长'.repeat(600)})
  f.frame({type:'start',...f.position,attemptId:'second',revision:9})
  chunk('second',0,'reasoning-delta','数据读不到，如实说。')
  assert.deepEqual(live.values.at(-1),{requestId:question.requestId,thinking:'数据读不到，如实说。'})
  // The turn ends with no public reply: nothing of the thinking is left for the next subscriber.
  f.finish('completed',[{type:'text',text:'没有经过公开步骤'}])
  assert.deepEqual(live.values.at(-1),{})
  assert.deepEqual(f.subscribe().values,[{}])
  assert.doesNotMatch(JSON.stringify(live.values),/SENTINEL/)
  // With no open owner message, the conversation's own agent shows nothing either.
  f.frame({type:'start',...f.position,attemptId:'idle',revision:20})
  chunk('idle',0,'reasoning-delta','IDLE_SENTINEL')
  assert.deepEqual(live.values.at(-1),{})
  live.res.end()
})
