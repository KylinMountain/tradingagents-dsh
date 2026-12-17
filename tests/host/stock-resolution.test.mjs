import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,writeFile,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createResearchService,resolveStockQuestion} from '../../src/host/research-host.mjs'

const rows=[{symbol:'600519.SH',name:'贵州茅台',aliases:['茅台'],asOf:'2025-12-01'},{symbol:'000001.SZ',name:'平安银行'}]
test('known name, alias, and canonical or numeric code resolve deterministically',()=>{
  for(const subject of ['贵州茅台','茅台','600519','６００５１９．ｓｈ'])
    assert.deepEqual(resolveStockQuestion('研究'+subject,rows),[rows[0]].map(({aliases,...row})=>row))
  assert.deepEqual(resolveStockQuestion('研究600519.SZ',rows),[])
  assert.deepEqual(resolveStockQuestion('没有标的',rows),[])
  assert.deepEqual(resolveStockQuestion('平安银行和茅台',rows).map(x=>x.symbol),['000001.SZ','600519.SH'])
})
test('resolver uses independent owned sources, never requests a model, and never invents a cutoff',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'ta-stock-index-'));t.after(()=>rm(dir,{recursive:true,force:true}))
  const stockIndexFile=join(dir,'stocks.json'),evidenceFile=join(dir,'evidence.json')
  await writeFile(stockIndexFile,JSON.stringify(rows))
  await writeFile(evidenceFile,JSON.stringify({...rows[0],version:'evidence-version-001',items:[{id:'one',summary:'synthetic'}]}))
  const service=createResearchService({}, {stockIndexFile,evidenceFile}, {
    data:{stockRows:async()=>[{symbol:'600519.SH',asOf:'2025-12-02'}]},
    authorizeModel:()=>assert.fail('resolver must not reach model preflight'),
  })
  assert.deepEqual(await service.resolve('茅台'),[{symbol:'600519.SH',name:'贵州茅台',asOf:'2025-12-02'}])
  assert.deepEqual(await service.resolve('平安银行'),[{symbol:'000001.SZ',name:'平安银行'}])
  assert.deepEqual(await service.resolve('未知'),[])
})
