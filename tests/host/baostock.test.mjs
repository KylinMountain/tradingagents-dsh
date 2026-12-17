import assert from 'node:assert/strict'
import { test } from 'node:test'
import { baoStockPort } from '../../src/host/baostock.mjs'

test('uses only the fixed managed argv and byte-bounded collection',async()=>{
  const input={symbol:'600000.SH',start:'2026-01-01',asOf:'2026-01-05'}
  const reply={version:1,symbol:input.symbol,start:input.start,end:input.asOf,bars:[]}
  let cancelled=0
  const service={spawn(spec){
    assert.equal(spec.argv[0],'/operator/venv/bin/python')
    assert.deepEqual(spec.argv.slice(1,3),['-I','-B'])
    assert.match(spec.argv[3],/\/providers\/baostock_runner\.py$/)
    assert.deepEqual(JSON.parse(spec.stdio.stdin.data),{symbol:input.symbol,start:input.start,end:input.asOf})
    assert.equal(spec.env.HOME,spec.cwd)
    assert.equal(spec.env.PATH,undefined)
    assert.equal(spec.stdio.stderr.maxBytes,2048)
    return {done:Promise.resolve({exitCode:0,signal:null}),
      collected:{stdout:{readFrom(offset){assert.equal(offset,0);return {lossy:false,text:JSON.stringify(reply)}}}},
      terminate(){cancelled++},waitForExit:async()=>true}
  }}
  const port=baoStockPort(()=>service,'/operator/venv/bin/python')
  assert.ok(port.configured())
  assert.deepEqual(await port.fetch(input,new AbortController().signal),[])
  assert.equal(cancelled,1)
})
