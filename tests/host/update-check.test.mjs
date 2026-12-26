import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import test from 'node:test'
import { createDataStore, mountResearchRoute } from '../../src/host/research-host.mjs'
import { compareVersions, createUpdateCheck, installableAfterMs, packageName, parseVersion, registries, runningVersion, updateAllowed, watchUpdates } from '../../src/host/update-check.mjs'

const hour=3_600_000, start=Date.parse('2026-12-26T02:00:00Z')
const mirror='https://registry.npmmirror.com', official='https://registry.npmjs.org'
const iso=ms=>new Date(ms).toISOString()
/** A registry's document of the package: the latest version and when each was published. */
const doc=(latest,time={},withdrawn=[])=>({name:packageName,'dist-tags':{latest},time:{created:'2026-01-01T00:00:00.000Z',...time},
  versions:Object.fromEntries([latest,...Object.keys(time)].filter(name=>!withdrawn.includes(name)).map(name=>[name,{}]))})
/** Registries by address: a document to answer with, a status, or an error to fail with. Every request is kept. */
function net(answers){
  const asked=[]
  const fetch=async(url,options)=>{
    asked.push({url,options})
    const answer=answers[new URL(url).origin]
    if(answer instanceof Error)throw answer
    if(typeof answer==='number')return new Response('{}',{status:answer})
    return new Response(typeof answer==='string'?answer:JSON.stringify(answer))
  }
  return {asked,fetch,origins:()=>asked.map(({url})=>new URL(url).origin)}
}

test('versions are ordered as semver orders them, a suffix before the version it leads to',()=>{
  const ordered=['0.2.1-pr19.3','0.2.1','0.3.0','0.3.1','0.4.0-alpha','0.4.0-alpha.1','0.4.0-alpha.beta','0.4.0-pr21.2','0.4.0-pr21.10','0.4.0-rc.1','0.4.0','0.10.0','1.0.0-0','1.0.0-1','1.0.0-a','1.0.0']
  for(let i=0;i<ordered.length;i++)for(let j=0;j<ordered.length;j++)
    assert.equal(compareVersions(ordered[i],ordered[j]),Math.sign(i-j),ordered[i]+' against '+ordered[j])
  assert.deepEqual(parseVersion('0.4.0-pr21.2'),{core:[0,4,0],pre:['pr21','2']})
  // Neither is a version: there is no order to give.
  assert.deepEqual([compareVersions('0.3.1','latest'),compareVersions(undefined,'0.3.1'),compareVersions('1.0','1.0.0')],[undefined,undefined,undefined])
})

test('only a plain version is read as one',()=>{
  for(const text of ['0.3.1','10.20.30','1.0.0-rc.1','1.0.0-x-y.0'])assert.ok(parseVersion(text),text)
  for(const text of ['','1','1.2','1.2.3.4','v1.2.3','01.2.3','1.2.3-','1.2.3-01','1.2.3-a..b','1.2.3+build','1.2.3 ','1.2.3\n',' 1.2.3',
    '1.2.3<script>alert(1)</script>','1.2.3-<b>','0.4.0（点这里）','１.２.３','1.2.3-'+'a'.repeat(80),'9999999999.0.0','latest',
    null,undefined,123,['1.2.3'],{version:'1.2.3'}])assert.equal(parseVersion(text),undefined,String(text))
})

test('a newer version is named once it is a day old, and the request says nothing of the installation',async()=>{
  let now=start
  const {asked,fetch}=net({[mirror]:doc('0.4.0',{'0.3.1':iso(start-30*24*hour),'0.4.0':iso(start-25*hour)})})
  const update=createUpdateCheck({current:'0.3.1',fetch,clock:()=>now})
  assert.equal(update.enabled,true)
  assert.deepEqual(update.status(),{current:'0.3.1'},'nothing is known before a registry was asked')
  assert.deepEqual(await update.check(),{current:'0.3.1',latest:'0.4.0'})
  assert.equal(asked.length,1)
  const [{url,options}]=asked
  assert.equal(url,'https://registry.npmmirror.com/tradingagents-dsh')
  assert.equal(options.redirect,'error')
  assert.ok(options.signal instanceof AbortSignal)
  assert.deepEqual(Object.keys(options).sort(),['headers','redirect','signal'],'a plain GET with no body')
  assert.deepEqual(options.headers,{accept:'application/json','user-agent':'node'})
  // One answer serves for an hour, and calls made together share one question.
  now+=hour-1
  await update.check()
  assert.equal(asked.length,1)
  now+=1
  await Promise.all([update.check(),update.check()])
  assert.equal(asked.length,2)
})

test('the mirror is asked first and its answer stands; the official registry is asked only when the mirror cannot be read',async()=>{
  const aged={'0.3.1':iso(start-9*24*hour),'0.4.0':iso(start-2*24*hour)}
  assert.deepEqual(registries,[mirror,official])
  // The mirror still names the version before: that is what an owner would get, so the official registry's newer one is not asked for.
  const behind=net({[mirror]:doc('0.3.1',aged),[official]:doc('0.4.0',aged)})
  assert.deepEqual(await createUpdateCheck({current:'0.3.1',fetch:behind.fetch,clock:()=>start}).check(),{current:'0.3.1'})
  assert.deepEqual(behind.origins(),[mirror])
  // A mirror that is down, refuses, redirects (fetch fails on redirect: 'error'), or answers with something else, is no answer.
  for(const failure of [Error('offline'),503,404,'<html>blocked</html>','null','[]',{name:packageName},doc('latest',aged),doc('0.4.0<img>',aged),{'dist-tags':{latest:7}}]){
    const down=net({[mirror]:failure,[official]:doc('0.4.0',aged)})
    assert.deepEqual(await createUpdateCheck({current:'0.3.1',fetch:down.fetch,clock:()=>start}).check(),{current:'0.3.1',latest:'0.4.0'},JSON.stringify(failure))
    assert.deepEqual(down.origins(),[mirror,official])
  }
})

test('nothing is said of a version that is the same, older, or only a build of this one',async()=>{
  const aged=version=>doc(version,{[version]:iso(start-9*24*hour)})
  for(const [current,latest] of [['0.3.1','0.3.1'],['0.4.0','0.3.1'],['0.4.0-pr21.2','0.3.1'],['0.4.0','0.4.0-rc.1']]){
    const {fetch}=net({[mirror]:aged(latest)})
    assert.deepEqual(await createUpdateCheck({current,fetch,clock:()=>start}).check(),{current},current+' with '+latest)
  }
  // A local build of an earlier version is behind the published one, and one that leads to the published version is behind it too.
  for(const [current,latest] of [['0.2.1-pr19.3','0.3.1'],['0.4.0-pr21.2','0.4.0']]){
    const {fetch}=net({[mirror]:aged(latest)})
    assert.deepEqual(await createUpdateCheck({current,fetch,clock:()=>start}).check(),{current,latest})
  }
})

test('a version under a day old is not named yet, and is named when it has aged without asking again',async()=>{
  let now=start
  const {asked,fetch}=net({[mirror]:doc('0.4.0',{'0.4.0':iso(start-8*hour)})})
  const update=createUpdateCheck({current:'0.3.1',fetch,clock:()=>now})
  assert.equal(installableAfterMs,24*hour)
  assert.deepEqual(await update.check(),{current:'0.3.1'})
  now=start+16*hour-1
  assert.deepEqual(update.status(),{current:'0.3.1'})
  now=start+16*hour
  assert.deepEqual(update.status(),{current:'0.3.1',latest:'0.4.0'})
  assert.equal(asked.length,1)
  // The age asked for is the caller's to set.
  const sooner=createUpdateCheck({current:'0.3.1',fetch,clock:()=>start,minAgeMs:8*hour})
  assert.deepEqual(await sooner.check(),{current:'0.3.1',latest:'0.4.0'})
})

test('a version whose publish time is missing, unreadable or ahead of the clock is not named, and is asked about again in an hour',async()=>{
  for(const time of [{},{'0.4.0':'yesterday'},{'0.4.0':1766714400000},{'0.4.0':null},{'0.4.0':iso(start+hour)},{'0.4.1':iso(start-9*24*hour)}]){
    let now=start
    const answers={[mirror]:doc('0.4.0',time),[official]:doc('0.4.0',{'0.4.0':iso(start-9*24*hour)})}
    const {asked,fetch,origins}=net(answers)
    const update=createUpdateCheck({current:'0.3.1',fetch,clock:()=>now})
    assert.deepEqual(await update.check(),{current:'0.3.1'},JSON.stringify(time))
    assert.deepEqual(origins(),[mirror],'the mirror answered: the official registry is not asked instead')
    now+=10*24*hour-hour
    assert.deepEqual(update.status(),{current:'0.3.1'},'it never ages into a notice')
    now=start+hour-1
    await update.check()
    assert.equal(asked.length,1)
    now=start+hour
    answers[mirror]=doc('0.4.0',{'0.4.0':iso(start-25*hour)})
    assert.deepEqual(await update.check(),{current:'0.3.1',latest:'0.4.0'})
  }
  // A document with no time at all, and a time a few minutes ahead of this computer's clock.
  const bare=net({[mirror]:{'dist-tags':{latest:'0.4.0'}}})
  assert.deepEqual(await createUpdateCheck({current:'0.3.1',fetch:bare.fetch,clock:()=>start}).check(),{current:'0.3.1'})
  // A time two minutes ahead is this computer's clock running slow: the version is kept and named once the clock reaches it.
  let now=start
  const ahead=net({[mirror]:doc('0.4.0',{'0.4.0':iso(start+2*60_000)})})
  const update=createUpdateCheck({current:'0.3.1',fetch:ahead.fetch,clock:()=>now,minAgeMs:0})
  assert.deepEqual(await update.check(),{current:'0.3.1'},'not out yet by this clock')
  now=start+2*60_000
  assert.deepEqual(update.status(),{current:'0.3.1',latest:'0.4.0'})
  assert.equal(ahead.asked.length,1)
  // Six minutes ahead is not a clock running slow: the version is dropped, and time alone does not bring it back.
  const far=net({[mirror]:doc('0.4.0',{'0.4.0':iso(start+6*60_000)})})
  const wary=createUpdateCheck({current:'0.3.1',fetch:far.fetch,clock:()=>now,minAgeMs:0})
  now=start
  await wary.check()
  now=start+30*60_000
  assert.deepEqual(wary.status(),{current:'0.3.1'})
})

test('while the latest version is too young, the newest release old enough to install is the one named',async()=>{
  let now=start
  const time={'0.3.1':iso(start-30*24*hour),'0.3.2':iso(start-20*24*hour),'0.4.0':iso(start-10*24*hour),'0.4.1-rc.1':iso(start-5*24*hour),
    '0.4.1':iso(start-2*hour),'0.3.9':iso(start-3*24*hour),'0.9.0':iso(start-9*24*hour)}
  // 0.3.9 was withdrawn, 0.4.1-rc.1 is a test build, and 0.9.0 is above what the registry calls the latest.
  const {asked,fetch}=net({[mirror]:doc('0.4.1',time,['0.3.9'])})
  const update=createUpdateCheck({current:'0.3.1',fetch,clock:()=>now})
  assert.deepEqual(await update.check(),{current:'0.3.1',latest:'0.4.0'},'the installer still gives 0.4.0')
  now=start+22*hour-1
  assert.deepEqual(update.status(),{current:'0.3.1',latest:'0.4.0'})
  now=start+22*hour
  assert.deepEqual(update.status(),{current:'0.3.1',latest:'0.4.1'},'named when it has aged')
  // Someone already on the release before the young one hears nothing until then.
  const current=createUpdateCheck({current:'0.4.0',fetch,clock:()=>start})
  assert.deepEqual(await current.check(),{current:'0.4.0'})
  assert.equal(asked.length,2)
})

test('the hour is counted from the asking, and an answer that is refused is not left unread',async()=>{
  let now=start, asked=0, cancelled=0
  const slow=async()=>{
    asked++
    now+=2_000
    return new Response(JSON.stringify(doc('0.4.0',{'0.4.0':iso(start-2*24*hour)})))
  }
  const update=createUpdateCheck({current:'0.3.1',fetch:slow,clock:()=>now})
  await update.check()
  now=start+hour-1
  await update.check()
  assert.equal(asked,1)
  now=start+hour
  await update.check()
  assert.equal(asked,2,'a slow answer does not push the next asking past its hour')
  const refused=async()=>new Response(new ReadableStream({cancel(){cancelled++}}),{status:503})
  assert.deepEqual(await createUpdateCheck({current:'0.3.1',fetch:refused,clock:()=>start}).check(),{current:'0.3.1'})
  assert.equal(cancelled,2,'both registries answered 503, and both answers were let go')
})

test('when no registry can be read nothing changes, and they are asked again an hour later',async()=>{
  let now=start
  const answers={[mirror]:doc('0.4.0',{'0.4.0':iso(start-2*24*hour)}),[official]:Error('offline')}
  const {asked,fetch}=net(answers)
  const update=createUpdateCheck({current:'0.3.1',fetch,clock:()=>now})
  await update.check()
  answers[mirror]=Error('offline')
  now+=24*hour
  assert.deepEqual(await update.check(),{current:'0.3.1',latest:'0.4.0'},'what was known stands, and nothing is thrown')
  assert.equal(asked.length,3)
  now+=hour-1
  await update.check()
  assert.equal(asked.length,3)
  now+=1
  answers[mirror]=doc('0.4.1',{'0.4.1':iso(start-2*24*hour)})
  assert.deepEqual(await update.check(),{current:'0.3.1',latest:'0.4.1'})
  assert.equal(asked.length,4)
  // A fetch that throws at once, not a rejected promise, is a failure like any other.
  const broken=createUpdateCheck({current:'0.3.1',fetch(){throw Error('no network')},clock:()=>now})
  assert.deepEqual(await broken.check(),{current:'0.3.1'})
})

test('turned off, or with no version known, nothing is asked',async()=>{
  assert.deepEqual([updateAllowed({}),updateAllowed(undefined),updateAllowed({updateCheck:true}),updateAllowed({updateCheck:'no'}),updateAllowed({updateCheck:false})],[true,true,true,true,false])
  const {asked,fetch}=net({[mirror]:doc('9.0.0',{'9.0.0':iso(start-9*24*hour)})})
  const off=createUpdateCheck({current:'0.3.1',enabled:false,fetch,clock:()=>start})
  assert.equal(off.enabled,false)
  assert.deepEqual(await off.check(),{current:'0.3.1',off:true})
  for(const current of [null,'','dev','0.3','0.3.1 (local)']){
    const unknown=createUpdateCheck({current,fetch,clock:()=>start})
    assert.equal(unknown.enabled,false)
    assert.equal(await unknown.check(),undefined)
    assert.equal(unknown.status(),undefined)
  }
  assert.equal(createUpdateCheck({current:'0.3.1',fetch:null}).enabled,false)
  assert.equal(asked.length,0)
  assert.match(runningVersion(),/^\d+\.\d+\.\d+/)
  // Left unsaid, the version is the one the usage ping reports.
  assert.equal(createUpdateCheck({fetch}).status().current,runningVersion())
})

test('over the wire: only the package is named, a redirect is not followed, and an endless document is dropped',async t=>{
  const seen=[]
  const server=createServer((req,res)=>{
    seen.push({method:req.method,url:req.url,headers:req.headers})
    if(req.url.startsWith('/moved/')){res.writeHead(302,{location:'/'+packageName});return res.end()}
    if(req.url.startsWith('/huge/')){res.writeHead(200,{'content-type':'application/json'});return res.end('{"pad":"'+'x'.repeat(5_000_000)+'","dist-tags":{"latest":"9.0.0"},"time":{"9.0.0":"2020-01-01T00:00:00Z"}}')}
    res.writeHead(200,{'content-type':'application/json'})
    res.end(JSON.stringify(doc('0.4.0',{'0.4.0':iso(Date.now()-2*24*hour)})))
  })
  await new Promise(r=>server.listen(0,'127.0.0.1',r))
  t.after(()=>new Promise(r=>{server.close(r);server.closeAllConnections()}))
  const base='http://127.0.0.1:'+server.address().port
  assert.deepEqual(await createUpdateCheck({current:'0.3.1',sources:[base+'/moved',base+'/huge']}).check(),{current:'0.3.1'})
  assert.deepEqual(seen.map(r=>r.url),['/moved/'+packageName,'/huge/'+packageName])
  assert.deepEqual(await createUpdateCheck({current:'0.3.1',sources:[base]}).check(),{current:'0.3.1',latest:'0.4.0'})
  const {method,url,headers}=seen.at(-1)
  assert.deepEqual([method,url,headers['user-agent'],headers.accept],['GET','/'+packageName,'node','application/json'])
  for(const name of Object.keys(headers))assert.doesNotMatch(name,/^(?:x-ta-|authorization|cookie|referer|origin)/,name)
})

test('the panel reads the version through the data view and through its own answer, and neither waits for a registry',async()=>{
  let release
  const {asked,fetch}=net({[mirror]:doc('0.4.0',{'0.4.0':iso(start-2*24*hour)})})
  const slow=async(...args)=>{await new Promise(r=>{release=r});return fetch(...args)}
  const update=createUpdateCheck({current:'0.3.1',fetch:slow,clock:()=>start})
  const data=createDataStore({},undefined,{update})
  assert.deepEqual((await data.view()).update,{current:'0.3.1'})
  assert.deepEqual(data.update(),{current:'0.3.1'})
  release();await update.check()
  assert.equal(asked.length,1,'opening the page asked once')
  assert.deepEqual((await data.view()).update,{current:'0.3.1',latest:'0.4.0'})
  // A Host that does not know its version, or has no check, says nothing of versions.
  assert.equal(Object.hasOwn(await createDataStore({}).view(),'update'),false)
  assert.equal(createDataStore({}).update(),null)
  assert.equal(Object.hasOwn(await createDataStore({},undefined,{update:createUpdateCheck({current:'dev',fetch})}).view(),'update'),false)

  const routes=[]
  mountResearchRoute({webServer:{register(route){routes.push(route);return ()=>{}}}},{},undefined,undefined,undefined,undefined,update)
  const route=routes.find(r=>r.path==='/api/tradingagents/data')
  const get=async(url,kind='owner')=>{
    const res={writeHead(status){this.status=status},end(body){this.body=JSON.parse(body)}}
    await route.handler({method:'GET',url},res,{principal:{kind}})
    return res
  }
  assert.deepEqual((await get('/api/tradingagents/data?update=1')).body,{ok:true,update:{current:'0.3.1',latest:'0.4.0'}})
  assert.equal((await get('/api/tradingagents/data?update=1','guest')).status,403)
})

test('a failing check disturbs nobody, and a stopped plugin stops looking',async()=>{
  let calls=0
  const stop=watchUpdates({async check(){calls++;throw Error('offline')}},{first:1,every:5})
  await new Promise(r=>setTimeout(r,40))
  assert.ok(calls>=2)
  stop()
  const then=calls
  await new Promise(r=>setTimeout(r,20))
  assert.equal(calls,then)
})
