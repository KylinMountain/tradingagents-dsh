import assert from 'node:assert/strict'
import test from 'node:test'
import {createTerminalHost, TerminalRequestError} from '../../src/ui/client-api.ts'
import {abandonable, acknowledge, askedOf, heldBack, hydrate, parseTranscript, parseTurn, pendingConfirmation, progressLabel, turnLabel, unreadableHistory, type Turn} from '../../src/ui/conversation.ts'

const message={requestId:'owner-message-01',text:'刚才那份报告为什么缺现金流？不必重跑。'}
const first={...message,status:'thinking'} as const
const held={requestId:'owner-message-b2',text:'分析茅台',status:'running',runId:'run-b'} as const
const previous={requestId:'owner-message-a1',text:'研究样例',status:'completed',runId:'run-a'} as const
const reply={...message,status:'answered',reply:'A 已发布资料没有现金流数据。'} as const
const next={requestId:'owner-message-c3',text:'再研究五粮液。',status:'queued',position:1} as const
const ok=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status})

test('the chat sends only the message and idempotency key; no stock parser or direct research submission',async()=>{
  const methods:string[]=[]
  const host=createTerminalHost(async(url,options)=>{
    assert.equal(url,'/api/tradingagents/conversation')
    assert.equal(options?.credentials,'same-origin')
    assert.equal(options?.cache,'no-store')
    methods.push(options?.method??'GET')
    if(options?.method==='POST'){
      assert.deepEqual(JSON.parse(String(options.body)),message)
      return ok({ok:true,turn:first},202)
    }
    return ok({ok:true,turns:[previous,held,reply,next]})
  })
  assert.equal((await host.send({...message})).status,'thinking')
  const view=await host.conversation()
  assert.equal(view[2].reply,reply.reply)
  assert.equal(view[1].runId,held.runId)
  assert.equal(view[3].position,1)
  assert.match(turnLabel(view[3]),/排队/)
  assert.deepEqual(methods,['POST','GET'])
})

test('a late transport response cannot downgrade the agent reply, nor duplicate a published run',()=>{
  const pending:Turn={...message,status:'sending'}
  const pendingNext:Turn={...next,status:'sending'}
  const timeline=hydrate([previous,held,pending,pendingNext],parseTranscript([previous,held,reply]))
  assert.equal(timeline.at(-1)?.status,'sending')
  const noRollback=acknowledge(timeline,message.requestId,first)
  assert.equal(noRollback[2].reply,reply.reply)
  const completed={...held,status:'completed'}
  const replayed=hydrate(noRollback,parseTranscript([previous,completed,completed,{...completed,requestId:'legacy-b'},reply,next]))
  assert.equal(replayed.filter(item=>item.runId===held.runId).length,1)
  assert.equal(replayed.length,4)
  assert.equal(replayed[2].reply,reply.reply)
  assert.equal(replayed[3].status,'queued')
})

test('interrupted replies recover by GET; mismatched response identities are not accepted',async()=>{
  const methods:string[]=[]
  const host=createTerminalHost(async(_url,options)=>{
    methods.push(options?.method??'GET')
    if(options?.method==='POST')return ok({ok:true,turn:{...first,requestId:'some-other-message'}},202)
    return ok({ok:true,turns:[reply]})
  })
  await assert.rejects(host.send(message),(err:unknown)=>err instanceof TerminalRequestError&&!err.retrySafe)
  const state=hydrate([{...message,status:'unknown'}],await host.conversation())
  assert.equal(state[0].reply,reply.reply)
  assert.deepEqual(methods,['POST','GET'])
  const refused=createTerminalHost(async()=>ok({ok:false,code:'UNAVAILABLE',retrySafe:true},422))
  await assert.rejects(refused.send(message),(err:unknown)=>err instanceof TerminalRequestError&&err.retrySafe)
})

test('empty answers, unknown statuses, and malformed run identifiers fail closed',()=>{
  assert.throws(()=>parseTurn({...reply,reply:''}))
  assert.throws(()=>parseTurn({...first,status:'assistant_started_unverified'}))
  assert.throws(()=>parseTurn({...held,runId:{}}))
  assert.equal(parseTurn({...next,position:0}).position,undefined)
  assert.equal(turnLabel({...first,status:'answered',reply:'result'}),'')
  assert.equal(turnLabel({...first,status:'thinking'} as Turn),'收到，等模型回应…')
  assert.equal(turnLabel({...first,status:'thinking'} as Turn,'reading'),'正在读研究报告…')
  for(const [phase,label] of [['boards','正在读板块数据…'],['news','正在读今日资讯…'],['intraday','正在读盘中行情…'],['stock','正在读个股数据…'],['watchlist','正在读自选股…'],['writing','正在写回答…']] as const)
    assert.equal(turnLabel({...first,status:'thinking'} as Turn,phase),label)
  assert.equal(turnLabel({...first,status:'thinking'} as Turn,'market'),'正在读大盘数据…')
  assert.equal(turnLabel({...first,status:'thinking'} as Turn,'writing'),'正在写回答…')
})

test('unfamiliar legacy receipts cannot hide other messages or claim a live phase',()=>{
  const old={...previous,requestId:'legacy:run-a',status:'accepted'}
  const rows=parseTranscript([old,held,reply])
  assert.equal(rows[0].status,'reconciliation_needed')
  assert.equal(rows[1].status,'running')
  assert.equal(rows[2].reply,reply.reply)
})

test('an HTTP access denial remains a denial even if the gateway returns HTML',async()=>{
  const host=createTerminalHost(async()=>new Response('Sign in',{status:403}))
  const forbidden=(e:unknown)=>e instanceof TerminalRequestError&&e.code==='FORBIDDEN'&&!e.retrySafe
  await assert.rejects(host.conversation(),forbidden)
  await assert.rejects(host.send(message),forbidden)
})

test('an unreadable archived receipt stays local while other messages and queue positions survive',async()=>{
  const archive={text:'这条研究记录暂时读不出来。',requestId:'legacy:run-invalid',runId:'run-invalid',
    status:'reconciliation_needed',code:'RESEARCH_RECEIPT_UNREADABLE'}
  const linked={...held,status:'reconciliation_needed',code:'RESEARCH_RECEIPT_UNREADABLE'}
  const knownEnded={...previous,code:'RESEARCH_RECEIPT_UNREADABLE'}
  const host=createTerminalHost(async()=>ok({ok:true,turns:[knownEnded,archive,linked,reply,next]}))
  const [finished,old,active,answer,waiting]=await host.conversation()
  assert.equal(unreadableHistory(old),true)
  assert.equal(unreadableHistory(active),false)
  assert.equal(pendingConfirmation(old),false)
  assert.equal(pendingConfirmation(active),true)
  assert.equal(pendingConfirmation(finished),false)
  assert.equal(turnLabel(finished),'这条研究记录暂时读不到。')
  assert.match(turnLabel(active),/待确认.*不会重复发起/)
  assert.equal(answer.reply,reply.reply)
  assert.equal(waiting.position,1)
})

test('a finished native research without a final report is not a pending start or an ordinary send failure',()=>{
  const failed=parseTurn({...held,status:'failed',code:'NATIVE_RESEARCH_ENDED_WITHOUT_REPORT'})
  assert.equal(pendingConfirmation(failed),false)
  assert.equal(turnLabel(failed),'研究已结束，但没有发布完整报告。')
})

test('only a reconciling study row can be abandoned, and its end says it will not be retried',()=>{
  const study={requestId:'research-0001',text:'研究五粮液',status:'reconciliation_needed',symbol:'000858.SZ',asOf:'2026-01-02'} as Turn
  assert.equal(abandonable(study),true)
  assert.match(turnLabel(study),/放弃/)
  assert.equal(abandonable({...study,requestId:'legacy:ta-x'} as Turn),false)
  assert.equal(abandonable({...study,symbol:undefined} as Turn),false)
  assert.equal(abandonable({...study,code:'RESEARCH_RECEIPT_UNREADABLE'} as Turn),false)
  assert.equal(abandonable({...study,status:'running'} as Turn),false)
  assert.match(turnLabel({...study,status:'failed',code:'ABANDONED_BY_OWNER'} as Turn),/已放弃/)
  assert.match(turnLabel({...study,status:'failed',code:'NATIVE_START_FAILED'} as Turn),/没能启动/)
})

test('only failed linked studies with a valid checkpoint offer continuation',()=>{
  const turn={requestId:'research-0001',runId:'ta-existing',text:'研究',status:'failed',resumeVersion:32}
  assert.equal(parseTurn(turn).resumeVersion,32)
  assert.match(turnLabel(parseTurn(turn)),/已保留原始资料/)
  for(const patch of [{status:'running'},{runId:undefined},{resumeVersion:-1}])
    assert.equal(parseTurn({...turn,...patch}).resumeVersion,undefined)
})

test('a study that can go on says what stopped it when the host names the fault',()=>{
  const turn={requestId:'research-0001',runId:'ta-existing',text:'研究',status:'failed',resumeVersion:32,fault:'MODEL_RATE_LIMIT'}
  assert.equal(turnLabel(parseTurn(turn)),'模型限流或额度用完，研究停在这一步。已保留原始资料和已完成的研究。')
  assert.equal(turnLabel(parseTurn({...turn,fault:'HOST_STOPPED'})),'DSH 中途退出或重启了，研究停在这一步。已保留原始资料和已完成的研究。')
  // Without a fault, or with one that is not a code, it reads as before; a fault means nothing without a checkpoint.
  for(const fault of [undefined,'the model said so',7])
    assert.equal(turnLabel(parseTurn({...turn,fault})),'这一步的结果未通过校验。已保留原始资料和已完成的研究。')
  assert.equal(parseTurn({...turn,resumeVersion:undefined}).fault,undefined)
})

test('the wait for the model is counted from when it is asked, through a send and behind another message',()=>{
  const row=(requestId:string,status:string,createdAt?:string)=>({requestId,text:'问',status,...(createdAt&&{createdAt})}) as Turn
  const sent='2026-12-29T01:00:00.000Z', later='2026-12-29T01:00:05.000Z', now='2026-12-29T01:01:00.000Z'
  // Sent from this page: nothing to count until the Host has it, then from when it was sent.
  const local=askedOf({},[row('request_test_0a','sending')],now)
  assert.deepEqual(local,{})
  const first=askedOf(local,[row('request_test_0a','thinking',sent)],now)
  assert.deepEqual(first,{id:'request_test_0a',since:sent})
  // The second waits for the first, and for the model only once that is answered.
  const both=askedOf(first,[row('request_test_0a','thinking',sent),row('request_test_0b','thinking',later)],now)
  assert.equal(both,first)
  assert.deepEqual(askedOf(both,[row('request_test_0a','answered',sent),row('request_test_0b','thinking',later)],now),{id:'request_test_0b',since:now})
})

test('a message says what the model does with it, and one behind another that it waits for that one',()=>{
  const turn=(requestId:string,status='thinking')=>({requestId,text:'问',createdAt:'',status}) as Turn
  const a=turn('request_test_0a'), b=turn('request_test_0b'), rows=[a,b]
  assert.deepEqual([heldBack(rows,a),heldBack(rows,b),heldBack([turn('request_test_00','answered'),b],b)],[false,true,false])
  assert.equal(progressLabel(b,{requestId:a.requestId,text:'',thinking:'想'},true),'已收到，等上一条答完。')
  assert.equal(progressLabel(a,{requestId:a.requestId,text:'',thinking:'想'}),'正在思考…')
  assert.equal(progressLabel(a,{requestId:a.requestId,text:'',phase:'market'}),'正在读大盘数据…')
  assert.equal(progressLabel(a,null),'收到，等模型回应…')
})

test('what the assistant did is read line by line, and a line that is not one is left out',()=>{
  const row={requestId:'r',text:'选股：小市值',status:'thinking'}
  assert.equal(parseTurn(row).steps,undefined)
  assert.deepEqual(parseTurn({...row,steps:[{text:'查看可用的条件',state:'done',found:'86 项'},{text:'x',state:'odd'},null,{text:'读自选股',state:'doing',found:3}]}).steps,
    [{text:'查看可用的条件',state:'done',found:'86 项'},{text:'读自选股',state:'doing'}])
})
