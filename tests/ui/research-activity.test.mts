import assert from 'node:assert/strict'
import test from 'node:test'
import {activityLines,elapsed,toolLabel} from '../../src/ui/research-activity.ts'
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
