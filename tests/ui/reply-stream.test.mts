import assert from 'node:assert/strict'
import test from 'node:test'
import type {Turn} from '../../src/ui/conversation.ts'
import {createTerminalHost} from '../../src/ui/client-api.ts'
import {liveReplyFor,liveThinkingFor,waitedSeconds,parseReplyUpdate,replyPhases,thinkingLine,type ReplyUpdate} from '../../src/ui/reply-stream.ts'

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

test('the wait for the first word is counted once it is long enough to say',()=>{
  const at='2026-12-29T01:27:59.970Z', after=(ms:number)=>waitedSeconds(at,Date.parse(at)+ms)
  assert.deepEqual([after(0),after(2999),after(3000),after(13_486)],[undefined,undefined,3,13])
  // A clock that is behind, a message left from long ago, and a time that is none are not counted.
  assert.deepEqual([after(-5000),after(3_600_000),waitedSeconds('',Date.now())],[undefined,undefined,undefined])
})

test('thinking is shown while a turn waits, as the end of it on running text, and is never the answer',()=>{
  const turn={requestId:id,text:'问',createdAt:'',status:'thinking'} as Turn
  const update=parseReplyUpdate(JSON.stringify({requestId:id,thinking:'先看问的是不是大盘。\n再读数据。'}))
  assert.deepEqual(update,{kind:'preview',reply:{requestId:id,text:'',thinking:'先看问的是不是大盘。\n再读数据。'}})
  const reply=update!.kind==='preview'?update!.reply:null
  assert.equal(liveThinkingFor(turn,reply),'先看问的是不是大盘。 再读数据。')
  assert.equal(liveReplyFor(turn,reply),undefined)
  // Only the turn it belongs to, while it waits, and only until the saved answer or a study takes over.
  for(const other of [{...turn,requestId:'request_other_1'},{...turn,status:'answered',reply:'答'},{...turn,status:'sending'},{...turn,status:'running',runId:'ta-1'}] as Turn[])
    assert.equal(liveThinkingFor(other,reply),undefined)
  assert.equal(liveThinkingFor(turn,null),undefined)
  assert.equal(liveThinkingFor(turn,{requestId:id,text:'',phase:'market'}),undefined)
  assert.equal(liveThinkingFor(turn,{requestId:id,text:'正文',thinking:'想'}),undefined)
  // The host sends at most 600 characters; more, none, or a frame with anything else beside it is no thinking.
  assert.equal(parseReplyUpdate(JSON.stringify({requestId:id,thinking:'长'.repeat(600)}))?.kind,'preview')
  for(const bad of [{requestId:id,thinking:'长'.repeat(601)},{requestId:id,thinking:''},{requestId:id,thinking:7},{requestId:id,thinking:'想',text:'正文'},{thinking:'想'}])
    assert.equal(parseReplyUpdate(JSON.stringify(bad)),null)
  assert.equal(thinkingLine('短'),'短')
  assert.equal(thinkingLine('  多\n\n行\t文 字 '),'多 行 文 字')
  const long=thinkingLine('头'+'长'.repeat(200)+'尾')
  assert.equal(long.length,97)
  assert.ok(long.startsWith('…长')&&long.endsWith('尾'))
})

test('every state the host names while it reads is a state the panel knows',()=>{
  for(const phase of replyPhases)
    assert.deepEqual(parseReplyUpdate(JSON.stringify({requestId:id,phase})),{kind:'preview',reply:{requestId:id,text:'',phase}})
  assert.deepEqual([...replyPhases],['reading','market','boards','news','intraday','stock','watchlist','writing'])
})
