import assert from 'node:assert/strict'
import test from 'node:test'
import {activityLines,elapsed,relayOf,seatName,toolLabel} from '../../src/ui/research-activity.ts'
import type {TerminalRun} from '../../src/ui/terminal-model.ts'

const label=(role:string)=>({market_analyst:'市场走势',bull_researcher:'多头研究'} as Record<string,string>)[role]??role
const at='2026-03-09T08:00:00.000Z'
const run=(extra:Partial<TerminalRun>={}):TerminalRun=>({runId:'ta-x',status:'running',stage:'research',symbol:'600000.SH',timeline:[
  {id:'1',kind:'reserved',at},
  {id:'2',kind:'chart_ready',at,bars:240,through:'2026-03-06',source:'TradingAgents Cloud'},
  {id:'3',kind:'stage_claimed',at,stage:'analyst',round:1},
  {id:'4',kind:'role_claimed',at,role:'market_analyst',stage:'analyst'},
  {id:'5',kind:'role_published',at,role:'market_analyst',stage:'analyst',excerpt:'均线向上，量能放大。'},
  {id:'6',kind:'stage_claimed',at,stage:'research',round:2},
  {id:'7',kind:'unknown_kind',at},
],...extra})

test('research steps read as plain lines with the handed-in excerpt',()=>{
  const lines=activityLines(run(),label)
  assert.deepEqual(lines.map(l=>l.text),[
    '已受理研究请求','读取 600000.SH 日线 240 根，截至 2026-03-06（TradingAgents Cloud）','开始资料分析',
    '市场走势 开始工作','市场走势 已提交','开始多空辩论第 2 轮'])
  assert.equal(lines[4].excerpt,'均线向上，量能放大。')
  assert.equal(lines[3].excerpt,undefined)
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
    {id:'1',kind:'evidence_collected',at,category:'fundamentals',outcome:'ok',count:3,source:'TradingAgents Cloud'},
    {id:'2',kind:'evidence_collected',at,category:'announcements',outcome:'none',count:0},
    {id:'3',kind:'evidence_collected',at,category:'news',outcome:'unavailable',count:0},
  ]}),label)
  assert.deepEqual(lines.map(l=>l.text),['取财务业绩：3 条（TradingAgents Cloud）','取公司公告：这段时间没有','取新闻：来源暂时取不到，研究照常进行'])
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
    {id:'1',kind:'reserved',at},{id:'2',kind:'evidence_collected',at,category:'valuation',outcome:'ok',count:58,source:'TradingAgents Cloud'}]},label)
  assert.equal(early.gathering,true)
  assert.equal(early.lines.at(-1)?.text,'取估值：58 条（TradingAgents Cloud）')
  // A finished study has every seat done and nobody working.
  const done=relayOf(run({status:'completed',analysts}),label)
  assert.ok(done.finished&&done.seats.every(s=>s.state==='done')&&!done.current)
})
