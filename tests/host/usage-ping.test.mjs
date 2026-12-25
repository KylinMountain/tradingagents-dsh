import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { chmod, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { cloudClient } from '../../src/host/cloud.mjs'
import { aboutHere, dailyPing, statsAllowed } from '../../src/host/usage-ping.mjs'

const about={version:'0.3.1',app:'desktop',os:'mac'}
async function service(t){
  const seen=[], state={status:200}
  const server=createServer(async(req,res)=>{
    let text='';for await(const chunk of req)text+=chunk
    seen.push({path:req.url,device:req.headers['x-ta-device'],stats:req.headers['x-ta-stats'],auth:req.headers.authorization,body:text&&JSON.parse(text)})
    res.writeHead(state.status,{'content-type':'application/json'});res.end(JSON.stringify({code:0,data:{fields:[],items:[]}}))
  })
  await new Promise(r=>server.listen(0,'127.0.0.1',r))
  t.after(()=>new Promise(r=>{server.close(r);server.closeAllConnections()}))
  const directory=await mkdtemp(join(tmpdir(),'ta-ping-'))
  t.after(()=>rm(directory,{recursive:true,force:true}))
  return {seen,state,directory,url:'http://127.0.0.1:'+server.address().port}
}

test('one ping a day says the version, the app and the system, and nothing of the owner',async t=>{
  const {seen,state,...at}=await service(t)
  let now=Date.parse('2026-12-25T15:00:00Z') // 23:00 in Shanghai
  const client=()=>cloudClient({...at,key:'sk-test-0123456789abcdef',clock:()=>now})
  const first=client()
  state.status=503
  await first.ping(about)
  state.status=200
  await first.ping(about);await first.ping(about)
  await client().ping(about) // a restart the same day
  assert.equal(seen.length,2,'tried again after a failure, then quiet for the day')
  assert.deepEqual({...seen[1],device:undefined},{path:'/v1/ping',device:undefined,stats:undefined,auth:undefined,body:about})
  assert.equal(first.status().state,'unused','a ping says nothing about the data service')
  now+=2*3_600_000
  await first.ping(about)
  assert.equal(seen.length,3)
  assert.equal(new Set(seen.map(r=>r.device)).size,1)
})

test('calls made together on first use share one device id',async t=>{
  const {seen,...at}=await service(t)
  const client=cloudClient(at)
  await Promise.all([client.ping(about),client.get('/v1/indices',{}),client.get('/v1/market',{})])
  assert.equal(new Set(seen.map(r=>r.device)).size,1)
})

test('off by the operator or DO_NOT_TRACK: no ping at all, and requests say so',async t=>{
  assert.deepEqual([statsAllowed({},{}),statsAllowed(undefined,{DO_NOT_TRACK:'0'}),statsAllowed({usageStats:false},{}),statsAllowed({},{DO_NOT_TRACK:'1'})],[true,true,false,false])
  const {seen,...at}=await service(t)
  const client=cloudClient({...at,statsAllowed:false})
  await client.ping(about)
  assert.equal(seen.length,0)
  await client.get('/v1/indices',{})
  assert.equal(seen[0].stats,'off')
})

test('without a kept device id nothing is said: each start would look like a new installation',async t=>{
  const {seen,directory,url}=await service(t)
  await cloudClient({url}).ping(about)
  await chmod(directory,0o500)
  await cloudClient({url,directory}).ping(about)
  await chmod(directory,0o700)
  assert.equal(seen.length,0)
})

test('what is said about this place',()=>{
  const electron={electron:'40.0.0'}
  const app=(versions,file)=>aboutHere({versions,argv:['x',file],platform:'win32'})
  assert.equal(app(electron,'/A/dsh-desktop-host/lib/index.js').app,'desktop')
  assert.equal(app(electron,'C:\\A\\dsh-desktop-host\\lib\\cli.js').app,'web')
  assert.equal(app({},'/usr/lib/dsh/index.js').app,'web')
  assert.equal(app({},'').os,'windows')
  assert.equal(aboutHere({platform:'sunos'}).os,'other')
  assert.match(aboutHere().version,/^\d+\.\d+\.\d+/)
})

test('a failing ping disturbs nobody, and a stopped plugin stops pinging',async()=>{
  let calls=0
  const stop=dailyPing({async ping(){calls++;throw Error('offline')}},{about,first:1,every:5})
  await new Promise(r=>setTimeout(r,40))
  assert.ok(calls>=2)
  stop()
  const then=calls
  await new Promise(r=>setTimeout(r,20))
  assert.equal(calls,then)
})
