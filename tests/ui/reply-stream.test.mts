import assert from 'node:assert/strict'
import test from 'node:test'
import type {Turn} from '../../src/ui/conversation.ts'
import {createTerminalHost} from '../../src/ui/client-api.ts'
import {liveReplyFor,parseReplyUpdate,type ReplyUpdate} from '../../src/ui/reply-stream.ts'

const id='request_test_01'
const first={requestId:id,text:'现金流'}
const full={...first,text:'现金流没有披露。'}
const msg=(data:unknown)=>'data: '+JSON.stringify(data)+'\n\n'
const stream={headers:{'Content-Type':'text/event-stream; charset=utf-8'}}

test('reads only public cumulative data, including split UTF-8 and CRLF; never submits',async()=>{
  const testFrames=[
    ': heartbeat\n\n',msg({}),'event: reasoning\n'+msg({...first,text:'private thought'}),
    msg(first).replaceAll('\n','\r\n'),msg({...first,toolCall:'private tool args'}),
    msg(full),msg({requestId:id,settled:true}),msg(full).slice(0,-2),
  ]
  const bytes=new TextEncoder().encode(testFrames.join(''))
  const received:ReplyUpdate[]=[]
  const host=createTerminalHost(async(url,init)=>{
    assert.equal(url,'/api/tradingagents/conversation/reply-stream')
    assert.equal(init?.method??'GET','GET')
    assert.equal(init?.credentials,'same-origin')
    assert.equal(init?.cache,'no-store')
    assert.equal(init?.redirect,'error')
    assert.deepEqual(init?.headers,{Accept:'text/event-stream'})
    return new Response(new ReadableStream({start(c){
      for(let i=0;i<bytes.length;i+=2)c.enqueue(bytes.slice(i,i+2))
      c.close()
    }}),stream)
  })
  assert.equal(await host.replies!(event=>received.push(event),new AbortController().signal),'closed')
  assert.deepEqual(received,[{kind:'reset'},{kind:'preview',reply:first},{kind:'preview',reply:full},{kind:'settled',requestId:id}])
})

test('old hosts use durable polling, and access denial is distinguishable from transport loss',async()=>{
  const send=(code:number,body:string,headers?:Record<string,string>)=>createTerminalHost(async()=>new Response(body,{status:code,headers})).replies!(
    ()=>assert.fail('No received or rendered preview'),new AbortController().signal)
  assert.equal(await send(403,'forbidden'),'denied')
  assert.equal(await send(401,'unauthorized'),'denied')
  assert.equal(await send(404,'missing'),'unavailable')
  assert.equal(await send(200,'<html/>',{'Content-Type':'text/html'}),'unavailable')
  assert.equal(await send(503,'temporarily unavailable'),'closed')
  assert.equal(await send(200,'data: '+'a'.repeat(64_001),stream.headers),'unavailable')
})

test('validates exact allowed reply envelopes and UTF-16 budget',()=>{
  for(const other of [null,[],{id,text:'confusing'}, {...first,kind:'tool'},{...first,requestId:'legacy:run_a'},
    {...first,text:'!'.repeat(8001)}, {...first,text:''},{requestId:id,settled:false}]){
    assert.equal(parseReplyUpdate(JSON.stringify(other)),null)
  }
  assert.equal(parseReplyUpdate('{"requestId":'),null)
  // Before the first words only the phase is known; it is never shown as an answer.
  const phase=parseReplyUpdate(JSON.stringify({requestId:id,phase:'reading'}))
  assert.deepEqual(phase,{kind:'preview',reply:{requestId:id,text:'',phase:'reading'}})
  assert.deepEqual(parseReplyUpdate(JSON.stringify({requestId:id,phase:'market'})),{kind:'preview',reply:{requestId:id,text:'',phase:'market'}})
  assert.equal(parseReplyUpdate(JSON.stringify({requestId:id,phase:'other'})),null)
  assert.equal(liveReplyFor({requestId:id,text:'问',createdAt:'',status:'thinking'} as never,phase!.kind==='preview'?phase!.reply:null),undefined)
  assert.equal(parseReplyUpdate(JSON.stringify({...first,text:'\u0000'.repeat(8000)}))?.kind,'preview')
})

test('a stream cannot create a bubble, overwrite a different turn, or mask durable success/failure',()=>{
  const base={requestId:id,text:'现金流怎么看？'}
  assert.equal(liveReplyFor({...base,status:'sending'},first),first.text)
  assert.equal(liveReplyFor({...base,status:'thinking'},full),full.text)
  for(const row of [
    {...base,requestId:'absent_different',status:'thinking'}, {...base,status:'answered',reply:'最终文本'},
    {...base,status:'failed'}, {...base,status:'running',runId:'run-a'}, {...base,status:'queued'},
    {...base,status:'reconciliation_needed'},
  ] as const satisfies readonly Turn[])assert.equal(liveReplyFor(row,first),undefined)
})
