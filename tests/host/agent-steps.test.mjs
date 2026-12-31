import assert from 'node:assert/strict'
import test from 'node:test'
import {agentSteps} from '../../src/host/agent-steps.mjs'

test('each tool called is one line in its order, with what came of it',()=>{
  const steps=agentSteps(), id='question-0001'
  assert.equal(steps.of(id),undefined)
  steps.start(id,'ta_screen_fields',{})({available:true,fields:['a','b']})
  steps.start(id,'ta_read_boards',{board:'白酒'})({available:true})
  const where=[{field:'pb',max:2},{field:'total_mv',max:200}]
  steps.start(id,'ta_screen_stocks',{name:'小市值',where})({available:false,problems:['x']})
  const end=steps.start(id,'ta_screen_stocks',{name:'小市值',where})
  assert.deepEqual(steps.of(id).at(-1),{text:'按 2 个条件筛选：小市值',state:'doing'})
  end({available:true,total:23,saved:true,runsDaily:'On: 收盘后'})
  steps.start(id,'ta_read_stock',{symbol:'600519.SH'})({available:false,code:'TOO_MANY_STOCKS'})
  steps.start(id,'ta_read_news',{})()
  // Opening the reply is no work of its own.
  steps.start(id,'ta_respond',{})({publicReply:true})
  assert.deepEqual(steps.of(id),[
    {text:'查看可用的条件',state:'done',found:'2 项'},{text:'读板块：白酒',state:'done'},
    {text:'按 2 个条件筛选：小市值',state:'failed',found:'条件没写对，重新整理'},
    {text:'按 2 个条件筛选：小市值',state:'done',found:'选出 23 只，已保存，每天自动筛选'},
    {text:'读个股数据：600519',state:'failed',found:'一次最多读这么多只'},{text:'读今日资讯',state:'failed',found:'没有取到'}])
  assert.equal(steps.of('question-0002'),undefined)
})

test('a rule not turned on yet is not said to be, odd arguments break nothing, and old messages are let go',()=>{
  const steps=agentSteps()
  steps.start('a','ta_screen_stocks',{name:7,where:'x'})({available:true,total:1,saved:true,runsDaily:'Not on yet.'})
  steps.start('a','ta_screen_fields',{})({available:true})
  assert.deepEqual(steps.of('a'),[{text:'按范围筛选',state:'done',found:'选出 1 只，已保存'},{text:'查看可用的条件',state:'done'}])
  for(let i=0;i<60;i++)steps.start('a','ta_read_news',{})({})
  assert.equal(steps.of('a').length,40)
  for(let i=0;i<50;i++)steps.start('m'+i,'ta_read_news',{})({})
  assert.equal(steps.of('a'),undefined)
})
