import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { setTimeout as wait } from 'node:timers/promises'
import test from 'node:test'
import * as domain from '../../src/research/run-products.mts'
import { createResearchService, mountResearchRoute, researchPath } from '../../src/host/research-host.mjs'
import { conversationPath } from '../../src/host/conversation.mjs'

const asset={symbol:'600519.SH',asOf:'2026-01-05'}
const ended='NATIVE_RESEARCH_ENDED_WITHOUT_REPORT'
const broken='RESEARCH_RECEIPT_UNREADABLE'
const runIdFor=id=>'ta-'+createHash('sha256').update(JSON.stringify(id)).digest('hex').slice(0,32)
const question=n=>'按 2026-01-05 分析茅台，第 '+n+' 次研究'
const post=n=>({requestId:'qa-native-user-'+n,text:question(n)})
async function until(fn){
  for(let attempt=0;attempt<260;attempt++){const result=await fn();if(result)return result;await wait(15)}
  assert.fail('The expected owner or native state was not observed')
}
async function fixture(t,{route=false}={}){
  const dir=await mkdtemp(join(tmpdir(),'ta-lifecycle-'))
  const config={evidenceFile:join(dir,'evidence.json'),receiptDirectory:join(dir,'receipts'),mode:'full',
    driver:'coordinator',allowedProvider:'fixture',allowedModel:'fixture',credentialRef:'TA_TEST_READY'}
  await writeFile(config.evidenceFile,JSON.stringify({...asset,name:'贵州茅台',aliases:['茅台'],
    version:'synthetic-lifecycle-fixture',items:[{id:'synthetic',summary:'Synthetic research only.'}]}))
  const agents=new Map(), routes=new Map(),tools=new Map(),nativeStarts=[],front=[],listeners=new Map(),roleStarts=[]
  const model=()=>({provider:'fixture',model:'fixture'})
  let beforeHistory,beforeState
  function event(root,type,data){
    const entry={seq:root.events.length,type,data}
    root.events.push(entry)
    listeners.get('session/event')?.(root.session,entry)
  }
  function nativeEnd(root,kind='completed'){
    event(root,'step/end',{turn:root.turn,step:root.step})
    event(root,'turn/end',{turn:root.turn,reason:{kind}})
    root.running=false
  }
  const ctx={
    get(name){return name==='credentials'?{describe:async()=>({configured:true})}:
      name==='agentPresets'?{presetForSession:session=>session.preset}:undefined},
    agentDefaultModel:{currentSelection:model}, llm:{listProviders:()=>[{id:'fixture'}]},
    agents:{get:id=>agents.get(id)},
    webServer:{register(value){routes.set(value.path,value);return ()=>routes.delete(value.path)}},
    tools:{register(value){tools.set(value.name,value);return ()=>tools.delete(value.name)}},
    on(name,value){listeners.set(name,value);return ()=>listeners.delete(name)},
    agentTeams:{
      async setEnabled(){},
      isEnabled:()=>true,
      listTasks:root=>root.tasks,
      getTask:(root,id)=>root.tasks.find(task=>task.id===id),
      async updateTask(actor,{taskId,action,expectedRevision}){
        const task=(actor.parent??actor).tasks.find(item=>item.id===taskId)
        assert.equal(task.revision,expectedRevision)
        task.status=action==='claim'?'in_progress':'completed'
        task.revision++
        return {...task}
      },
      async createTask(root,value){
        const task={...value,id:'task-'+(root.tasks.length+1),status:'pending',revision:1,writeScopes:[]}
        root.tasks.push(task);return task
      },
    },
    subagents:{rootOf:root=>root,capacityOf:root=>({running:root.activeChildren}),
      listDescendants:async id=>agents.get(id).descendants,
      async startActivation({parent,childId}){
        roleStarts.push(childId)
        agents.set(childId,{id:childId,parent})
        return {childId,result:Promise.resolve({stopReason:'completed',output:[{type:'text',
          text:JSON.stringify({kind:'report',text:'Synthetic analyst result.',claims:[{text:'Synthetic.',evidenceIds:['synthetic'],horizon:'short'}]})}]}),
        dispose:async()=>{agents.delete(childId)}}
      }},
    sessionController:{
      async create({sessionId:id,agentPreset:preset}){
        const root={id,model:{current:model},events:[],tasks:[],queue:[],pendingInput:[],descendants:[],
          activeChildren:0,running:false,turn:0,step:0}
        root.session={id,preset,firstLiveSeq:0,get seq(){return root.events.length},
          snapshotEvents:()=>[...root.events],requestHeader:()=>root.header}
        root.ctx={tools:{restrict(rule){assert.deepEqual(rule,{allow:[]});return ()=>{}}}}
        agents.set(id,root);return {sessionId:id,agentPreset:preset}
      },
      async prompt({sessionId,requestId}){
        const root=agents.get(sessionId)
        event(root,'turn/start',{turn:++root.turn})
        event(root,'step/start',{turn:root.turn,step:++root.step})
        event(root,'user/message',{source:{kind:'user',rpcId:requestId}})
        event(root,'user/message',{source:{kind:'runtime-context'}})
        root.running=true
        if(root.session.preset==='ta-conversation')front.push(root)
        else nativeStarts.push({root,requestId,runId:runIdFor(requestId)})
        return {accepted:true}
      },
      async state({sessionId}){
        const root=agents.get(sessionId)
        await beforeState?.(root)
        return root&&{active:true,running:root.running,cursor:root.events.length-1,
          queue:[...root.queue],pendingInput:[...root.pendingInput]}
      },
      async events({address,throughSeq}){
        assert.equal(address.kind,'session')
        const root=agents.get(address.sessionId)
        await beforeHistory?.(root)
        return {cursor:throughSeq,records:root.events.slice(0,throughSeq+1).map(event=>({type:'event',event}))}
      },
    },
  }
  const service=createResearchService(ctx,config,{domain})
  const dispose=route?mountResearchRoute(ctx,config,domain):()=>{}
  t.after(async()=>{dispose();await rm(dir,{recursive:true,force:true})})
  async function http(path,method='GET',payload){
    const req=Readable.from(payload?[Buffer.from(JSON.stringify(payload))]:[])
    req.method=method;req.url=path;req.headers={'content-type':'application/json'}
    let status,body
    await routes.get(path.split('?')[0]).handler(req,{writeHead(code){status=code},
      end(text){body=JSON.parse(text)}},{principal:{kind:'owner'}})
    return {status,body}
  }
  function exec(root,extra={}){
    return {agent:root,signal:new AbortController().signal,concludeTurn:()=>nativeEnd(root),...extra}
  }
  async function say(input){
    const before=front.length
    assert.equal((await http(conversationPath,'POST',input)).status,202)
    await until(()=>front.length===before+1)
    return front.at(-1)
  }
  async function enqueue(n){
    const root=await say(post(n))
    assert.equal((await tools.get('ta_enqueue_research').execute(asset,exec(root))).queued,true)
  }
  async function answer(input,runId){
    const root=await say(input)
    const read=await tools.get('ta_read_research').execute({runId},exec(root))
    event(root,'assistant/message',{turn:root.turn,step:root.step,message:{content:[
      {type:'tool-call',id:'qa-answer',name:'ta_respond',arguments:'{}'},
    ]}})
    await tools.get('ta_respond').execute({},exec(root,{callId:'qa-answer'}))
    event(root,'step/start',{turn:root.turn,step:++root.step})
    event(root,'request/header',{header:{}})
    event(root,'assistant/message',{turn:root.turn,step:root.step,message:{content:[
      {type:'text',text:'能继续查看现有记录。'},
    ]}})
    nativeEnd(root)
    return read
  }
  return {config,ctx,service,nativeStarts,roleStarts,nativeEnd,enqueue,answer,http,event,
    setBeforeHistory:func=>{beforeHistory=func},
    setBeforeState:func=>{beforeState=func},
    transcript:async()=>(await http(conversationPath)).body.turns,
    filename:id=>join(config.receiptDirectory,id+'.json')}
}

test('exact stopped run leaves durable failure, releases the next HTTP-admitted study and never replays',async t=>{
  const f=await fixture(t,{route:true})
  await f.enqueue(1)
  await until(()=>f.nativeStarts.length===1)
  await f.enqueue(2)
  const {runId,requestId,root}=f.nativeStarts[0]
  const read=await f.answer({requestId:'qa-owner-followup',text:'只追问，不要重跑'},runId)
  assert.equal(read.report,null)
  assert.equal(f.nativeStarts.length,1)
  assert.equal((await f.transcript()).find(r=>r.requestId===post(2).requestId).status,'queued')
  f.nativeEnd(root)
  await until(()=>f.nativeStarts.length===2)
  const first=(await f.transcript()).find(r=>r.requestId===post(1).requestId)
  assert.deepEqual([first.status,first.code],['failed',ended])
  const {view}= (await f.http(researchPath+'?runId='+runId)).body
  assert.deepEqual([view.status,view.code,view.report],['failed',ended,null])
  assert.ok(view.timeline.some(entry=>entry.kind==='native_ended_without_report'))
  assert.equal((await f.service.start({...asset,requestId,question:question(1)})).receipt.status,'failed')
  assert.equal(f.nativeStarts.length,2)
  // Its SQLite terminal binding outlives the now-unreadable old artifact.
  const damage='{"private":"fixture-old-do-not-echo",'
  await writeFile(f.filename(runId),damage)
  f.nativeEnd(f.nativeStarts[1].root)
  await f.enqueue(3)
  // The native prompt precedes the final receipt rename. Wait for its durable binding before teardown.
  await until(async()=>(await f.transcript()).some(row=>row.requestId===post(3).requestId&&row.status==='running'&&row.runId))
  assert.equal(f.nativeStarts.length,3)
  const diagnosed=(await f.transcript()).find(r=>r.requestId===post(1).requestId)
  assert.deepEqual([diagnosed.status,diagnosed.code],['failed',broken])
  assert.doesNotMatch(JSON.stringify(await f.transcript()),/fixture-old-do-not-echo|ta-lifecycle-/)
  assert.equal(await readFile(f.filename(runId),'utf8'),damage)
})

test('corrupt JSON and malformed envelopes stay isolated; damaged active reservation never releases or replays',async t=>{
  const f=await fixture(t,{route:true})
  await f.enqueue(1)
  await until(()=>f.nativeStarts.length===1)
  // Wait for the initial native receipt and its conversation binding to be
  // durable before simulating damage outside the writer.
  await until(async()=>(await f.transcript()).some(row=>row.requestId===post(1).requestId&&row.status==='running'&&row.runId))
  const {runId,requestId,root}=f.nativeStarts[0]
  const damaged='{"private":"fixture-active-do-not-echo",'
  const oldId=runIdFor('fixture-bad-history')
  const objectDamage=JSON.stringify({runId:'another-id',asOf:9,private:'fixture-history-do-not-echo'})
  await writeFile(f.filename(runId),damaged)
  await writeFile(f.filename(oldId),objectDamage)
  f.nativeEnd(root)
  await f.enqueue(2)
  const read=await f.answer({requestId:'qa-corrupt-chat-normal',text:'用对话询问损坏的旧记录'},oldId)
  assert.deepEqual([read.status,read.code,read.report],['reconciliation_needed',broken,null])
  const transcript=await f.http(conversationPath)
  assert.equal(transcript.status,200)
  const active=transcript.body.turns.find(r=>r.requestId===post(1).requestId)
  const old=transcript.body.turns.find(r=>r.runId===oldId)
  assert.deepEqual([active.status,active.code],['reconciliation_needed',broken])
  assert.deepEqual([old.status,old.code,old.requestId],['reconciliation_needed',broken,'legacy:'+oldId])
  assert.equal(transcript.body.turns.find(r=>r.requestId==='qa-corrupt-chat-normal').reply,'能继续查看现有记录。')
  const detail=await f.http(researchPath+'?runId='+runId)
  assert.deepEqual(detail.body.view,{runId,status:'reconciliation_needed',code:broken,report:null})
  assert.ok((await f.http(researchPath)).body.runs.some(row=>row.runId===oldId&&row.code===broken))
  assert.doesNotMatch(JSON.stringify([transcript,detail]),/fixture-(active|history)-do-not-echo|ta-lifecycle-/)
  assert.deepEqual(await f.service.recover(requestId),{requestId,runId,status:'reconciliation_needed',code:broken})
  assert.equal((await f.service.start({...asset,requestId,question:question(1)})).retrySafe,false)
  await wait(1250)
  assert.equal(f.nativeStarts.length,1)
  assert.equal((await f.transcript()).find(r=>r.requestId===post(2).requestId).status,'queued')
  assert.equal(await readFile(f.filename(runId),'utf8'),damaged)
  assert.equal(await readFile(f.filename(oldId),'utf8'),objectDamage)
})

test('foreign or old turn ends, queued native work, members and reopened tasks are not terminal proof',async t=>{
  const f=await fixture(t)
  const mutations=[
    root=>root.events.find(e=>e.type==='user/message').data.source.rpcId='wrong-native-request',
    root=>{root.session.firstLiveSeq=root.events.length},
    root=>root.queue.push({rpcId:'next'}),
    root=>root.pendingInput.push('approval'),
    root=>root.activeChildren++,
    root=>root.descendants.push({kind:'diagnostic',reason:'unavailable'}),
    root=>root.tasks[0].revision++,
    root=>root.tasks[0].status='in_progress',
    root=>root.tasks.push({...root.tasks[0],id:'foreign-task'}),
  ]
  for(let i=0;i<mutations.length;i++){
    const requestId='qa-unknown-native-'+i
    const {receipt}=await f.service.start({...asset,requestId,question:question(i)})
    const {root}=f.nativeStarts.at(-1)
    f.nativeEnd(root)
    mutations[i](root)
    const result=await f.service.settleStopped(receipt.runId)
    assert.notEqual(result?.status,'failed','unsafe case '+i)
    assert.equal((await f.service.recover(requestId)).status,'queued')
  }
  const {receipt}=await f.service.start({...asset,requestId:'qa-changed-cursor-native',question:question(10)})
  const {root}=f.nativeStarts.at(-1)
  f.nativeEnd(root)
  f.setBeforeHistory(async root=>f.event(root,'request/header',{header:{}}))
  assert.equal((await f.service.settleStopped(receipt.runId)).status,'reconciliation_needed')
  assert.equal((await f.service.recover(receipt.requestId)).status,'queued')
})

test('a stale role waits for terminal verification and is refused only after the failed receipt commits',async t=>{
  const f=await fixture(t)
  const {receipt}=await f.service.start({...asset,requestId:'qa-single-commit-fence',question:question(1)})
  const {root}=f.nativeStarts.at(-1)
  f.nativeEnd(root)
  const observed=Promise.withResolvers(), resume=Promise.withResolvers()
  f.setBeforeHistory(async()=>{observed.resolve();await resume.promise})
  const settling=f.service.settleStopped(receipt.runId)
  await observed.promise
  const role=f.service.step(receipt.runId,root,new AbortController().signal)
  const pending=role.then(()=>false,()=>false)
  assert.equal(await Promise.race([pending,wait(25,true)]),true)
  assert.equal(f.roleStarts.length,0)
  resume.resolve()
  assert.deepEqual(await settling,{status:'failed',code:ended})
  await assert.rejects(role,/Unavailable research root/)
  assert.equal(f.roleStarts.length,0)
})

test('a healthy role waits for passive inspection, then runs; a cancelled waiter starts nothing',async t=>{
  const f=await fixture(t)
  const {receipt}=await f.service.start({...asset,requestId:'qa-healthy-probe-gate',question:question(2)})
  const {root}=f.nativeStarts.at(-1)
  const observed=Promise.withResolvers(),resume=Promise.withResolvers()
  f.setBeforeState(async()=>{observed.resolve();await resume.promise})
  const settling=f.service.settleStopped(receipt.runId)
  await observed.promise
  const abort=new AbortController()
  const cancelled=f.service.step(receipt.runId,root,abort.signal)
  const valid=f.service.step(receipt.runId,root,new AbortController().signal)
  const pending=valid.then(()=>false,()=>false)
  assert.equal(await Promise.race([pending,wait(25,true)]),true)
  abort.abort()
  await assert.rejects(cancelled,{name:'AbortError'})
  assert.equal(f.roleStarts.length,0)
  resume.resolve()
  assert.equal(await settling,undefined)
  assert.deepEqual(await valid,{status:'accepted',role:'desk_analyst'})
  assert.equal(f.roleStarts.length,1)
  assert.equal((await f.service.read(receipt.runId)).products.length,1)
})

test('an old valid receipt with a damaged timeline clock retains its as-of ordering',async t=>{
  const f=await fixture(t)
  const {receipt}=await f.service.start({...asset,requestId:'qa-damaged-timeline',question:question(1)})
  const file=f.filename(receipt.runId)
  const row=JSON.parse(await readFile(file,'utf8'))
  for(const bad of [17,'1970','2026-02-30T12:34:56.000Z']){
    row.timeline[0].at=bad
    await writeFile(file,JSON.stringify(row))
    const [record]=await f.service.historyForConversation()
    assert.equal(record.runId,receipt.runId)
    assert.equal(record.createdAt,asset.asOf+'T00:00:00.000Z')
    assert.equal(record.code,undefined)
  }
})
