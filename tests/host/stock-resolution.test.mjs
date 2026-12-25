import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,writeFile,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createResearchService,resolveStockQuestion,mountResearchRoute,researchPath,stockResolverPath} from '../../src/host/research-host.mjs'

const rows=[{symbol:'600519.SH',name:'贵州茅台',aliases:['茅台'],asOf:'2025-12-01'},{symbol:'000001.SZ',name:'平安银行'}]
test('known name, alias, and canonical or numeric code resolve deterministically',()=>{
  for(const subject of ['贵州茅台','茅台','600519','６００５１９．ｓｈ'])
    assert.deepEqual(resolveStockQuestion('研究'+subject,rows),[rows[0]].map(({aliases,...row})=>row))
  assert.deepEqual(resolveStockQuestion('研究600519.SZ',rows),[])
  const padded=[{symbol:'000858.SZ',name:'五 粮 液'}]
  assert.deepEqual(resolveStockQuestion('分析一下五 粮 液',padded),padded)
  assert.deepEqual(resolveStockQuestion('分析一下五粮液',padded),[{...padded[0],loose:true}],'a padded name is found as people type it')
  assert.deepEqual(resolveStockQuestion('五粮液 000858',padded),padded,'a code settles it')
  // Without its gaps a name can be an everyday word, so it is told apart from a stock that is named outright.
  const words=[{symbol:'000061.SZ',name:'农 产 品'},{symbol:'600598.SH',name:'北大荒'}]
  assert.deepEqual(resolveStockQuestion('北大荒受农产品价格影响大吗',words),[{...words[0],loose:true},words[1]])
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

test('owner-only POST resolution is separate from POST research admission',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'ta-stock-http-'));t.after(()=>rm(dir,{recursive:true,force:true}))
  const stockIndexFile=join(dir,'stocks.json')
  await writeFile(stockIndexFile,JSON.stringify(rows))
  const routes=new Map()
  const dispose=mountResearchRoute({
    webServer:{register(r){routes.set(r.path,r);return ()=>routes.delete(r.path)}},
    agentDefaultModel:{currentSelection:()=>assert.fail('no model preflight')},
  },{stockIndexFile})
  t.after(dispose)
  async function post(path,json){
    const route=routes.get(path)
    assert.equal(route.auth,'required')
    const req={method:'POST',headers:{'content-type':'application/json'},async *[Symbol.asyncIterator](){yield JSON.stringify(json)}}
    const res={writeHead(status){this.status=status},end(s){this.body=JSON.parse(s)}}
    await route.handler(req,res,{principal:{kind:'owner'}})
    return res
  }
  assert.deepEqual((await post(stockResolverPath,{query:'茅台'})).body,{ok:true,matches:[{symbol:'600519.SH',name:'贵州茅台'}]})
  assert.equal((await post(stockResolverPath,{query:'茅台',symbol:'600519.SH'})).status,422)
  assert.equal((await post(researchPath,{requestId:'valid-request-001',symbol:'600519.SH',asOf:'2025-12-01',question:'茅台怎么样'})).body.code,'RESEARCH_CONVERSATION_REQUIRED')
})
