import assert from 'node:assert/strict'
import test from 'node:test'
import { closedRun, createTerminalHost, TerminalRequestError, historyDisplayState, isResearchSendKey, researchRunIsSettled, researchRunIsLive, nextResearchPoll, researchPhaseIsRunning, researchSubmissionLabel, initialResearchRunId } from '../../src/ui/client-api.ts'

const req={requestId:'req-one',symbol:'LOCAL',asOf:'2026-01-05',question:'Test question'}
const first={runId:'run-one',rootSessionId:'root-one',requestId:'req-one',status:'accepted'}
const read = (value:unknown)=>new Response(JSON.stringify(value))

test('submits only once; follows authorized exact identity instead of symbol/date', async ()=>{
  const calls: {url:string; method?:string}[]=[]
  const api=createTerminalHost(async(url,init)=>{
    calls.push({url:String(url),method:init?.method})
    assert.equal(init?.credentials,'same-origin')
    if(init?.method==='POST'){assert.deepEqual(JSON.parse(String(init.body)),req);return read({ok:true,receipt:first})}
    if(String(url).endsWith('?runId=run-one'))return read({ok:true,view:{...first,status:'in_progress',stage:'research',evidence:[{id:'E1',summary:'Approved summary'}]}})
    return read({ok:true,runs:[first,{...first,runId:'run-two'}]})
  })
  const receipt=await api.submit(req)
  assert.equal(receipt.rootSessionId,'root-one')
  assert.deepEqual((await api.list()).map(row=>row.runId),['run-one','run-two'])
  assert.equal((await api.read('run-one'))?.stage,'research')
  assert.equal(calls.filter(call=>call.method==='POST').length,1)
})

test('ambiguous request performs no replay; lookup by the original key',async()=>{
  const calls: string[]=[]
  const api=createTerminalHost(async(url,init)=>{
    calls.push(String(url))
    if(init?.method==='POST')throw Error('network lost')
    return read({ok:true,receipt:first})
  })
  await assert.rejects(api.submit(req),/network lost/)
  assert.equal((await api.recover(req.requestId))?.runId,'run-one')
  assert.deepEqual(calls,['/api/tradingagents/research','/api/tradingagents/research?requestId=req-one'])
})

test('explicit refusal is retryable only with host flag; mismatched read is rejected',async()=>{
  const api=createTerminalHost(async(_url,init)=>init?.method==='POST'?read({ok:false,code:'NO_MODEL',retrySafe:true})
    :read({ok:true,view:{runId:'different',status:'in_progress'}}))
  await assert.rejects(api.submit(req),(err:unknown)=>err instanceof TerminalRequestError&&err.retrySafe)
  await assert.rejects(api.read('run-one'),/对不上/)
})

test('shows only explicitly published phase products with known authorized evidence IDs',async()=>{
  const product={kind:'published',stage:'research',title:'研究计划',text:'已验内容',evidenceIds:['E1']}
  const api=createTerminalHost(async()=>read({ok:true,view:{
    runId:'run-one', status:'in_progress',stage:'risk',evidence:[{id:'E1',summary:'可读证据'}],
    products:[product,{...product,kind:'draft',text:'私稿'},{...product,evidenceIds:['OTHER']}],
  }}))
  assert.deepEqual((await api.read('run-one'))?.products?.map(item=>item.text),['已验内容'])
})

test('claims and the figure check are shown only when whole; a malformed one never hides the product',async()=>{
  const product={kind:'published',stage:'analyst',title:'Report',text:'观点',evidenceIds:['E1','E2']}
  const claims=[{text:'市盈率 21.35',evidenceIds:['E1']},{text:'毛利率 80%',evidenceIds:['E2','E1']}]
  // The second figure is in evidence of the study that its claim does not cite.
  const audit={figures:2,worked:1,unverified:[{part:'claim',index:1,figure:'80%'},{part:'claim',index:0,figure:'21.35',elsewhere:['E2']}]}
  const api=createTerminalHost(async()=>read({ok:true,view:{
    runId:'run-one',status:'in_progress',stage:'research',evidence:[{id:'E1',summary:'a'},{id:'E2',summary:'b'}],
    products:[{...product,claims,audit},
      {...product,claims:[claims[0],{text:'引用了别的研究的证据',evidenceIds:['OTHER']}],audit:{figures:1,unverified:[{part:'footnote',figure:'1%'}]}},
      {...product,claims:[],audit:{figures:-1,unverified:[]}},product,
      {...product,audit:{figures:1,unverified:[{part:'text',figure:'1%',elsewhere:[]}]}},
      {...product,audit:{figures:1,unverified:[{part:'text',figure:'1%',elsewhere:['a b']}]}}],
  }}))
  const [whole,bad,empty,plain,noPlace,badPlace]=(await api.read('run-one'))!.products!
  assert.deepEqual(whole.claims,claims)
  assert.deepEqual(whole.audit,audit)
  for(const item of [bad,empty,plain,noPlace,badPlace]){
    assert.equal(item.text,'观点')
    assert.equal(item.claims,undefined)
    assert.equal(item.audit,undefined)
  }
})

test('a standard report is the director\'s view and the reviewer\'s verdict; a quick one the view alone',async()=>{
  const evidence=[{id:'E1',summary:'a'}]
  const view={kind:'published',stage:'trader',role:'research_manager',id:'trader:1:0:research_manager',title:'t',text:'观点',revision:1,evidenceIds:['E1'],
    stance:'bullish',basis:['依据'],risks:['风险']}
  const verdict={kind:'published',stage:'risk',role:'reviewer',id:'risk:1:0:reviewer',title:'t',text:'通过',revision:1,evidenceIds:['E1']}
  const base={runId:'run-one',status:'completed',stage:'complete',evidence}
  const read=async(view:object)=>(await createTerminalHost(async()=>new Response(JSON.stringify({ok:true,view}))).read('run-one'))!
  const standard=await read({...base,mode:'standard',outcome:'approved_for_research',products:[view,verdict],
    report:{kind:'published',outcome:'approved_for_research',proposal:view,risk:verdict}})
  assert.equal(standard.mode,'standard')
  assert.equal(standard.report?.proposal?.stance,'bullish')
  assert.equal(standard.report?.risk?.role,'reviewer')
  assert.equal(standard.report?.synthesis,undefined)
  const quick=await read({...base,mode:'quick',outcome:'unreviewed',products:[view],report:{kind:'published',outcome:'unreviewed',proposal:view}})
  assert.equal(quick.mode,'quick')
  assert.equal(quick.report?.proposal?.text,'观点')
  // A study that concluded no direction: the points without a stance are still the report.
  const {stance:_,...points}=view
  const plain=await read({...base,mode:'standard',outcome:'approved_for_research',products:[points,verdict],
    report:{kind:'published',outcome:'approved_for_research',proposal:points,risk:verdict}})
  assert.deepEqual([plain.report?.proposal?.stance,plain.report?.proposal?.basis,plain.report?.proposal?.risks],[undefined,['依据'],['风险']])
  assert.equal(plain.products[0].stance,undefined)
  // A study by horizon: the points come under their horizons, and the flat lists are those in order.
  const views=[{horizon:'short',basis:['资金流入','放量'],risks:[]},{horizon:'long',basis:['毛利率上升'],risks:['估值偏高']}]
  const {basis:_b,risks:_r,...summary}=points
  const sorted={...summary,basis:['x'],risks:['y'],views}
  const facts={kind:'published',stage:'analyst',role:'desk_analyst',id:'analyst:1:0:desk_analyst',title:'t',text:'事实',revision:1,evidenceIds:['E1'],
    claims:[{text:'近 5 日主力净流入',evidenceIds:['E1'],horizon:'short'},{text:'毛利率连续三个季度上升',evidenceIds:['E1'],horizon:'long'}]}
  const byHorizon=await read({...base,mode:'standard',horizons:['long','short'],outcome:'approved_for_research',products:[facts,sorted,verdict],
    report:{kind:'published',outcome:'approved_for_research',proposal:sorted,risk:verdict}})
  assert.deepEqual(byHorizon.horizons,['short','long'])
  assert.deepEqual(byHorizon.report?.proposal?.views,views)
  assert.deepEqual([byHorizon.report?.proposal?.basis,byHorizon.report?.proposal?.risks],[['资金流入','放量','毛利率上升'],['估值偏高']])
  assert.deepEqual(byHorizon.products[0].claims?.map(claim=>claim.horizon),['short','long'])
  assert.equal((await read({...base,mode:'standard',horizons:['week'],products:[]})).horizons,undefined)
  // With the session under way beside the other two: its snapshot, three views, and the five claims a horizon each seat may bring.
  const spot={at:'2026-12-25T10:02:59+08:00',price:11,pct:1.5}
  const three=[{horizon:'intraday',basis:['现价高于今开'],risks:['大盘下跌家数更多']},...views]
  const many=['intraday','short','long'].flatMap(horizon=>Array.from({length:5},()=>({text:'事实',evidenceIds:['E1'],horizon})))
  const live=await read({...base,spot,mode:'standard',horizons:['long','intraday','short'],products:[{...facts,claims:many},{...sorted,views:three}]})
  assert.deepEqual([live.spot,live.horizons,live.products[0].claims?.length],[spot,['intraday','short','long'],15])
  assert.deepEqual(live.products[1].views,three)
  for(const wrong of [undefined,{at:'10:02',price:11,pct:1},{...spot,price:'11'},{at:spot.at}])
    assert.equal(Object.hasOwn(await read({...base,spot:wrong,mode:'standard',products:[]}),'spot'),false)
  // Views that are not whole are not shown as views: a horizon twice, one unknown, one with no point.
  for(const wrong of [[views[0],views[0]],[{...views[0],horizon:'week'}],[views[0],{horizon:'long',basis:[],risks:[]}]]){
    const kept=await read({...base,mode:'quick',outcome:'unreviewed',products:[{...sorted,views:wrong}],report:{kind:'published',outcome:'unreviewed',proposal:{...sorted,views:wrong}}})
    assert.deepEqual([kept.products[0].views,kept.products[0].basis],[undefined,['x']])
  }
  // A claim that names an unknown horizon hides the claims, not the product.
  const odd=await read({...base,mode:'standard',products:[{...facts,claims:[{...facts.claims[0],horizon:'week'}]}]})
  assert.deepEqual([odd.products[0].text,odd.products[0].claims],['事实',undefined])
  // Points that are not whole make no report.
  const broken={...points,basis:[]}
  assert.equal((await read({...base,mode:'quick',outcome:'unreviewed',products:[broken],report:{kind:'published',outcome:'unreviewed',proposal:broken}})).report,null)
  assert.equal(quick.report?.risk,undefined)
  // A standard report needs its verdict; a quick one cannot claim a review; the view must be a published product.
  for(const bad of [
    {...base,mode:'standard',outcome:'approved_for_research',products:[view],report:{kind:'published',outcome:'approved_for_research',proposal:view}},
    {...base,mode:'quick',outcome:'approved_for_research',products:[view],report:{kind:'published',outcome:'approved_for_research',proposal:view}},
    {...base,mode:'quick',outcome:'unreviewed',products:[view,verdict],report:{kind:'published',outcome:'unreviewed',proposal:view,risk:verdict}},
    {...base,mode:'quick',outcome:'unreviewed',products:[],report:{kind:'published',outcome:'unreviewed',proposal:view}},
    {...base,mode:'standard',outcome:'approved_for_research',products:[view,{...verdict,role:'risk_judge'}],
      report:{kind:'published',outcome:'approved_for_research',proposal:view,risk:{...verdict,role:'risk_judge'}}},
    // Without a mode it is a full study, which needs the synthesis and the judge.
    {...base,outcome:'approved_for_research',products:[view,verdict],report:{kind:'published',outcome:'approved_for_research',proposal:view,risk:verdict}},
  ])assert.equal((await read(bad)).report,null)
})

test('a listed study carries the stock\'s name, when it was asked for and what was asked',async()=>{
  const api=createTerminalHost(async()=>read({ok:true,runs:[
    {runId:'r1',status:'completed',symbol:'000858.SZ',name:'五 粮 液',asOf:'2026-12-18',startedAt:'2026-12-22T07:37:00.000Z',researchQuestion:'研究五粮液，重点看现金流'},
    // A name that only repeats the code says nothing; a time that is not one and an empty question are left out.
    {runId:'r2',status:'failed',symbol:'600519.SH',name:'600519.SH',startedAt:'昨天',researchQuestion:''},
    {runId:'r3',status:'queued',symbol:'000002.SZ',name:'万 科Ａ'}]}))
  assert.deepEqual((await api.list()).map(({runId,name,startedAt,question})=>({runId,name,startedAt,question})),[
    {runId:'r1',name:'五粮液',startedAt:'2026-12-22T07:37:00.000Z',question:'研究五粮液，重点看现金流'},
    {runId:'r2',name:undefined,startedAt:undefined,question:undefined},
    {runId:'r3',name:'万科Ａ',startedAt:undefined,question:undefined}])
})

test('decoded host list and read promote only matching fresh history status',async()=>{
  const queued={runId:'r1',rootSessionId:'root1',status:'queued'}
  const api=createTerminalHost(async(url)=>String(url).endsWith('?runId=r1')
    ?read({ok:true,view:{...queued,status:'completed',outcome:'rejected'}})
    :read({ok:true,runs:[queued,{...queued,runId:'r2',rootSessionId:''},{...queued,runId:'r3',rootSessionId:17}]}))
  const [row,emptyRoot,invalidRoot]=await api.list()
  const completed=await api.read('r1')
  assert.ok(completed)
  assert.equal(row.rootSessionId,'root1')
  assert.equal(emptyRoot.rootSessionId,undefined)
  assert.equal(invalidRoot.rootSessionId,undefined)
  assert.deepEqual(historyDisplayState(row,completed,true),{status:'rejected',isReceipt:false})
  assert.deepEqual(historyDisplayState(row,completed,false),{status:'queued',isReceipt:true})
  assert.deepEqual(historyDisplayState(row,{...completed,runId:'r2'},true),{status:'queued',isReceipt:true})
  assert.deepEqual(historyDisplayState(row,{...completed,rootSessionId:'root2'},true),{status:'queued',isReceipt:true})
})

test('reads only run-scoped authorized market series, selected seats and native timeline',async()=>{
  const view={...first,symbol:'000001.SZ',asOf:'2026-01-05',researchQuestion:'What can we verify?',status:'running',stage:'analyst',
    chart:{symbol:'000001.SZ',asOf:'2026-01-05',source:'TEST_DATA',adjustment:'unadjusted',bars:[{date:'2026-01-05',open:2,high:3,low:1,close:2,volume:7}]},
    analysts:[{role:'smart_money_analyst',taskId:'t1',status:'in_progress',revision:3}],
    timeline:[{id:'1',kind:'role_claimed',at:'2026-01-05T00:00:00Z',taskId:'t1'},{id:'2',kind:'queued',at:'bad-time'}]}
  const get=async(raw:unknown)=>createTerminalHost(async()=>read({ok:true,view:raw})).read('run-one')
  const run=await get(view)
  assert.equal(run?.chart?.source,'TEST_DATA')
  assert.equal(run?.researchQuestion,view.researchQuestion)
  assert.deepEqual(run?.analysts,view.analysts)
  assert.equal(run?.timeline?.length,1)
  const richer=await get({...view,
    coverage:{news:'missing',market:'available',bad:'x','Bad-Key':'missing'},
    live:{role:'news_analyst',since:'2026-01-05T00:00:00Z',tools:[{name:'team_task_get',input:'{}',done:true},{name:5}]},
    timeline:[{id:'1',kind:'evidence_collected',at:'2026-01-05T00:00:00Z',category:'news',status:'unavailable',count:0},
      {id:'2',kind:'role_published',at:'2026-01-05T00:00:00Z',role:'news_analyst',excerpt:'x'.repeat(300),round:2}]})
  assert.deepEqual(richer?.coverage,{news:'missing',market:'available'})
  assert.deepEqual(richer?.live,{role:'news_analyst',since:'2026-01-05T00:00:00Z',tools:[{name:'team_task_get',input:'{}',done:true}]})
  assert.equal(richer?.timeline?.[0].outcome,'unavailable')
  assert.equal(richer?.timeline?.[0].count,0)
  assert.equal(richer?.timeline?.[1].excerpt?.length,120)
  assert.equal(richer?.timeline?.[1].round,2)
  assert.equal(run?.live,null)
  assert.equal(run?.coverage,null)
  assert.equal((await get({...view,chart:{...view.chart,asOf:'2026-01-04'}}))?.chart,null)
  assert.equal((await get({...view,chart:{...view.chart,bars:[{...view.chart.bars[0],date:'2026-01-06'}]}}))?.chart,null)
})

test('binds a prior trading snapshot to the requested research cutoff without moving that cutoff',async()=>{
  const chart={symbol:'000001.SZ',asOf:'2026-12-16',source:'LOCAL_MARKET',adjustment:'unadjusted',
    bars:[{date:'2026-12-15',open:2,high:3,low:1,close:2,volume:7}]}
  const view={...first,symbol:chart.symbol,asOf:'2026-12-17',status:'running',chart}
  const get=async(raw:unknown)=>createTerminalHost(async()=>read({ok:true,view:raw})).read(first.runId)
  const run=await get(view)
  assert.equal(run?.asOf,'2026-12-17')
  assert.equal(run?.chart?.asOf,'2026-12-16')
  assert.equal(run?.chart?.bars.at(-1)?.date,'2026-12-15')
  for(const invalid of [
    {...chart,symbol:'600519.SH'}, {...chart,asOf:'2026-12-18'}, {...chart,asOf:'2026-02-31'},
    {...chart,bars:[{...chart.bars[0],date:'2026-12-17'}]}, {...chart,bars:[]},
    {...chart,bars:[{...chart.bars[0],date:'2026-11-31'}]},
  ])assert.equal((await get({...view,chart:invalid}))?.chart,null)
  assert.equal((await get({...view,chart:null}))?.chart,null)
})

test('final reply requires settled status, canonical published products and matching evidence',async()=>{
  const synthesis={kind:'published',stage:'research',role:'research_manager',title:'Research',text:'Verified synthesis',revision:1,evidenceIds:['E1']}
  const risk={...synthesis,stage:'risk',role:'risk_judge',title:'Risk',text:'Verified judgment'}
  const view={...first,status:'completed',stage:'complete',outcome:'rejected',evidence:[{id:'E1',summary:'Authorized'}],
    products:[synthesis,risk],report:{kind:'published',outcome:'rejected',synthesis,risk}}
  const get=async(raw:unknown)=>createTerminalHost(async()=>read({ok:true,view:raw})).read('run-one')
  assert.equal((await get(view))?.report?.risk.text,risk.text)
  for(const next of [{status:'running'},{products:[synthesis]},{outcome:'approved_for_research'},
    {report:{...view.report,risk:{...risk,evidenceIds:['UNAUTHORIZED']}}}]){
    assert.equal((await get({...view,...next}))?.report,null)
  }
})

test('the trader view is a stance with its basis and risks, never an instruction',async()=>{
  const synthesis={kind:'published',stage:'research',role:'research_manager',title:'Research',text:'Verified synthesis',revision:1,evidenceIds:['E1']}
  const risk={...synthesis,stage:'risk',role:'risk_judge',title:'Risk',text:'Verified judgment'}
  const proposal={...synthesis,id:'trader:2:0:trader',stage:'trader',role:'trader',title:'trader',text:'View summary',
    stance:'bearish',basis:['Margins fell'],risks:['A buyback could support the price']}
  const view={...first,status:'completed',stage:'complete',outcome:'rejected',evidence:[{id:'E1',summary:'Authorized'}],
    products:[synthesis,proposal,risk],report:{kind:'published',outcome:'rejected',synthesis,risk,proposal}}
  const get=async(raw:unknown)=>createTerminalHost(async()=>read({ok:true,view:raw})).read('run-one')
  const run=await get(view)
  assert.equal(run?.report?.proposal?.stance,'bearish')
  assert.deepEqual(run?.report?.proposal?.basis,['Margins fell'])
  assert.deepEqual(run?.report?.proposal?.risks,['A buyback could support the price'])
  for(const bad of [{stance:'BUY'},{basis:[]},{risks:['x'.repeat(513)]},{basis:['a','b','c','d','e','f','g']}]){
    const changed={...proposal,...bad}
    const next=await get({...view,products:[synthesis,changed,risk],report:{...view.report,proposal:changed}})
    assert.equal(next?.report?.proposal,undefined)
    assert.equal(next?.products?.[1]?.stance,undefined)
    assert.equal(next?.report?.risk.text,risk.text,'the report still stands without a stance')
  }
  const other=await get({...view,report:{...view.report,proposal:{...proposal,stance:'bullish'}}})
  assert.equal(other?.report?.proposal,undefined,'must match the published product')
})

test('renders only explicitly supplied, bounded publication limitations',async()=>{
  const published={kind:'published',stage:'analyst',role:'smart_money_analyst',title:'Research',text:'Published text',taskId:'seat1',evidenceIds:['E1']}
  const view={...first,status:'running',evidence:[{id:'E1',summary:'Authorized'}],
    products:[{...published,limitations:['Source identity unconfirmed']},{...published,limitations:[17]},{...published,limitations:['a'.repeat(257)]},published]}
  const api=createTerminalHost(async()=>read({ok:true,view}))
  const run=await api.read('run-one')
  assert.deepEqual(run?.products?.map(p=>p.limitations),[['Source identity unconfirmed'],undefined,undefined,undefined])
  assert.equal(run?.products?.[0]?.taskId,'seat1')
})

test('resolves natural language as an owner read and preserves authoritative choices',async()=>{
  const responses=[
    {ok:true,matches:[{symbol:'600519.SH',name:'贵州茅台',asOf:'2026-12-16'}]},
    {ok:true,matches:[{symbol:'600000.SH',name:'浦发银行'},{symbol:'000001.SZ',name:'平安银行'}]},
    {ok:true,matches:[]},
  ]
  const queries=['分析茅台','分析银行','分析不存在的股票']
  let index=0
  const api=createTerminalHost(async(url,init)=>{
    assert.equal(init?.method,'POST')
    assert.equal(init?.credentials,'same-origin')
    assert.equal(url,'/api/tradingagents/research/resolve')
    assert.deepEqual(JSON.parse(String(init?.body)),{query:queries[index]})
    return read(responses[index++])
  })
  const signal=new AbortController().signal
  assert.deepEqual(await api.resolve(queries[0],signal),responses[0].matches)
  assert.deepEqual((await api.resolve(queries[1],signal)).map(row=>row.symbol),['600000.SH','000001.SZ'])
  assert.deepEqual(await api.resolve(queries[2],signal),[])
})


test('ordinary Enter sends, Shift+Enter and both IME indicators preserve native handling',()=>{
  assert.equal(isResearchSendKey('Enter',false,false,13),true)
  assert.equal(isResearchSendKey('Enter',true,false,13),false)
  assert.equal(isResearchSendKey('Enter',false,true,13),false)
  assert.equal(isResearchSendKey('Enter',false,false,229),false)
  assert.equal(isResearchSendKey('a',false,false,65),false)
})


test('unreadable or reconciling details never count as a settled accepted run',()=>{
  for(const status of [undefined,'unavailable','reconciliation_needed','queued','running'])assert.equal(researchRunIsSettled(status),false)
  for(const status of ['completed','failed','cancelled','timed_out','interrupted'])assert.equal(researchRunIsSettled(status),true)
})


test('local submission and lost receipt cannot be presented as native progress',()=>{
  assert.equal(researchSubmissionLabel('submitting'),'正在提交，尚未收到回执…')
  assert.equal(researchSubmissionLabel('unknown'),'提交结果尚未确认')
  assert.equal(researchSubmissionLabel('failed'),'未能提交研究')
  for(const [run,task,current,fresh] of [
    ['queued','in_progress',true,true],['running','waiting',true,true],
    ['running','in_progress',true,false],['running','in_progress',false,true],
  ] as const)assert.equal(researchPhaseIsRunning(run,task,current,fresh),false)
  assert.equal(researchPhaseIsRunning('running','in_progress',true,true),true)
})

test('active revised phase uses the exact native stage-task receipt',async()=>{
  const tasks=[{id:'stage-risk-old',title:'Risk review',status:'completed',revision:4},
    {id:'stage-risk-today',title:'Risk review r2',status:'in_progress',revision:7}]
  const nativePhase={stage:'risk',taskId:'stage-risk-today',status:'in_progress',revision:7}
  const api=createTerminalHost(async()=>read({ok:true,view:{...first,stage:'risk',status:'running',tasks,nativePhase}}))
  assert.deepEqual((await api.read(first.runId))?.nativePhase,nativePhase)
  const mismatched=createTerminalHost(async()=>read({ok:true,view:{...first,stage:'risk',status:'running',tasks,nativePhase:{...nativePhase,revision:2}}}))
  assert.equal((await mismatched.read(first.runId))?.nativePhase,undefined)
})

test('reload prefers the persisted active run to a different old selected run',()=>{
  assert.equal(initialResearchRunId('run-in-flight','older-selected'),'run-in-flight')
  assert.equal(initialResearchRunId(null,'older-selected'),'older-selected')
  assert.equal(initialResearchRunId(null,null),null)
})

test('reads a sanitized unreadable receipt in history and detail without breaking another report',async()=>{
  const stub={runId:'kept-receipt',status:'reconciliation_needed',code:'RESEARCH_RECEIPT_UNREADABLE'}
  const privateData={path:'/not-projected',raw:'not projected'}
  const api=createTerminalHost(async(url)=>{
    if(String(url).includes('runId'))return read({ok:true,view:{...stub,...privateData}})
    return read({ok:true,runs:[stub,{...first,...privateData,status:'completed'}]})
  })
  const [broken,good]=await api.list()
  assert.equal(broken.code,stub.code)
  assert.equal(broken.rootSessionId,undefined)
  assert.equal(good.status,'completed')
  const run=await api.read(stub.runId)
  assert.equal(run?.code,stub.code)
  assert.equal(run?.report,null)
  assert.equal(Object.hasOwn(run??{},'path'),false)
  assert.equal(Object.hasOwn(run??{},'raw'),false)
})

test('cards poll only live runs and give up on missing or repeatedly unreachable ones',()=>{
  for(const status of ['queued','starting','running','in_progress'])assert.equal(researchRunIsLive(status),true)
  for(const status of [undefined,'unavailable','reconciliation_needed','completed','failed'])assert.equal(researchRunIsLive(status),false)
  assert.equal(nextResearchPoll({status:'running'}),2000)
  assert.equal(nextResearchPoll({status:'reconciliation_needed'}),undefined)
  assert.equal(nextResearchPoll({status:'unavailable'}),undefined)
  assert.equal(nextResearchPoll({missing:true}),undefined)
  assert.equal(nextResearchPoll({failures:1}),5000)
  assert.equal(nextResearchPoll({failures:6}),undefined)
})

test('abandon posts only the action and request id and returns the ended turn',async()=>{
  const bodies:unknown[]=[]
  const api=createTerminalHost(async(url,init)=>{
    assert.equal(String(url),'/api/tradingagents/conversation')
    bodies.push(JSON.parse(String(init?.body)))
    return read({ok:true,turn:{requestId:'research-0001',text:'研究五粮液',status:'failed',code:'ABANDONED_BY_OWNER',symbol:'000858.SZ',asOf:'2026-01-02'}})
  })
  const turn=await api.abandon!('research-0001')
  assert.deepEqual(bodies,[{action:'abandon',requestId:'research-0001'}])
  assert.equal(turn.status,'failed')
  await assert.rejects(createTerminalHost(async()=>read({ok:false,code:'NOT_ABANDONABLE'})).abandon!('research-0001'),(error:TerminalRequestError)=>error.code==='NOT_ABANDONABLE')
})

test('resume only sends the failed turn id and checkpoint version',async()=>{
  const api=createTerminalHost(async(url,init)=>{
    assert.equal(String(url),'/api/tradingagents/conversation')
    assert.deepEqual(JSON.parse(String(init?.body)),{action:'resume',requestId:'research-0001',version:32})
    return read({ok:true,turn:{requestId:'research-0001',runId:'ta-original',text:'研究',status:'running'}})
  })
  assert.equal((await api.resume!('research-0001',32)).runId,'ta-original')
})

test('a study its owner gave up on reads as over, and no other study is changed',()=>{
  const run={runId:'ta-x',status:'reconciliation_needed'}
  assert.deepEqual(closedRun(run,'failed'),{runId:'ta-x',status:'failed'})
  for(const status of [undefined,'running','reconciliation_needed'])assert.equal(closedRun(run,status),run)
  for(const other of [{...run,status:'completed'},{...run,status:'queued'},{...run,code:'RESEARCH_RECEIPT_UNREADABLE'}])assert.equal(closedRun(other,'failed'),other)
})
