import assert from 'node:assert/strict'
import test from 'node:test'
import {DataRefusal,parseDataView,parseUpdate} from '../../src/ui/data-api.ts'
import {createUpdateClient,updateSteps} from '../../src/ui/update-api.ts'

const json=(value:unknown,status=200)=>new Response(JSON.stringify(value),{status})

test('what the Host says of versions is read only as versions',()=>{
  assert.deepEqual(parseUpdate({current:'0.3.1',latest:'0.4.0',registry:'https://example.com',secret:'x'}),{current:'0.3.1',latest:'0.4.0'})
  assert.deepEqual(parseUpdate({current:'0.2.1-pr19.3',latest:'0.3.1'}),{current:'0.2.1-pr19.3',latest:'0.3.1'})
  assert.deepEqual(parseUpdate({current:'0.3.1'}),{current:'0.3.1'})
  assert.deepEqual(parseUpdate({current:'0.3.1',off:true,latest:'0.3.1'}),{current:'0.3.1',off:true},'the same version is not a newer one')
  assert.deepEqual(parseUpdate({current:'0.3.1',off:'yes'}),{current:'0.3.1'})
  // A newer version that does not read as one is left out; the rest is kept.
  for(const latest of ['<img src=x onerror=alert(1)>','0.4.0<b>','0.4.0 点这里 http://example.com','v0.4.0','0.4','latest','0.4.0\n','0.4.0-','1.0.0-'+'a'.repeat(80),'',null,4,['0.4.0'],{version:'0.4.0'}])
    assert.deepEqual(parseUpdate({current:'0.3.1',latest}),{current:'0.3.1'},String(latest))
  // Without the version that runs there is nothing to compare with, and nothing is said.
  for(const raw of [null,undefined,'0.3.1',[],{},{latest:'0.4.0'},{current:'<b>',latest:'0.4.0'},{current:3,latest:'0.4.0'}])
    assert.equal(parseUpdate(raw),undefined,JSON.stringify(raw))
})

test('the settings page reads the version with the rest of the data view',()=>{
  const base={ok:true,configured:true}
  assert.equal(Object.hasOwn(parseDataView(base),'update'),false)
  assert.deepEqual(parseDataView({...base,update:{current:'0.3.1',latest:'0.4.0'}}).update,{current:'0.3.1',latest:'0.4.0'})
  assert.equal(Object.hasOwn(parseDataView({...base,update:{latest:'0.4.0'}}),'update'),false)
})

test('the notice is read from the Host by its own request',async()=>{
  const requests:{url:unknown;options:RequestInit|undefined}[]=[]
  const client=createUpdateClient((async(url:unknown,options?:RequestInit)=>{requests.push({url,options});return json({ok:true,update:{current:'0.3.1',latest:'0.4.0<i>'}})}) as typeof fetch)
  assert.deepEqual(await client.read(),{current:'0.3.1'})
  assert.equal(requests[0].url,'/api/tradingagents/data?update=1')
  assert.equal(requests[0].options?.credentials,'same-origin')
  assert.equal(requests[0].options?.method,undefined)
  const answer=(value:unknown,status=200)=>createUpdateClient((async()=>json(value,status)) as typeof fetch).read()
  assert.deepEqual(await answer({ok:true,update:{current:'0.3.1',latest:'0.4.0'}}),{current:'0.3.1',latest:'0.4.0'})
  // A Host that does not know its version says null.
  assert.equal(await answer({ok:true,update:null}),undefined)
  await assert.rejects(answer({ok:false},403),DataRefusal)
  // A Host from before it looked for newer versions refuses the request.
  await assert.rejects(answer({ok:false,code:'MARKET_INVALID_INPUT'},422),/读不到版本信息/)
  await assert.rejects(createUpdateClient((async()=>new Response('<html>')) as typeof fetch).read(),/读不到版本信息/)
})

test('the steps to update are the README\'s',async()=>{
  const {readFile}=await import('node:fs/promises')
  assert.match(updateSteps,/移除本插件.*添加插件.*tradingagents-dsh.*安装.*立即启用.*已有研究不会丢/)
  assert.match(await readFile(new URL('../../README.md',import.meta.url),'utf8'),/更新时移除再添加，已有研究不会丢/)
})
