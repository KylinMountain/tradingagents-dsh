import assert from 'node:assert/strict'
import test from 'node:test'
import {activityLines,awaitsModel,elapsed,relayOf,seatName,teamFlow,toolLabel} from '../../src/ui/research-activity.ts'
import type {TerminalRun} from '../../src/ui/terminal-model.ts'

const label=(role:string)=>({market_analyst:'市场走势',bull_researcher:'多头研究'} as Record<string,string>)[role]??role
const at='2026-03-09T08:00:00.000Z'
const run=(extra:Partial<TerminalRun>={}):TerminalRun=>({runId:'ta-x',status:'running',stage:'research',symbol:'600000.SH',timeline:[
  {id:'1',kind:'reserved',at},
  {id:'2',kind:'chart_ready',at,bars:240,through:'2026-03-06',source:'TradingAgents-AShare Cloud'},
  {id:'3',kind:'stage_claimed',at,stage:'analyst',round:1},
  {id:'4',kind:'role_claimed',at,role:'market_analyst',stage:'analyst'},
  {id:'5',kind:'role_published',at,role:'market_analyst',stage:'analyst',excerpt:'均线向上，量能放大。'},
  {id:'6',kind:'stage_claimed',at,stage:'research',round:2},
  {id:'7',kind:'unknown_kind',at},
],...extra})

test('research steps read as plain lines with the handed-in excerpt',()=>{
  const lines=activityLines(run(),label)
  assert.deepEqual(lines.map(l=>l.text),[
    '已受理研究请求','读取 600000.SH 日线 240 根，截至 2026-03-06（TradingAgents-AShare Cloud）','开始资料分析',
    '市场走势 开始工作','市场走势 已提交','开始多空辩论第 2 轮'])
  assert.equal(lines[4].excerpt,'均线向上，量能放大。')
  assert.equal(lines[3].excerpt,undefined)
})

test('a seat that gave nothing usable, and the study it stopped, say why when the host names a fault',()=>{
  const said=(code?:string)=>activityLines(run({timeline:[
    {id:'1',kind:'role_retried',at,role:'market_analyst',stage:'analyst',code},
    {id:'2',kind:'native_ended_without_report',at,code}]}),label).map(l=>l.text)
  assert.deepEqual(said('MODEL_RATE_LIMIT'),['市场走势 没给出可用结果（模型限流或额度用完），重新作答','研究中途结束，没有报告：模型限流或额度用完'])
  assert.deepEqual(said('OUTPUT_LIMIT'),['市场走势 没给出可用结果（回答超出了模型的输出上限），重新作答','研究中途结束，没有报告：回答超出了模型的输出上限'])
  // A code this page has no words for is still a failed model call; any other code, or none, adds nothing.
  assert.equal(said('MODEL_OVERLOADED')[1],'研究中途结束，没有报告：模型调用失败（OVERLOADED）')
  assert.deepEqual([said('SEAT_STOPPED'),said()],Array(2).fill(['市场走势 没给出可用结果，重新作答','研究中途结束，没有报告']))
})

test('a seat that waits for its model says so, until it is at work again',()=>{
  const waiting={id:'2',kind:'role_waiting',at,role:'bull_researcher',stage:'research',code:'MODEL_PI_AI_ERROR',seconds:30}
  const claimed=(id:string)=>({id,kind:'role_claimed',at,role:'bull_researcher',stage:'research'})
  const live={role:'bull_researcher',since:at,tools:[]}, now=Date.parse(at)+5000
  const waits=run({timeline:[claimed('1'),waiting],live}), works=run({timeline:[claimed('1'),waiting,claimed('3')],live})
  assert.deepEqual(activityLines(waits,label,now).map(l=>l.text),['多头研究 开始工作','多头研究 等模型恢复（模型服务报错），30 秒后再试','多头研究 等模型恢复 · 已用 0:05'])
  assert.equal(activityLines(works,label,now).at(-1)!.text,'多头研究 正在工作 · 已用 0:05')
  assert.deepEqual([awaitsModel(waits),awaitsModel(works),awaitsModel(run({timeline:[]}))],[true,false,false])
})

test('the working role shows elapsed time and its tool calls',()=>{
  const now=Date.parse(at)+125_000
  const lines=activityLines(run({live:{role:'bull_researcher',since:at,tools:[{name:'team_task_get',input:'{"taskId":"t1"}',done:false}]}}),label,now)
  const last=lines.at(-1)!
  assert.equal(last.live,true)
  assert.equal(last.text,'多头研究 正在工作 · 已用 2:05')
  assert.deepEqual(last.tools,[{name:'team_task_get',input:'{"taskId":"t1"}',done:false}])
  assert.equal(toolLabel('team_task_get'),'查看任务 · team_task_get')
  assert.equal(toolLabel('other'),'other')
  assert.equal(elapsed(undefined,now),'')
  assert.equal(elapsed(at,Date.parse(at)+3_723_000),'1:02:03')
  assert.equal(elapsed(at,Date.parse(at)-1),'')
})

test('gathered evidence steps and gaps read plainly',async()=>{
  const {missingKinds}=await import('../../src/ui/research-activity.ts')
  const lines=activityLines(run({timeline:[
    {id:'1',kind:'evidence_collected',at,category:'fundamentals',outcome:'ok',count:3,source:'TradingAgents-AShare Cloud'},
    {id:'2',kind:'evidence_collected',at,category:'announcements',outcome:'none',count:0},
    {id:'3',kind:'evidence_collected',at,category:'news',outcome:'unavailable',count:0},
    {id:'4',kind:'evidence_collected',at,category:'holders',outcome:'ok',count:10,source:'TradingAgents-AShare Cloud'},
  ]}),label)
  assert.deepEqual(lines.map(l=>l.text),['取财务业绩：3 条（TradingAgents-AShare Cloud）','取公司公告：这段时间没有','取新闻：来源暂时取不到，研究照常进行','取股东结构：已取到（TradingAgents-AShare Cloud）'])
  assert.deepEqual(missingKinds(run({coverage:{market:'available',news:'missing',announcements:'missing'}})),['新闻','公司公告'])
  assert.deepEqual(missingKinds(run()),[])
})

test('a cloud problem during gathering is one plain line',async()=>{
  const {cloudNote,stanceNames,disclaimer}=await import('../../src/ui/research-activity.ts')
  const lines=activityLines(run({timeline:[{id:'1',kind:'cloud_error',at,code:'CLOUD_UNAVAILABLE'}]}),label)
  assert.deepEqual(lines.map(l=>l.text),['云端数据服务暂时不可用，部分资料没取到，研究照常进行'])
  assert.match(cloudNote('CLOUD_SOMETHING'),/没能回答/)
  assert.deepEqual(stanceNames,{bullish:'偏多',neutral:'中性',bearish:'偏空'})
  assert.equal(disclaimer,'仅为研究参考，不构成投资建议。')
})

test('the report copies as Markdown with the stance first and the disclaimer last',async()=>{
  const {reportMarkdown}=await import('../../src/ui/research-activity.ts')
  const product=(role:string,stage:'research'|'risk'|'trader',text:string)=>({role,stage,title:role,text,evidenceIds:['E1']})
  const finished=run({status:'completed',stage:'complete',asOf:'2026-03-09',researchQuestion:'现金流\n怎么样',coverage:{news:'missing'},report:{kind:'published',outcome:'rejected',
    synthesis:product('research_manager','research','综合判断'),risk:{...product('risk_judge','risk','风险评估'),limitations:['缺少行业数据']},
    proposal:{...product('trader','trader','偏空的理由'),stance:'bearish',basis:['毛利率下降'],risks:['回购可能托底']}}})
  const md=reportMarkdown(finished,label,s=>s==='rejected'?'复核未通过':s)!
  assert.equal(md.split('\n')[0],'# 600000.SH · 研究截至 2026-03-09')
  assert.match(md,/> 现金流 怎么样/)
  assert.match(md,/## 研究结论：偏空\n\n偏空的理由\n\n\*\*主要依据\*\*\n\n- 毛利率下降/)
  assert.match(md,/\*\*风险点\*\*\n\n- 回购可能托底/)
  assert.match(md,/## 风控 · 复核未通过\n\n风险评估/)
  assert.match(md,/- 缺少行业数据/)
  assert.match(md,/本次研究缺少：新闻。/)
  assert.ok(md.endsWith('仅为研究参考，不构成投资建议。'))
  assert.ok(!/买入|卖出|目标价|止损/.test(md))
  assert.equal(reportMarkdown(run(),label,s=>s),null)
})

test('unverified figures are named where they were written, in the panel and in the copied report',async()=>{
  const {auditLine,reportMarkdown,unverifiedIn,unverifiedNote}=await import('../../src/ui/research-activity.ts')
  const base={title:'t',evidenceIds:['E1','E2']}
  const synthesis={...base,role:'research_manager',stage:'research' as const,text:'估值约 25 倍，盈利稳健。',
    claims:[{text:'市盈率 TTM 21.35。',evidenceIds:['E1']},{text:'净利率 49.4%。',evidenceIds:['E2']}],
    audit:{figures:3,unverified:[{part:'text' as const,figure:'25 倍'},{part:'claim' as const,index:1,figure:'49.4%'}]}}
  const risk={...base,role:'risk_judge',stage:'risk' as const,text:'通过。',claims:[{text:'毛利率 91.29%。',evidenceIds:['E2']}],audit:{figures:1,unverified:[]}}
  const proposal={...base,role:'trader',stage:'trader' as const,text:'中性。',stance:'neutral' as const,basis:['股息率 3.5%'],risks:['估值偏高'],
    audit:{figures:1,unverified:[{part:'basis' as const,index:0,figure:'3.5%'}]}}
  assert.deepEqual(unverifiedIn(synthesis,'text'),['25 倍'])
  assert.deepEqual(unverifiedIn(synthesis,'claim',0),[])
  assert.deepEqual(unverifiedIn(synthesis,'claim',1),['49.4%'])
  assert.equal(unverifiedNote(['49.4%','3 倍']),'未在引用证据中找到：49.4%、3 倍')
  assert.equal(auditLine(synthesis),'数字核对：3 个数字，2 个未在引用证据中找到')
  assert.equal(auditLine(risk),'数字核对：1 个数字，都能在引用证据中找到')
  assert.equal(auditLine({...risk,audit:{figures:9,worked:1,unverified:[]}}),'数字核对：9 个数字，1 个按文中写明的算式算出，其余都能在引用证据中找到')
  // No figures, or a product from before the check: nothing to say.
  assert.equal(auditLine({...risk,audit:{figures:0,unverified:[]}}),null)
  assert.equal(auditLine({...risk,audit:undefined}),null)
  const md=reportMarkdown(run({status:'completed',stage:'complete',report:{kind:'published',outcome:'approved_for_research',synthesis,risk,proposal}}),label,s=>s)!
  assert.match(md,/- 股息率 3\.5% ⚠ 未在引用证据中找到：3\.5%\n\n\*\*风险点\*\*\n\n- 估值偏高\n\n数字核对：1 个数字，1 个未在引用证据中找到。/)
  assert.match(md,/- 市盈率 TTM 21\.35。（E1）\n- 净利率 49\.4%。（E2） ⚠ 未在引用证据中找到：49\.4%/)
  assert.match(md,/数字核对：3 个数字，2 个未在引用证据中找到（正文：25 倍）。/)
  assert.match(md,/- 毛利率 91\.29%。（E2）\n\n数字核对：1 个数字，都能在引用证据中找到。/)
})

test('a figure whose evidence was only left out of the references is a note, not a warning',async()=>{
  const {auditLine,reportMarkdown,uncitedIn,uncitedNote,unverifiedIn}=await import('../../src/ui/research-activity.ts')
  const proposal={title:'t',evidenceIds:['E1'],role:'research_manager',stage:'research' as const,text:'小结。',basis:['毛利率 91.29%'],
    risks:['板块主力净流入 -14.81亿元，股息率 3.5%'],
    audit:{figures:3,unverified:[{part:'risk' as const,index:0,figure:'-14.81亿',elsewhere:['brd-4','brd-5']},{part:'risk' as const,index:0,figure:'3.5%'}]}}
  assert.deepEqual(unverifiedIn(proposal,'risk',0),['3.5%'])
  assert.deepEqual(uncitedIn(proposal,'risk',0),['-14.81亿（见 brd-4、brd-5）'])
  assert.deepEqual(uncitedIn(proposal,'basis',0),[])
  assert.equal(uncitedNote(['-14.81亿（见 brd-4）']),'出处没有列入引用：-14.81亿（见 brd-4）')
  assert.equal(auditLine(proposal),'数字核对：3 个数字，1 个未在引用证据中找到，1 个的出处没有列入引用')
  assert.equal(auditLine({...proposal,audit:{figures:3,unverified:[proposal.audit.unverified[0]!]}}),'数字核对：3 个数字，1 个的出处没有列入引用')
  const md=reportMarkdown(run({status:'completed',stage:'complete',report:{kind:'published',outcome:'approved_for_research',synthesis:proposal,proposal}}),label,s=>s)!
  assert.match(md,/- 板块主力净流入 -14\.81亿元，股息率 3\.5% ⚠ 未在引用证据中找到：3\.5%（出处没有列入引用：-14\.81亿（见 brd-4、brd-5））/)
})

test('the relay and the copied report follow the study\'s mode',async()=>{
  const {reportMarkdown,quickNote}=await import('../../src/ui/research-activity.ts')
  const analysts=[{role:'market_analyst',status:'completed'}]
  assert.deepEqual(relayOf(run({analysts,mode:'standard'}),label).seats.map(s=>s.role),
    ['market_analyst','bull_researcher','bear_researcher','research_manager','reviewer'])
  assert.equal(relayOf(run({analysts,mode:'standard'}),label).seats.at(-1)!.label,'复核')
  assert.deepEqual(relayOf(run({analysts:[],mode:'quick'}),label).seats.map(s=>s.role),['research_manager'])
  assert.equal(relayOf(run({analysts}),label).seats.at(-1)!.role,'risk_judge')
  const view={role:'research_manager',stage:'trader' as const,title:'t',text:'观点摘要',evidenceIds:['E1'],stance:'bullish' as const,basis:['依据'],risks:['风险']}
  const verdict={role:'reviewer',stage:'risk' as const,title:'t',text:'结论站得住',evidenceIds:['E1']}
  const done={status:'completed',stage:'complete'}
  const standard=reportMarkdown(run({...done,mode:'standard',report:{kind:'published',outcome:'approved_for_research',proposal:view,risk:verdict}}),label,()=>'通过')!
  assert.match(standard,/## 研究结论：偏多\n\n观点摘要/)
  assert.match(standard,/## 复核 · 通过\n\n结论站得住/)
  assert.doesNotMatch(standard,/研究总监 · 综合|风控/)
  const quick=reportMarkdown(run({...done,mode:'quick',report:{kind:'published',outcome:'unreviewed',proposal:view}}),label,s=>s)!
  assert.match(quick,/## 研究结论：偏多/)
  assert.ok(quick.includes(quickNote))
  // A study that concluded no direction is a summary with the points on each side.
  const {stance:_,...points}=view
  const plain=reportMarkdown(run({...done,mode:'standard',report:{kind:'published',outcome:'approved_for_research',proposal:points,risk:verdict}}),label,()=>'通过')!
  assert.match(plain,/## 研究小结\n\n观点摘要\n\n\*\*有利的论据\*\*\n\n- 依据\n\n\*\*不利的论据和风险\*\*\n\n- 风险/)
  assert.doesNotMatch(plain,/研究结论|偏多|中性|偏空|主要依据/)
  assert.doesNotMatch(quick,/复核 ·|风控 ·/)
  assert.ok(quick.endsWith('仅为研究参考，不构成投资建议。'))
})

test('a study by horizon: one analyst in the relay, and a report set out horizon by horizon',async()=>{
  const {reportMarkdown,pointGroups,claimGroups,horizonNote}=await import('../../src/ui/research-activity.ts')
  const names=(role:string)=>({desk_analyst:'分析师'} as Record<string,string>)[role]??label(role)
  const analysts=[{role:'desk_analyst',status:'completed'}]
  const relay=relayOf(run({analysts,mode:'standard'}),names)
  assert.deepEqual(relay.seats.map(s=>[s.role,s.label]),[['desk_analyst','分析师'],['bull_researcher','多头研究员'],['bear_researcher','空头研究员'],['research_manager','研究总监'],['reviewer','复核']])
  // The one analyst is not a team: its column is named for what it does.
  assert.deepEqual(teamFlow(run({analysts,mode:'standard'}),names).columns.map(c=>[c.title,c.nodes.length]),
    [['资料分析',1],['多空辩论',2],['综合观点',1],['独立复核',1]])
  const facts={role:'desk_analyst',stage:'analyst' as const,title:'t',text:'事实',evidenceIds:['E1','E2'],
    claims:[{text:'近 5 日主力净流入 3.2亿',evidenceIds:['E1'],horizon:'short' as const},{text:'毛利率连续三个季度上升',evidenceIds:['E2'],horizon:'long' as const},{text:'成交额放大',evidenceIds:['E1'],horizon:'short' as const}],
    audit:{figures:1,unverified:[{part:'claim' as const,index:0,figure:'3.2亿'}]}}
  const view={role:'research_manager',stage:'trader' as const,title:'t',text:'小结',evidenceIds:['E1'],basis:['资金流入','毛利率上升'],risks:['估值偏高 40倍'],
    views:[{horizon:'short' as const,basis:['资金流入'],risks:[]},{horizon:'long' as const,basis:['毛利率上升'],risks:['估值偏高 40倍']}],
    audit:{figures:1,unverified:[{part:'risk' as const,index:0,figure:'40倍'}]}}
  // The figure check names a point by its place in the flat list; the groups keep that place.
  assert.deepEqual(pointGroups(view),[{horizon:'short',basis:[{text:'资金流入',index:0}],risks:[]},
    {horizon:'long',basis:[{text:'毛利率上升',index:1}],risks:[{text:'估值偏高 40倍',index:0}]}])
  assert.deepEqual(claimGroups(facts).map(group=>[group.horizon,group.claims.map(row=>row.index)]),[['short',[0,2]],['long',[1]]])
  const {views:_,...flat}=view
  assert.deepEqual(pointGroups(flat).map(group=>[group.horizon,group.basis.length,group.risks.length]),[[undefined,2,1]])
  assert.deepEqual(claimGroups({...facts,claims:[{text:'x',evidenceIds:['E1']}]}).map(group=>group.horizon),[undefined])
  const verdict={role:'reviewer',stage:'risk' as const,title:'t',text:'结论站得住',evidenceIds:['E1']}
  const done={status:'completed',stage:'complete',mode:'standard' as const,products:[facts,view,verdict],
    report:{kind:'published' as const,outcome:'approved_for_research',proposal:view,risk:verdict}}
  const md=reportMarkdown(run({...done,horizons:['short','long']}),names,()=>'通过')!
  assert.match(md,/## 研究小结\n\n小结\n\n### 短期\n\n\*\*资料显示\*\*\n\n- 近 5 日主力净流入 3\.2亿（E1） ⚠ 未在引用证据中找到：3\.2亿\n- 成交额放大（E1）\n\n\*\*有利的论据\*\*\n\n- 资金流入\n\n### 中长期\n\n\*\*资料显示\*\*\n\n- 毛利率连续三个季度上升（E2）\n\n\*\*有利的论据\*\*\n\n- 毛利率上升\n\n\*\*不利的论据和风险\*\*\n\n- 估值偏高 40倍 ⚠ 未在引用证据中找到：40倍/)
  assert.doesNotMatch(md.split('\n')[0],/只看/)
  // A study of one horizon says so in its title.
  assert.equal(horizonNote({horizons:['long']}),'只看中长期')
  assert.match(reportMarkdown(run({...done,horizons:['long']}),names,()=>'通过')!.split('\n')[0],/ · 只看中长期$/)
  assert.equal(horizonNote({}),'')
})

test('a study made during a session is told from the one made after the close of the same day',async()=>{
  const {horizonNote,reportFile,reportMarkdown,studyDay}=await import('../../src/ui/research-activity.ts')
  const closed={name:'贵州茅台',symbol:'600519.SH',asOf:'2026-12-25'}
  const during={...closed,spot:{at:'2026-12-25T10:02:59+08:00',price:1500,pct:1.2}}
  assert.deepEqual([studyDay(closed),studyDay(during),studyDay({})],['2026-12-25','2026-12-25 盘中 10:02',''])
  assert.deepEqual([reportFile(closed),reportFile(during)],['贵州茅台-2026-12-25.md','贵州茅台-2026-12-25-盘中-1002.md'])
  assert.deepEqual([['intraday','short','long'],['intraday','short'],['intraday']].map(horizons=>horizonNote({horizons:horizons as never})),['','只看盘中和短期','只看盘中'])
  const views=(['intraday','short','long'] as const).map(horizon=>({horizon,basis:[horizon+'+'],risks:[horizon+'-']}))
  const view={role:'research_manager',stage:'trader' as const,title:'t',text:'小结',evidenceIds:['E1'],
    basis:views.flatMap(v=>v.basis),risks:views.flatMap(v=>v.risks),views}
  const md=reportMarkdown(run({...during,status:'completed',stage:'complete',mode:'quick' as const,horizons:['intraday','short','long'],products:[view],
    report:{kind:'published' as const,outcome:'unreviewed',proposal:view}}),label,()=>'')!
  assert.match(md.split('\n')[0],/研究截至 2026-12-25 盘中 10:02$/)
  assert.deepEqual([...md.matchAll(/^### (.+)$/gm)].map(m=>m[1]),['盘中','短期','中长期'])
})

test('the relay names who holds the baton now, in working order, and what it is doing',()=>{
  const analysts=[{role:'market_analyst',status:'completed'},{role:'fundamentals_analyst',status:'pending'}]
  const working=relayOf(run({analysts,live:{role:'bull_researcher',since:at,tools:[{name:'team_task_get',input:'',done:true},{name:'other_tool',input:'',done:false}]}}),label)
  assert.deepEqual(working.seats.map(s=>s.role),['market_analyst','fundamentals_analyst','bull_researcher','bear_researcher','research_manager','trader','risk_judge'])
  assert.deepEqual(working.seats.map(s=>s.state),['done','wait','live','wait','wait','wait','wait'])
  assert.equal(working.current?.label,'多头研究员')
  assert.equal(working.since,at)
  assert.deepEqual(working.lines.map(l=>l.text),['已查看任务','正在调用 other_tool'])
  assert.equal(working.gathering,false)
  assert.equal(seatName('market_analyst',label),'市场走势分析师')
  // Before any seat starts, the strip shows data being gathered, newest lines last.
  const early=relayOf({runId:'ta-y',status:'running',stage:'analyst',symbol:'600000.SH',analysts:[{role:'market_analyst',status:'pending'}],timeline:[
    {id:'1',kind:'reserved',at},{id:'2',kind:'evidence_collected',at,category:'valuation',outcome:'ok',count:58,source:'TradingAgents-AShare Cloud'}]},label)
  assert.equal(early.gathering,true)
  assert.equal(early.lines.at(-1)?.text,'取估值：58 条（TradingAgents-AShare Cloud）')
  // A finished study has every seat done and nobody working.
  const done=relayOf(run({status:'completed',analysts}),label)
  assert.ok(done.finished&&done.seats.every(s=>s.state==='done')&&!done.current)
})

test('the team is a graph: analysts, the two sides, then each seat alone, with an edge flowing into the seat at work',()=>{
  const analysts=[{role:'market_analyst',status:'completed'},{role:'news_analyst',status:'completed'}]
  const working=teamFlow(run({mode:'standard',analysts,live:{role:'bull_researcher',since:at,tools:[]},
    products:[{stage:'analyst',title:'t',role:'market_analyst',text:'均线向上，量能放大。后面还有一句',evidenceIds:[]}],
    timeline:[{id:'1',kind:'role_published',at,role:'news_analyst',stage:'analyst',excerpt:'这段时间没有新闻；所以不作判断'},
      {id:'2',kind:'role_claimed',at,role:'bull_researcher',stage:'research'}]}),label)
  assert.deepEqual(working.columns.map(c=>[c.title,c.nodes.map(n=>n.role+':'+n.state+':'+n.stage)]),[
    ['分析团队',['market_analyst:done:analyst','news_analyst:done:analyst']],
    ['多空辩论',['bull_researcher:live:research','bear_researcher:wait:research']],
    ['综合观点',['research_manager:wait:trader']],
    ['独立复核',['reviewer:wait:risk']]])
  // A seat that handed in shows the first clause of what it said; one at work or waiting shows none.
  assert.deepEqual(working.columns[0].nodes.map(n=>n.excerpt),['均线向上，量能放大','这段时间没有新闻'])
  assert.equal(working.columns[1].nodes[0].excerpt,undefined)
  const edge=(from:string,to:string)=>working.edges.find(e=>e.from===from&&e.to===to)
  assert.deepEqual(edge('market_analyst','bull_researcher'),{from:'market_analyst',to:'bull_researcher',kind:'feed',state:'flowing'})
  assert.equal(edge('market_analyst','bear_researcher')!.state,'idle')
  assert.deepEqual(edge('bull_researcher','bear_researcher'),{from:'bull_researcher',to:'bear_researcher',kind:'debate',state:'flowing'})
  assert.equal(edge('bull_researcher','research_manager')!.state,'idle')
  assert.equal(working.edges.length,2*2+1+2+1)
  // One that broke off has nobody at work: the seat it broke off on is said to have stopped.
  const broken=teamFlow(run({mode:'standard',status:'failed',analysts,live:{role:'bull_researcher',since:at,tools:[]},
    timeline:[{id:'1',kind:'role_claimed',at,role:'bull_researcher',stage:'research'},{id:'2',kind:'role_published',at,role:'bear_researcher',stage:'research'}]}),label)
  assert.deepEqual(broken.columns.flatMap(c=>c.nodes.map(n=>n.state)),['done','done','stopped','done','wait','wait'])
  assert.ok(broken.edges.every(e=>e.state!=='flowing'))
  // A finished study has every edge done; a quick one is a single seat with nothing to connect.
  const finished=teamFlow(run({mode:'full',status:'completed',analysts}),label)
  assert.ok(finished.edges.every(e=>e.state==='done'))
  assert.deepEqual(finished.columns.map(c=>c.title),['分析团队','多空辩论','综合观点','交易方案','风控裁决'])
  const quick=teamFlow(run({mode:'quick',analysts:[]}),label)
  assert.deepEqual([quick.columns.length,quick.edges.length],[1,0])
})

test('what a seat read on demand is a line of the study, by kind',()=>{
  const lines=activityLines(run({timeline:[
    {id:'1',kind:'evidence_read',at,role:'desk_analyst',category:'flow',count:2},
    {id:'2',kind:'evidence_read',at,role:'desk_analyst',category:'news',count:3},
    {id:'3',kind:'evidence_unread',at,role:'desk_analyst'},
    {id:'4',kind:'evidence_read',at,role:'desk_analyst',category:'bars',count:1},
    {id:'5',kind:'evidence_read',at,role:'desk_analyst',category:'fin',count:2},
    {id:'6',kind:'evidence_read',at,role:'desk_analyst',category:'brd',count:4},
    {id:'7',kind:'evidence_read',at,role:'desk_analyst',category:'tape',count:1},
  ]}),label)
  // Prices, money flow and the market are stretches of sessions and are not counted; the rest are counted in their own unit.
  const who=label('desk_analyst')
  assert.deepEqual(lines.map(l=>l.text),[who+' 取用资金流向',who+' 取用新闻 3 条',who+' 没有另取资料，后面各席改读全部资料',
    who+' 取用逐日行情',who+' 取用财务业绩 2 期',who+' 取用所属板块 4 个',who+' 取用tape 1 条'])
  assert.equal(toolLabel('ta_evidence'),'取资料 · ta_evidence')
})

test('a seat that waits for its model is said to wait wherever it is shown at work',()=>{
  const waiting=run({status:'running',mode:'standard',timeline:[{id:'1',kind:'role_claimed',at,role:'bull_researcher',stage:'research'},
    {id:'2',kind:'role_waiting',at,role:'bull_researcher',stage:'research',seconds:30}],live:{role:'bull_researcher',since:at,tools:[]}})
  const {current}=relayOf(waiting,label)
  assert.deepEqual([current?.role,current?.state,current?.awaiting],['bull_researcher','live',true])
  assert.equal(teamFlow(waiting,label).columns.flatMap(c=>c.nodes).find(n=>n.role==='bull_researcher')?.awaiting,true)
  const back=run({...waiting,timeline:[...waiting.timeline!,{id:'3',kind:'role_claimed',at,role:'bull_researcher',stage:'research'}]})
  assert.equal(relayOf(back,label).current?.awaiting,undefined)
})
