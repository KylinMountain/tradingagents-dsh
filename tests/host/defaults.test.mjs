import assert from 'node:assert/strict'
import test from 'node:test'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { dshHome, pluginHome, withDefaults } from '../../src/host/defaults.mjs'

test('the home is $DSH_HOME unless blank, else ~/.dsh, as DSH resolves it',()=>{
  assert.equal(dshHome({DSH_HOME:'/srv/dsh'}),resolve('/srv/dsh'))
  assert.equal(dshHome({}),join(homedir(),'.dsh'))
  assert.equal(dshHome({DSH_HOME:'   '}),join(homedir(),'.dsh'),'a blank override is not the working directory')
  assert.equal(dshHome({DSH_HOME:'~/elsewhere'}),join(homedir(),'elsewhere'))
  assert.equal(dshHome({DSH_HOME:'~'}),homedir())
  assert.equal(pluginHome({DSH_HOME:'/srv/dsh'}),resolve('/srv/dsh','data','tradingagents'))
})

test('an empty row keeps studies under the home, and the agents beside them',()=>{
  const env={DSH_HOME:'/srv/dsh'}, home=resolve('/srv/dsh','data','tradingagents')
  for(const row of [undefined,null,{},{receiptDirectory:null}]){
    const {config,defaulted}=withDefaults(row,{env})
    assert.equal(config.receiptDirectory,join(home,'receipts'))
    assert.equal(config.workspaceRoot,join(home,'workspace'))
    assert.deepEqual(defaulted,['receiptDirectory','workspaceRoot'])
    // The agents can write to their folder; the receipts must not be inside it.
    assert.ok(!config.receiptDirectory.startsWith(config.workspaceRoot))
  }
  const kept=withDefaults({mode:'quick',cloudUrl:'https://example.test',workspaceRoot:'/work/here'},{env})
  assert.deepEqual(kept.config,{mode:'quick',cloudUrl:'https://example.test',workspaceRoot:'/work/here',receiptDirectory:join(home,'receipts')})
  assert.deepEqual(kept.defaulted,['receiptDirectory'])
})

test('a row that names the receipt directory is used as written',()=>{
  const env={DSH_HOME:'/srv/dsh'}
  const operator={receiptDirectory:'/private/receipts',allowedProvider:'p',allowedModel:'m',credentialRef:'KEY'}
  const {config,defaulted}=withDefaults(operator,{env})
  assert.equal(config,operator,'the same row, with no workspace added')
  assert.deepEqual(defaulted,[])
  // A mistaken value stays a mistake the owner is told about; it is not replaced.
  for(const wrong of ['relative/receipts','',42]){
    const row={receiptDirectory:wrong}
    assert.equal(withDefaults(row,{env}).config,row)
  }
})
