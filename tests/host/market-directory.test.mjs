import assert from 'node:assert/strict'
import {mkdir,mkdtemp,readFile,readdir,rm,writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import test from 'node:test'
import {marketDirectoryPort} from '../../src/host/market-directory.mjs'

const asOf='2024-01-05'
const entry=(symbol)=>({symbol,chart:{symbol,asOf,source:'合成目录验证',adjustment:'unadjusted',
  bars:[{date:asOf,open:10,high:11,low:9,close:10.5,volume:114}]}})
async function setup(t){
  const root=await mkdtemp(join(tmpdir(),'ta-market-test-'))
  t.after(()=>rm(root,{recursive:true,force:true}))
  const receiptDirectory=join(root,'receipts')
  const source=join(receiptDirectory,'data','market-source')
  const output=join(receiptDirectory,'data','market-snapshots')
  await mkdir(join(source,'approved'),{recursive:true})
  const file=join(source,'approved',`market-${asOf}.json`)
  const valid={asOf,items:[entry('600000.SH'),entry('000001.SZ')]}
  await writeFile(file,JSON.stringify(valid))
  return {root,source,output,file,valid,port:marketDirectoryPort({receiptDirectory})}
}

test('selected folder admits its complete manifest without claiming full market',async t=>{
  const {port,output}=await setup(t)
  assert.deepEqual(await port.choices(),['approved'])
  assert.deepEqual(await port.list('approved'),[{basename:`market-${asOf}.json`,asOf}])
  assert.deepEqual(await port.list(),[])
  const params={scope:'all',asOf,selection:'approved'}
  const first=await port.sync(params)
  assert.equal(first.ok,true)
  assert.equal(first.metadata.symbolCount,2)
  assert.equal(first.metadata.coverage,'not-verified')
  assert.deepEqual(await port.view('approved'),{configured:true,latest:first.metadata})
  assert.deepEqual(await port.sync(params),{...first,same:true})
  const files=await readdir(output)
  assert.equal(files.length,1)
  assert.match(files[0],/^market-2024-01-05-all-[a-f0-9]{64}\.ndjson$/)
  const single=await port.sync({...params,scope:'single',symbol:'000001.SZ'})
  assert.equal(single.ok,true)
  assert.equal(single.metadata.symbolCount,1)
  assert.equal(single.metadata.symbol,'000001.SZ')
  assert.equal((await readdir(output)).length,2)
})

test('ordinary missing or malformed source preserves the prior accepted snapshot',async t=>{
  const {port,output,file,valid}=await setup(t)
  const request={scope:'all',asOf,selection:'approved'}
  const first=await port.sync(request)
  const storeFile=join(output,(await readdir(output))[0])
  const before=await readFile(storeFile)
  assert.equal((await port.sync({...request,scope:'single',symbol:'601988.SH'})).code,'MARKET_NO_SYMBOL')
  for(const items of [[...valid.items,valid.items[0]], [entry('000001.SH')], []]){
    await writeFile(file,JSON.stringify({asOf,items}))
    assert.deepEqual(await port.sync(request),{ok:false,code:'MARKET_INVALID_PACKET'})
    assert.deepEqual(await readFile(storeFile),before)
  }
  const abort=new AbortController()
  abort.abort()
  assert.equal((await port.sync(request,abort.signal)).code,'MARKET_CANCELLED')
  assert.deepEqual(await port.view('approved'),{configured:true,latest:first.metadata})
})

test('operator root option and ordinary selection/date validation',async t=>{
  const {root,source}=await setup(t)
  const port=marketDirectoryPort({marketSourceDirectory:source,marketDirectory:join(root,'another-market-dir')})
  assert.equal(port.configured(),true)
  assert.equal((await port.sync({scope:'all',asOf:'2024-02-31',selection:'approved'})).code,'MARKET_INVALID_INPUT')
  assert.equal((await port.sync({scope:'all',asOf,selection:'not-present'})).code,'MARKET_SOURCE_UNAVAILABLE')
  assert.equal(marketDirectoryPort({marketSourceDirectory:'relative'}).configured(),false)
})

test('chart reads exact symbol, cutoff and selection from disk after restart',async t=>{
  const {root,source,port}=await setup(t)
  const dayTwo='2024-01-08'
  const second=entry('600000.SH')
  second.chart.asOf=dayTwo
  // A declared later cutoff is not a claim that there was a bar on that date.
  await writeFile(join(source,'approved',`market-${dayTwo}.json`),JSON.stringify({asOf:dayTwo,items:[second]}))
  assert.equal((await port.sync({scope:'all',asOf,selection:'approved'})).ok,true)
  assert.equal((await port.sync({scope:'single',asOf:dayTwo,selection:'approved',symbol:'600000.SH'})).ok,true)

  const restarted=marketDirectoryPort({receiptDirectory:join(root,'receipts')})
  const exact=await restarted.chart({asOf,symbol:'000001.SZ'},'approved')
  assert.deepEqual(exact,entry('000001.SZ').chart)
  const later=await restarted.chart({asOf:dayTwo,symbol:'600000.SH'},'approved')
  assert.equal(later.asOf,dayTwo)
  assert.equal(later.bars.at(-1).date,asOf)
  assert.equal(await restarted.chart({asOf:dayTwo,symbol:'000001.SZ'},'approved'),null)
  assert.equal(await restarted.chart({asOf,symbol:'000001.SZ'}),null)
  assert.equal(await restarted.chart({asOf:'2024-01-09',symbol:'600000.SH'},'approved'),null)
})

test('strict list distinguishes an accessible empty directory from unavailable source',async t=>{
  const {source,port}=await setup(t)
  await mkdir(join(source,'empty'))
  assert.deepEqual(await port.list('empty',{strict:true}),[])
  await assert.rejects(port.list('unavailable',{strict:true}),{message:'Market directory unavailable'})
  assert.deepEqual(await port.list('unavailable'),[])
})

test('view stays in its selected folder and prioritizes the newest declared day',async t=>{
  const {source,port,valid}=await setup(t)
  const dayTwo='2024-01-08'
  const last=entry('600000.SH')
  last.chart.asOf=dayTwo
  await writeFile(join(source,'approved',`market-${dayTwo}.json`),JSON.stringify({asOf:dayTwo,items:[last]}))
  const chosen={scope:'all',selection:'approved'}
  assert.equal((await port.sync({...chosen,asOf:dayTwo})).ok,true)
  assert.equal((await port.sync({...chosen,asOf})).ok,true)
  await mkdir(join(source,'secondary'))
  await writeFile(join(source,'secondary',`market-${asOf}.json`),JSON.stringify(valid))
  assert.equal((await port.sync({...chosen,asOf,selection:'secondary'})).ok,true)
  assert.equal((await port.view('approved')).latest.asOf,dayTwo)
  assert.equal((await port.view('secondary')).latest.asOf,asOf)
  assert.equal((await port.view()).latest,null)
})

test('research-only recent chart skips midday receipts and absent tickers, stays in the authorized selection',async t=>{
  const {source,output,valid,port}=await setup(t)
  const symbol='600000.SH', other='000001.SZ', prior='2024-01-08', close='2024-01-09'
  const selection='approved'
  const chartOn=(symbol,asOf,barDate=asOf)=>{
    const origin=entry(symbol)
    return {...origin,chart:{...origin.chart,asOf,bars:[{...origin.chart.bars[0],date:barDate}]}}
  }
  async function publish(day,items,which=selection){
    await writeFile(join(source,which,'market-'+day+'.json'),JSON.stringify({asOf:day,items}))
    assert.equal((await port.sync({asOf:day,scope:'all',selection:which})).ok,true)
  }
  assert.equal((await port.sync({asOf,scope:'all',selection})).ok,true)
  await mkdir(join(source,'secondary'))
  await publish(prior,[chartOn(symbol,prior)],'secondary')
  await publish(prior,[chartOn(other,prior)])
  await publish(close,[chartOn(symbol,close)])
  const path=join(output,(await readdir(output)).find(name=>name.startsWith('market-'+close+'-all-')))
  const [header,payload]=(await readFile(path,'utf8')).split('\n')
  const mark=(syncedAt)=>writeFile(path,JSON.stringify({...JSON.parse(header),syncedAt})+'\n'+payload)
  await mark('2024-01-09T06:50:00.000Z')
  // Exact reads retain the old data-page contract and do not search.
  assert.deepEqual(await port.chart({asOf:close,symbol},selection),chartOn(symbol,close).chart)
  // The research view requires a verified close stamp. Another ticker's
  // newer batch and a different folder's matching ticker do not qualify.
  assert.deepEqual(await port.recentChart({asOf:close,symbol},selection),valid.items[0].chart)
  assert.deepEqual(await port.recentChart({asOf:close,symbol:other},selection),chartOn(other,prior).chart)
  assert.equal(await port.recentChart({asOf:close,symbol}),null)
  assert.equal(await port.recentChart({asOf:close,symbol:'600999.SH'},selection),null)
  await mark('2024-01-09T07:00:00.000Z')
  assert.deepEqual(await port.recentChart({asOf:close,symbol},selection),chartOn(symbol,close).chart)
  assert.deepEqual(await port.recentChart({asOf:prior,symbol},selection),valid.items[0].chart)
  // A newer snapshot can have an older last bar; pick true recency over
  // filename date. A weekend cutoff with no additional data isn't an open.
  await publish('2024-01-12',[chartOn(symbol,'2024-01-12',asOf)])
  assert.deepEqual(await port.recentChart({asOf:'2024-01-13',symbol},selection),chartOn(symbol,close).chart)
  // An unsynced source file is not evidence of current or available prices.
  await writeFile(join(source,selection,'market-2024-01-13.json'),JSON.stringify({asOf:'2024-01-13',items:[chartOn(symbol,'2024-01-13')]}))
  assert.deepEqual(await port.recentChart({asOf:'2024-01-13',symbol},selection),chartOn(symbol,close).chart)
})
