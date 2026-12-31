import test from 'node:test'
import assert from 'node:assert/strict'
import {createLicense,holdLicense,keepsBook,licenseOf,licenseSecret,statesStance} from '../../src/host/license.mjs'
import {cloudClient} from '../../src/host/cloud.mjs'

const secret='ta_lic_'+'a1B2'.repeat(10)

test('a licence is read from the environment, then from the row',()=>{
  assert.equal(licenseSecret({},{TRADINGAGENTS_LICENSE:' '+secret+' '}),secret)
  assert.equal(licenseSecret({license:secret},{}),secret)
  assert.equal(licenseSecret({license:'row'},{TRADINGAGENTS_LICENSE:'env'}),'env')
  assert.equal(licenseSecret({license:7},{TRADINGAGENTS_LICENSE:'  '}),'')
  assert.equal(licenseSecret(undefined,undefined),'')
})

test('a study states a direction only by the operator\'s switch or a granted licence',async()=>{
  let now=Date.parse('2026-12-21T02:00:00Z'), answer={granted:true}, asked=0
  const cloud={configured:()=>true,async license(key){asked++;assert.equal(key,secret);if(answer instanceof Error)throw answer;return answer}}
  const config={}, license=createLicense({cloud,secret,clock:()=>now})
  // Nothing is granted before the service has said so, and a row without a licence is as it was.
  assert.deepEqual([statesStance(config),statesStance({stance:true}),statesStance(undefined),license.status()],[false,true,false,{state:'unchecked'}])
  holdLicense(config,license)
  assert.equal(licenseOf(config),license)
  assert.equal(statesStance(config),false)
  assert.equal(await license.check(),true)
  assert.deepEqual([statesStance(config),license.status(),asked],[true,{state:'granted'},1])
  // The licence is beside the row, not on it: what DSH saves of the row has no stance in it.
  assert.deepEqual(JSON.parse(JSON.stringify(config)),{})
  // A fresh answer is not asked for again; a stale one is, and calls made together share one question.
  await license.check()
  assert.equal(asked,1)
  now+=10*60_000
  await Promise.all([license.check(),license.check()])
  assert.equal(asked,2)
  // A refusal takes effect at once, and says why.
  now+=10*60_000;answer={granted:false,code:'LICENSE_IN_USE'}
  assert.equal(await license.check(),false)
  assert.deepEqual([statesStance(config),license.status()],[false,{state:'refused',code:'LICENSE_IN_USE'}])
})

test('an outage keeps a grant for a while and grants nothing new; a licence stops at its end',async()=>{
  let now=Date.parse('2026-12-21T02:00:00Z'), answer={granted:true,expiresAt:'2026-12-21T12:00:00+08:00'}
  const cloud={configured:()=>true,async license(){if(answer instanceof Error)throw answer;return answer}}
  const license=createLicense({cloud,secret,clock:()=>now})
  assert.equal(await license.check(),true)
  assert.deepEqual(license.status(),{state:'granted',expiresAt:'2026-12-21T12:00:00+08:00'})
  // The service cannot be asked: the grant stands, and it is asked again a minute later, not ten.
  answer=Error('down');now+=10*60_000
  assert.equal(await license.check(),true)
  now+=59_000
  assert.equal(await license.check(),true)
  // Past its end the licence grants nothing, whatever was kept.
  now=Date.parse('2026-12-21T04:00:00Z')
  assert.deepEqual([license.granted(),license.status()],[false,{state:'refused',code:'LICENSE_EXPIRED'}])

  // One with no end, never confirmed during the outage: after the grace it is no longer granted.
  now=Date.parse('2026-12-22T02:00:00Z');answer={granted:true}
  const kept=createLicense({cloud,secret,clock:()=>now,graceMs:3600_000})
  await kept.check()
  answer=Error('down');now+=30*60_000
  assert.equal(await kept.check(),true)
  now+=31*60_000
  assert.deepEqual([await kept.check(),kept.status()],[false,{state:'unverified'}])
  // And one that was never granted is not granted by an outage.
  const never=createLicense({cloud,secret,clock:()=>now})
  assert.deepEqual([await never.check(),never.status()],[false,{state:'unverified'}])
})

test('a licence turns on only what it carries: one for the book states no direction',async()=>{
  let now=Date.parse('2026-12-21T02:00:00Z'), answer={granted:true,stance:false,book:true}
  const cloud={configured:()=>true,async license(){if(answer instanceof Error)throw answer;return answer}}
  const config={}, license=createLicense({cloud,secret,clock:()=>now})
  holdLicense(config,license)
  assert.deepEqual([keepsBook(config),keepsBook({book:true}),keepsBook(undefined)],[false,false,false])
  // Accepted, and the stance stays off: the check answers for the stance, as it always did.
  assert.equal(await license.check(),false)
  assert.deepEqual([statesStance(config),keepsBook(config),license.granted(),license.has('book'),license.status()],[false,true,false,true,{state:'granted',stance:false,book:true}])
  // The operator's switch is the stance's alone, and no row turns the book on.
  const row={stance:true,book:true}
  holdLicense(row,createLicense({cloud,secret:'',clock:()=>now}))
  assert.deepEqual([statesStance(row),keepsBook(row)],[true,false])
  // One that carries both, one from before there was a book, and an outage that keeps what was granted.
  now+=10*60_000;answer={granted:true,book:true}
  await license.check()
  assert.deepEqual([statesStance(config),keepsBook(config),license.status()],[true,true,{state:'granted',book:true}])
  now+=10*60_000;answer=Error('down')
  await license.check()
  assert.deepEqual([statesStance(config),keepsBook(config)],[true,true])
  now+=10*60_000;answer={granted:true}
  await license.check()
  assert.deepEqual([statesStance(config),keepsBook(config),license.status()],[true,false,{state:'granted'}])
  // Past its end it carries nothing.
  now+=10*60_000;answer={granted:true,book:true,expiresAt:new Date(now+60_000).toISOString()}
  await license.check()
  assert.equal(keepsBook(config),true)
  now+=60_000
  assert.deepEqual([keepsBook(config),statesStance(config)],[false,false])
})

test('what is not a licence is never sent, and no licence asks nothing',async()=>{
  let asked=0
  const cloud={configured:()=>true,async license(){asked++;return {granted:true}}}
  const none=createLicense({cloud,secret:''}), bad=createLicense({cloud,secret:'ta_live_'+'a'.repeat(32)})
  assert.deepEqual([none.present,await none.check(),none.status()],[false,false,{state:'none'}])
  assert.deepEqual([bad.present,await bad.check(),bad.status()],[true,false,{state:'refused',code:'LICENSE_INVALID'}])
  // With no service to ask, a well-formed licence stays unchecked.
  const offline=createLicense({cloud:{configured:()=>false},secret})
  assert.deepEqual([await offline.check(),offline.status()],[false,{state:'unchecked'}])
  assert.equal(asked,0)
})

test('the client presents a licence with its device and reads the service\'s answer',async()=>{
  const calls=[]
  let reply
  const fetch=async(url,options)=>{calls.push([url,options.method,options.headers,options.body,options.redirect]);if(reply instanceof Error)throw reply;return reply}
  const json=(status,body)=>({ok:status>=200&&status<300,status,headers:new Headers(),json:async()=>body})
  const client=cloudClient({url:'https://cloud.example',fetch,statsAllowed:false})
  reply=json(200,{code:0,data:{stance:true,expires_at:'2027-01-25T10:00:00+08:00'}})
  assert.deepEqual(await client.license(secret),{granted:true,expiresAt:'2027-01-25T10:00:00+08:00'})
  // The licence is sent to the service alone: a redirect is not followed.
  const [url,method,headers,body,redirect]=calls[0]
  assert.deepEqual([url,method,JSON.parse(body),'Authorization' in headers,/^[0-9a-f-]{36}$/.test(headers['X-TA-Device']),redirect],
    ['https://cloud.example/v1/license','POST',{license:secret},false,true,'error'])
  reply=json(200,{code:0,data:{stance:true,expires_at:null}})
  assert.deepEqual(await client.license(secret),{granted:true})
  // What a licence carries is read from the answer: the book without the stance is a licence, and turns no stance on.
  reply=json(200,{code:0,data:{stance:false,book:true,expires_at:null}})
  assert.deepEqual(await client.license(secret),{granted:true,stance:false,book:true})
  reply=json(200,{code:0,data:{stance:true,book:true,expires_at:'2027-01-25T10:00:00+08:00'}})
  assert.deepEqual(await client.license(secret),{granted:true,expiresAt:'2027-01-25T10:00:00+08:00',book:true})
  for(const code of ['LICENSE_INVALID','LICENSE_EXPIRED','LICENSE_IN_USE']){
    reply=json(code==='LICENSE_IN_USE'?409:403,{code,msg:'x'})
    assert.deepEqual(await client.license(secret),{granted:false,code})
  }
  // A service from before licences has no such path; anything else is the service not answering.
  reply=json(404,{code:'NOT_FOUND'})
  assert.deepEqual(await client.license(secret),{granted:false,code:'LICENSE_NOT_OFFERED'})
  // Only an answer that says so grants. One that does not, one whose end cannot be read (an end that is not known is not
  // "no end"), and a refusal named by a later service are all refusals, at once: none is taken for an outage.
  for(const data of [{},{stance:false},{stance:false,book:false},{book:'true'},{book:true,expires_at:'soon'},{stance:'true'},{stance:true,expires_at:1700000000},{stance:true,expires_at:'soon'},null]){
    reply=json(200,{code:0,data})
    assert.deepEqual(await client.license(secret),{granted:false,code:'LICENSE_NOT_GRANTED'})
  }
  reply=json(403,{code:'LICENSE_SUSPENDED'})
  assert.deepEqual(await client.license(secret),{granted:false,code:'LICENSE_SUSPENDED'})
  for(const failing of [json(503,{code:'UNAVAILABLE'}),json(429,{code:'RATE_LIMITED'}),json(403,{code:'LICENSE_<b>'}),json(200,null),Error('network')]){
    reply=failing
    await assert.rejects(client.license(secret),{code:'CLOUD_UNAVAILABLE'})
  }
  // Asking about a licence says nothing of the data service.
  assert.equal(client.status().state,'unused')
})

test('a signed-in installation presents its licence with its key, and without it when the key is refused',async()=>{
  const sent=[]
  const json=(status,body)=>({ok:status>=200&&status<300,status,headers:new Headers(),json:async()=>body})
  let refuseKey=false
  const fetch=async(_url,options)=>{
    sent.push(options.headers.Authorization)
    return refuseKey&&options.headers.Authorization?json(401,{code:'AUTH_FAILED'}):json(200,{code:0,data:{stance:true,expires_at:null}})
  }
  const client=cloudClient({url:'https://cloud.example',key:'ta_live_'+'k'.repeat(32),fetch,statsAllowed:false})
  assert.deepEqual(await client.license(secret),{granted:true})
  refuseKey=true
  assert.deepEqual(await client.license(secret),{granted:true})
  assert.deepEqual(sent,['Bearer ta_live_'+'k'.repeat(32),'Bearer ta_live_'+'k'.repeat(32),undefined])
  assert.equal(client.status().state,'unused')
})
