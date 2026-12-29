import assert from 'node:assert/strict'
import test from 'node:test'
import {parseSeatUpdate,readSeatStream,seatLine,steadySeat,type SeatLive} from '../../src/ui/seat-stream.ts'

const seat=(role:string,text:string,phase:SeatLive['phase']='writing'):SeatLive=>({runId:'ta-0123',role,phase,text})

test('a snapshot of working seats is read whole; anything of another shape is left out',()=>{
  assert.deepEqual(parseSeatUpdate('{"seats":[]}'),[])
  assert.deepEqual(parseSeatUpdate(JSON.stringify({seats:[seat('bull_researcher','支持的证据'),
    {runId:'ta-0123',role:'bear_researcher',phase:'shouting',text:'x'},{runId:'../x',role:'bear_researcher',phase:'writing',text:'x'},
    {runId:'ta-0123',role:'bear_researcher',phase:'thinking',text:'   '},null,seat('news_analyst','先看公告','thinking')]})),
    [seat('bull_researcher','支持的证据'),seat('news_analyst','先看公告','thinking')])
  // A seat may have said nothing yet, but then it says since when.
  const since='2026-12-29T10:57:57.920Z', quiet={runId:'ta-0123',role:'desk_analyst',phase:'waiting',text:'',since}
  assert.deepEqual(parseSeatUpdate(JSON.stringify({seats:[quiet,{...quiet,phase:'held'},{...quiet,since:'soon'},{...quiet,text:'x'},{...quiet,since:undefined}]})),
    [quiet,{...quiet,phase:'held'}])
  for(const bad of ['','{}','[]','{"seats":{}}','{"requestId":"abcdefghijkl","text":"reply"}','not json'])assert.equal(parseSeatUpdate(bad),null)
})

test('the seat stream hands on each snapshot and nothing that is not one',async()=>{
  const body=[{seats:[seat('bull_researcher','一')]},{requestId:'abcdefghijkl',text:'x'},{seats:[]}]
    .map(value=>'data: '+JSON.stringify(value)+'\n\n').join('')
  const got:(readonly SeatLive[])[]=[]
  let asked=''
  const end=await readSeatStream(async url=>{
    asked=String(url)
    return new Response(body,{headers:{'Content-Type':'text/event-stream; charset=utf-8'}})
  },seats=>got.push(seats),new AbortController().signal)
  assert.equal(asked,'/api/tradingagents/research/seat-stream')
  assert.equal(end,'closed')
  assert.deepEqual(got,[[seat('bull_researcher','一')],[]])
  assert.equal(await readSeatStream(async()=>new Response('{}',{status:403}),()=>{},new AbortController().signal),'denied')
})

test('a card shows the end of what its seat is writing, on one line',()=>{
  assert.equal(seatLine('营收同比\n+56%'),'营收同比 +56%')
  assert.equal(seatLine('一'.repeat(50),10),'…'+'一'.repeat(10))
})

test('the one-seat view stays on a seat while it writes and moves on once it has gone quiet',()=>{
  const bull=seat('bull_researcher','甲'),bear=seat('bear_researcher','乙')
  assert.equal(steadySeat([],undefined,0),undefined)
  assert.equal(steadySeat([bear,bull],undefined,0),bear)
  const shown={key:'ta-0123/bull_researcher',text:'甲',since:1000}
  // Another seat spoke last, but the one shown switched in a moment ago: stay.
  assert.equal(steadySeat([bear,bull],shown,2000),bull)
  // Long after the switch it stays only while its text keeps changing.
  assert.equal(steadySeat([bear,seat('bull_researcher','甲乙')],shown,9000)?.text,'甲乙')
  assert.equal(steadySeat([bear,bull],shown,9000),bear)
  // The seat shown handed in: the next one takes its place at once.
  assert.equal(steadySeat([bear],shown,1100),bear)
})
