import assert from 'node:assert/strict'
import test from 'node:test'
import { setTimeout as wait } from 'node:timers/promises'
import * as domain from '../../src/research/run-products.mts'
import { createFullFlowSeats } from '../../src/host/full-flow-seats.mjs'
import { createLicense, holdLicense } from '../../src/host/license.mjs'
import { mountResearchRoute } from '../../src/host/research-host.mjs'
import { defaultPresets, extraPresets, fakePresets } from './fake-presets.mjs'

const context=registry=>({
  get:name=>name==='agentPresets'?registry:undefined,
  inject(names,run){assert.deepEqual(names,['agentPresets']);run()},
  webServer:{register:()=>()=>{}},
})

test('the presets of the full flow are there only while the installation may use it',async()=>{
  const plain=fakePresets()
  const stop=mountResearchRoute(context(plain),{},domain)
  await wait(5)
  assert.deepEqual(plain.ids(),defaultPresets)
  stop()

  const operator=fakePresets()
  const stopOperator=mountResearchRoute(context(operator),{stance:true},domain)
  await wait(5)
  assert.deepEqual(operator.ids(),[...defaultPresets,...extraPresets])
  // Gone with the plugin, as its own rows are.
  stopOperator()
  await wait(5)
  assert.deepEqual(operator.ids(),defaultPresets)
})

test('a licence brings them once the service has granted it, and a refused one does not',async()=>{
  for(const granted of [true,false]){
    const registry=fakePresets(), config={}
    let answer
    const cloud={configured:()=>true,license:()=>new Promise(resolve=>{answer=resolve})}
    holdLicense(config,createLicense({cloud,secret:'ta_lic_'+'a1B2'.repeat(10)}))
    const stop=mountResearchRoute(context(registry),config,domain)
    await wait(5)
    assert.deepEqual(registry.ids(),defaultPresets)
    answer(granted?{granted}:{granted,code:'LICENSE_EXPIRED'})
    await wait(5)
    assert.deepEqual(registry.ids(),granted?[...defaultPresets,...extraPresets]:defaultPresets)
    stop()
  }
})

test('what DSH already has is left alone, and what it has lost is registered again',async()=>{
  // As an update is taken in: the rows of the version before are still there for a moment, then go.
  const registry=fakePresets([...defaultPresets,'ta-trader'])
  const seats=createFullFlowSeats(context(registry),domain.fullFlowPresets)
  await Promise.all([seats.ensure(),seats.ensure()])
  assert.deepEqual(registry.ids().toSorted(),[...defaultPresets,...extraPresets].toSorted())
  registry.known.delete('ta-trader')
  await seats.ensure()
  assert.ok(registry.ids().includes('ta-trader'))
  assert.deepEqual([seats.has('trader'),seats.has('risk_judge'),seats.has('reviewer'),seats.has('desk_analyst')],[true,true,false,false])
  await seats.dispose()
  assert.deepEqual(registry.ids(),defaultPresets)
  // Once it has let go it registers nothing more.
  await seats.ensure()
  assert.deepEqual(registry.ids(),defaultPresets)
})

test('a registry that refuses or is not there costs nothing but the presets',async()=>{
  await createFullFlowSeats(context(undefined),domain.fullFlowPresets).ensure()
  await createFullFlowSeats({},domain.fullFlowPresets).ensure()
  const registry=fakePresets(), register=registry.register
  registry.register=async preset=>{if(preset.id==='ta-trader')throw Error('refused');return register(preset)}
  await createFullFlowSeats(context(registry),domain.fullFlowPresets).ensure()
  assert.deepEqual(registry.ids(),[...defaultPresets,...extraPresets.filter(id=>id!=='ta-trader')])
})
