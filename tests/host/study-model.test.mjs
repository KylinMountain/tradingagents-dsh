import assert from 'node:assert/strict'
import {mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import test from 'node:test'
import {createDataStore} from '../../src/host/research-host.mjs'
import {levelFor,studyModels} from '../../src/host/study-model.mjs'

const catalog={near:[{id:'small',name:'Small'},{id:'large',name:'Large'}],far:[{id:'other',name:'Other'}]}
const levels={small:['off','low','high'],large:['low','high']}
const dsh=(over={})=>({
  agentDefaultModel:{currentSelection:()=>({provider:'near',model:'small'})},
  llm:{listProviders:()=>[{id:'near',name:'Near'},{id:'far',name:'Far'}],listModels:async p=>catalog[p],
    resolveModelInfo:async(_,model)=>levels[model]?{reasoning:{efforts:levels[model].map(id=>({id,name:id}))}}:{},...over}})
async function store(t,ctx=dsh(),options){
  const dir=await mkdtemp(join(tmpdir(),'ta-model-'))
  t.after(()=>rm(dir,{recursive:true,force:true}))
  return createDataStore({receiptDirectory:dir},undefined,{models:studyModels(ctx,options)})
}

test('studies follow DSH until the owner chooses a model, and again once the choice is undone',async t=>{
  const data=await store(t)
  const {model}=await data.view()
  assert.deepEqual(model,{current:{provider:'near',model:'small'},chosen:null,
    providers:[{id:'near',name:'Near',models:catalog.near},{id:'far',name:'Far',models:catalog.far}],efforts:['off','low','high'],effort:'auto',seats:{}})
  assert.equal(await data.studyModel(),undefined)
  const chosen={provider:'far',model:'other'}
  const after=await data.change({action:'model',model:chosen})
  // The levels are those of the model a study would now use: DSH knows of none for this one.
  assert.deepEqual([after.ok,after.model.chosen,after.model.efforts],[true,chosen,[]])
  assert.deepEqual(await data.studyModel(),chosen)
  assert.equal((await data.change({action:'model',model:null})).model.chosen,null)
  assert.equal(await data.studyModel(),undefined)
})
test('only a model DSH has and a level that model offers are kept',async t=>{
  const data=await store(t)
  for(const model of [{provider:'near',model:'gone'},{provider:'nowhere',model:'small'},{provider:'near'},{provider:'near',model:'small',key:'x'},'small',undefined,1])
    assert.equal((await data.change({action:'model',model})).ok,false)
  for(const effort of ['max','',null,'OFF '])assert.equal((await data.change({action:'effort',effort})).code,'INVALID_EFFORT')
  assert.equal((await data.change({action:'effort',effort:'high'})).model.effort,'high')
  assert.deepEqual(await data.studyEfforts(),{all:'high'})
  assert.equal((await data.change({action:'effort',effort:'auto'})).model.effort,'auto')
  assert.equal(await data.studyEfforts(),undefined)
})
test('a chosen model DSH no longer has is said to be missing; one whose provider could not be read is not',async t=>{
  const ctx=dsh(), data=await store(t,ctx), chosen={provider:'far',model:'other'}
  await data.change({action:'model',model:chosen})
  ctx.llm.listModels=async p=>p==='far'?[]:catalog[p]
  assert.equal((await data.view()).model.missing,true)
  ctx.llm.listModels=async p=>{if(p==='far')throw Error('down');return catalog[p]}
  const {model}=await data.view()
  assert.deepEqual([model.missing,model.chosen,model.providers.map(p=>p.id)],[undefined,chosen,['near']])
})
test('a slow provider does not hold the settings page, and a DSH that lists nothing leaves nothing to choose',async t=>{
  const slow=await store(t,dsh({listModels:p=>p==='far'?new Promise(()=>{}):Promise.resolve(catalog[p])}),{patience:20})
  assert.deepEqual((await slow.view()).model.providers.map(p=>p.id),['near'])
  const none=await store(t,{})
  assert.deepEqual((await none.view()).model,{current:null,chosen:null,providers:[],efforts:[],effort:'auto',seats:{}})
})
test('a DSH that never answers about its models holds no other setting up',async t=>{
  const never=()=>new Promise(()=>{}), data=await store(t,dsh({listModels:never,resolveModelInfo:never}),{patience:20})
  const [chosen,mode,effort]=await Promise.all([data.change({action:'model',model:{provider:'far',model:'other'}}),data.change({action:'mode',mode:'quick'}),
    data.change({action:'effort',effort:'low'})])
  assert.deepEqual([chosen.code,mode.ok,mode.model.unread,effort.code],['INVALID_MODEL',true,true,'INVALID_EFFORT'])
})
test('with a model fixed by the operator there is none to choose, and its levels still can be',async t=>{
  const data=await store(t,dsh(),{pinned:true})
  assert.equal((await data.view()).model.pinned,true)
  assert.equal((await data.change({action:'model',model:{provider:'far',model:'other'}})).code,'INVALID_MODEL')
  assert.equal((await data.change({action:'effort',effort:'off'})).model.effort,'off')
})
test('a seat may have a level of its own beside the one for all',async t=>{
  const data=await store(t)
  await data.change({action:'effort',effort:'high'})
  assert.deepEqual((await data.change({action:'effort',effort:'off',seat:'desk_analyst'})).model.seats,{desk_analyst:'off'})
  await data.change({action:'effort',effort:'low',seat:'reviewer'})
  assert.deepEqual(await data.studyEfforts(),{all:'high',seats:{desk_analyst:'off',reviewer:'low'}})
  for(const [seat,code] of [['nobody','INVALID_INPUT'],[null,'INVALID_INPUT'],['__proto__','INVALID_INPUT']])
    assert.equal((await data.change({action:'effort',effort:'low',seat})).code,code)
  assert.equal((await data.change({action:'effort',effort:'max',seat:'reviewer'})).code,'INVALID_EFFORT')
  assert.deepEqual((await data.change({action:'effort',effort:'auto',seat:'reviewer'})).model.seats,{desk_analyst:'off'})
})
test('a level is the nearest a model has: the next below, or else its lowest',()=>{
  const near=(ids,wanted)=>levelFor(ids,wanted)
  assert.equal(near(['off','low','high','max'],'medium'),'low')
  assert.equal(near(['low','medium','high'],'max'),'high')
  assert.equal(near(['low','medium','high'],'off'),'low')
  assert.equal(near(['off','high'],'low'),'off')
  assert.equal(near(['low','high'],'high'),'high')
  assert.equal(near(['turbo'],'turbo'),'turbo')
  for(const [ids,wanted] of [[[],'high'],[['turbo'],'high'],[['low'],'turbo'],[['low'],undefined]])assert.equal(near(ids,wanted),undefined)
})
test('levels chosen on one model hold on another as near as it has them, and are as they were on the way back',async t=>{
  const data=await store(t), to=async model=>{const {model:m}=await data.change({action:'model',model});return [m.efforts,m.effort,m.seats]}
  await data.change({action:'effort',effort:'high'})
  await data.change({action:'effort',effort:'off',seat:'desk_analyst'})
  // Never off, so its least; then a model DSH knows no levels of, where there is nothing to ask for; then back.
  assert.deepEqual(await to({provider:'near',model:'large'}),[['low','high'],'high',{desk_analyst:'low'}])
  assert.deepEqual(await to({provider:'far',model:'other'}),[[],'auto',{}])
  assert.deepEqual(await to(null),[['off','low','high'],'high',{desk_analyst:'off'}])
})
