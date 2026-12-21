import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import test from 'node:test'
import { partialText, seatStream, seatTail } from '../../src/host/seat-stream.mjs'

test('the statement of a reply is readable while the reply is still being written',()=>{
  assert.deepEqual(partialText(''),{text:'',done:false})
  assert.deepEqual(partialText('{"claims":[{"statement":"x"}]'),{text:'',done:false})
  assert.deepEqual(partialText('```json\n{ "text" : "营收同比 +56%'),{text:'营收同比 +56%',done:false})
  assert.deepEqual(partialText('{"text":"第一行\\n第二行 \\"引号\\" \\u4e2d\\u6587","claims":['),{text:'第一行\n第二行 "引号" 中文',done:true})
  // An escape cut in half is held back, not shown as a stray character.
  assert.deepEqual(partialText('{"text":"毛利率\\'),{text:'毛利率',done:false})
  assert.deepEqual(partialText('{"text":"毛利率\\u4e'),{text:'毛利率',done:false})
})

function response(){
  const res=new EventEmitter()
  res.frames=[]
  res.writeHead=(status,headers)=>{res.status=status;res.headers=headers}
  res.write=data=>{res.frames.push(JSON.parse(data.replace(/^data: /,'')));return true}
  res.end=()=>{res.ended=true}
  return res
}
const start=(attemptId)=>({type:'start',attemptId})
const chunk=(attemptId,index,type,text)=>({type:'chunk',attemptId,index,chunk:{type,index:0,text}})

test('a watched seat shows its thinking, then its statement, and is gone when it hands in',async()=>{
  let now=1000
  const seats=seatStream({interval:5,clock:()=>now})
  const res=response()
  assert.equal(seats.attach(res),true)
  assert.equal(res.headers['Content-Type'],'text/event-stream; charset=utf-8')
  assert.deepEqual(res.frames,[{seats:[]}])
  const settle=()=>new Promise(resolve=>setTimeout(resolve,15))

  // A session nobody watches (the owner's own conversation, another plugin) is never shown.
  seats.accept('other',start('x'))
  seats.accept('other',chunk('x',0,'reasoning-delta','私密'))
  seats.watch('bull',{runId:'ta-1',role:'bull_researcher'})
  seats.watch('bear',{runId:'ta-1',role:'bear_researcher'})
  seats.accept('bull',start('a'))
  seats.accept('bull',chunk('a',0,'reasoning-delta','先看估值，'))
  seats.accept('bull',chunk('a',1,'reasoning-delta','再看资金。'))
  await settle()
  assert.deepEqual(res.frames.at(-1),{seats:[{runId:'ta-1',role:'bull_researcher',phase:'thinking',text:'先看估值，再看资金。'}]})

  // Writing replaces thinking; the seat that spoke last comes first.
  now=2000
  seats.accept('bear',start('b'))
  seats.accept('bear',chunk('b',0,'text-delta','{"text":"反方证据有'))
  now=3000
  seats.accept('bull',chunk('a',2,'text-delta','{"text":"支持的证据'))
  seats.accept('bull',chunk('a',3,'reasoning-delta','（迟到的思考不盖住正文）'))
  await settle()
  assert.deepEqual(res.frames.at(-1).seats.map(s=>[s.role,s.phase,s.text]),[
    ['bull_researcher','writing','支持的证据'],['bear_researcher','writing','反方证据有']])
  seats.accept('bull',chunk('a',4,'text-delta','是三条","claims":['))
  await settle()
  assert.deepEqual(res.frames.at(-1).seats[0],{runId:'ta-1',role:'bull_researcher',phase:'sorting',text:'支持的证据是三条'})

  // A gap drops the attempt and what it showed; frames of a stale attempt are ignored.
  seats.accept('bear',chunk('b',5,'text-delta','乱序'))
  seats.accept('bear',chunk('b',1,'text-delta','四'))
  await settle()
  assert.deepEqual(res.frames.at(-1).seats.map(s=>s.role),['bull_researcher'])

  // Only the tail travels.
  seats.accept('bull',start('c'))
  seats.accept('bull',chunk('c',0,'reasoning-delta','长'.repeat(seatTail+50)))
  await settle()
  assert.equal(res.frames.at(-1).seats[0].text.length,seatTail)

  seats.unwatch('bull')
  seats.unwatch('bear')
  assert.deepEqual(res.frames.at(-1),{seats:[]})
  seats.close()
  assert.equal(res.ended,true)
  assert.equal(seats.attach(response()),false)
})
