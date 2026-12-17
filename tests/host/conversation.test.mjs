import assert from 'node:assert/strict'
import test from 'node:test'
import { mkdtemp, rm, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { setTimeout as wait } from 'node:timers/promises'
import { conversationPath, mountConversationRoute } from '../../src/host/conversation.mjs'
import { conversationStore } from '../../src/host/conversation-store.mjs'

const model=()=>({provider:'local-fixture',model:'fixture'})
const A='ta-'+'a'.repeat(32),B='ta-'+'b'.repeat(32),C='ta-'+'c'.repeat(32)
const old={symbol:'600519.SH',asOf:'2026-01-02'}
const target={symbol:'000858.SZ',asOf:'2026-01-02'}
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
async function fixture(t) {
  const dir=await mkdtemp(join(tmpdir(),'ta-conversation-'))
  const prompts=[],starts=[],creates=[],events=[],tools=new Map()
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
    start:async(input,options)=>{
      starts.push({input,options})
      const receipt={...input,runId:C,status:'queued'}
      rows.set(C,receipt)
      return {ok:true,receipt}
    },
  }
  let listener,currentAgent,route,dispose
  const ctx={
    webServer:{register(row){route=row}},
    tools:{register(tool){tools.set(tool.name,tool)}},
    on(name,cb){assert.equal(name,'session/event');listener=cb},
    get(name){assert.equal(name,'agentPresets');return {presetForSession:session=>session.preset}},
    agentDefaultModel:{currentSelection:model},
    agents:{get:id=>currentAgent?.id===id?currentAgent:undefined},
    sessionController:{
      async create({sessionId:id,agentPreset}){
        creates.push(id)
        currentAgent={id,model:{current:model},session:{id,preset:agentPreset,snapshotEvents:()=>[...events]}}
        return {sessionId:id,agentPreset}
      },
      async resolveAgent(){throw Error('Must reuse the live native foreground')},
      async prompt(req){
        prompts.push(req)
        events.push({type:'turn/start'},{type:'user/message',data:{source:{kind:'user',rpcId:req.requestId}}},
          {type:'user/message',data:{source:{kind:'runtime-context'}}})
        return {accepted:true}
      },
    },
  }
  function mount(){
    dispose?.()
    dispose=mountConversationRoute(ctx,{receiptDirectory:dir},service,{
      interval:8,authorizeModel:async()=>true,body:async req=>req.value,respond:(_,status,data)=>({status,...data}),
    })
    assert.equal(route.path,conversationPath)
    assert.equal(route.auth,'required')
  }
  mount()
  t.after(async()=>{dispose();await rm(dir,{recursive:true,force:true})})
  const send=(value,kind='owner')=>route.handler({method:value?'POST':'GET',value},{},{principal:{kind}})
  const turns=async()=>(await send()).turns
  const exec=(name,args,override={})=>tools.get(name).execute(args,{agent:currentAgent,concludeTurn(){},...override})
  function finish(reason='completed',parts=[]){
    if(parts.length)events.push({type:'assistant/message',data:{message:{content:parts}}})
    const event={type:'turn/end',data:{reason:{kind:reason}}}
    events.push(event)
    listener(currentAgent.session,event)
  }
  return {dir,ctx,rows,starts,prompts,creates,events,service,send,turns,exec,finish,mount,
    get agent(){return currentAgent}}
}

test('owner stream: A remains readable during B; one new study waits, survives restart and is published once',async t=>{
  const f=await fixture(t)
  assert.deepEqual((await f.turns()).map(row=>row.runId),[A,B])
  assert.equal((await f.send(follow)).turn.status,'thinking')
  await until(()=>f.prompts.length===1)
  const prompt=f.prompts[0]
  assert.equal(prompt.mode,'queue')
  assert.notEqual(prompt.requestId,follow.requestId)
  const input=JSON.parse(prompt.content[0].text.split('\n').at(-1))
  assert.equal(input.text,follow.text)
  assert.deepEqual(input.history.map(row=>row.runId),[A,B])
  const published=await f.exec('ta_read_research',{runId:A})
  assert.equal(published.products.length,1)
  assert.deepEqual(published,JSON.parse(JSON.stringify(published)))
  assert.notEqual(published.report.synthesis.evidenceIds,published.products[0].evidenceIds)
  assert.equal(published.report.synthesis.text,nowPublished.text)
  assert.doesNotMatch(JSON.stringify(published),/hidden-|secret-session/)
  await f.exec('ta_respond',{text:'原有资料缺现金流'})
  f.finish()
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
  f.service.start=async input=>{f.starts.push(input);throw Error('lost receipt')}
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
  const original=f.ctx.agents.get
  f.ctx.agents.get=()=>undefined
  f.ctx.sessionController.events=async({address})=>{
    assert.equal(address.sessionId,f.prompts[0].sessionId)
    return {records:f.events.map(event=>({type:'event',event}))}
  }
  f.mount()
  await until(async()=>(await f.turns()).at(-1).status==='reconciliation_needed')
  assert.equal((await f.send(follow)).turn.status,'reconciliation_needed')
  f.events.push({type:'assistant/message',data:{message:{content:[{type:'text',text:'已恢复的回复'}]}}},
    {type:'turn/end',data:{reason:{kind:'completed'}}})
  f.mount()
  await until(async()=>(await f.turns()).at(-1).status==='answered')
  assert.equal((await f.turns()).at(-1).reply,'已恢复的回复')
  assert.equal(f.prompts.length,1)
  assert.equal(f.starts.length,0)
  f.ctx.agents.get=original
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
