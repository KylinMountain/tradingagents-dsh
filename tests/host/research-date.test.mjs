import assert from 'node:assert/strict'
import test from 'node:test'
import {studyDatePolicy,resolveStudyDate} from '../../src/host/research-date.mjs'
test('omitted date uses Shanghai day of receipt, not the browser or UTC date',()=>{
  const text='我想要分析一下 拓维信息'
  const before=studyDatePolicy(text,'2026-12-17T15:59:59.999Z')
  const after=studyDatePolicy(text,'2026-12-17T16:00:00.000Z')
  assert.deepEqual(resolveStudyDate(before),{ok:true,asOf:'2026-12-17'})
  assert.deepEqual(resolveStudyDate(after),{ok:true,asOf:'2026-12-18'})
  assert.equal(resolveStudyDate(after,'2026-12-17').code,'DATE_NOT_REQUESTED')
})
test('only an actual requested historical date can override the default',()=>{
  const historical=studyDatePolicy('按照 2026年12月15日 研究拓维信息','2026-12-17T16:00:00.000Z')
  assert.deepEqual(resolveStudyDate(historical,'2026-12-15'),{ok:true,asOf:'2026-12-15'})
  assert.equal(resolveStudyDate(historical,'2026-02-29').code,'INVALID_RESEARCH_DATE')
  assert.deepEqual(resolveStudyDate(studyDatePolicy('分析昨天的拓维信息','2026-12-17T16:00:00.000Z'),'2026-12-17'),
    {ok:true,asOf:'2026-12-17'})
  assert.equal(resolveStudyDate(studyDatePolicy('分析2026-12-19的拓维信息','2026-12-17T16:00:00.000Z'),'2026-12-19').code,
    'DATE_IN_FUTURE')
})

test('an explicit cutoff binds missing arguments and rejects today or another date',()=>{
  const accepted='2026-12-17T16:00:00Z'
  for(const text of [
    '用 2026-01-05 的资料研究浦发银行',
    'New research for 浦发银行, as of 2026/1/5; reference 2026-01-03',
    '截至 ２０２６年１月５日研究浦发银行，参考 2026.1.3 的公告',
    '以 2026-01-05 为截止，参考 2026-01-03 的披露',
    '截止到「2026-01-05」，参考 2026-01-03 的披露',
  ]){
    const date=studyDatePolicy(text,accepted)
    assert.deepEqual(resolveStudyDate(date),{ok:true,asOf:'2026-01-05'})
    assert.deepEqual(resolveStudyDate(date,'2026-01-05'),{ok:true,asOf:'2026-01-05'})
    assert.equal(resolveStudyDate(date,date.today).code,'DATE_CONFLICT')
    assert.equal(resolveStudyDate(date,'2026-01-03').code,'DATE_CONFLICT')
  }
})

test('a news publication date does not shift the requested study day',()=>{
  const accepted='2026-12-17T16:00:00Z', today='2026-12-18'
  for(const text of [
    '看了 2026-01-05 发布的新闻，帮我按今天研究茅台',
    '看了 2026-01-05 发布的新闻，帮我研究茅台',
    '截至今天研究茅台，参考 2026-01-05 的报道',
  ]){
    const policy=studyDatePolicy(text,accepted)
    assert.equal(resolveStudyDate(policy).asOf,today)
    assert.equal(resolveStudyDate(policy,'2026-01-05').ok,false)
  }
  const policy=studyDatePolicy('截至 2026-01-05，按 2026-01-03 分析所需资料',accepted)
  assert.equal(resolveStudyDate(policy).asOf,'2026-01-05')
})

test('ambiguous, invalid and future user dates block admission even when the tool omits asOf',()=>{
  const accepted='2026-12-17T16:00:00Z'
  const cases=[
    ['参考 2026-01-05 和 2026-01-06 的资料研究浦发银行','DATE_NEEDS_CLARIFICATION'],
    ['截止到 2026-01-05 或者 2026-01-06 研究浦发银行','DATE_NEEDS_CLARIFICATION'],
    ['as of 2026-01-05 or 2026-01-06','DATE_NEEDS_CLARIFICATION'],
    ['截止到前一交易日，不猜休市','DATE_NEEDS_CLARIFICATION'],
    ['用 1月5日 的资料研究浦发银行','DATE_NEEDS_CLARIFICATION'],
    ['用 2026-01 的资料研究浦发银行','DATE_NEEDS_CLARIFICATION'],
    ['截至上周末研究浦发银行','DATE_NEEDS_CLARIFICATION'],
    ['截至 2026-02-29 研究浦发银行','INVALID_RESEARCH_DATE'],
    ['截至 2026-1-335 研究浦发银行','INVALID_RESEARCH_DATE'],
    ['研究 2026年01/05 的浦发银行','INVALID_RESEARCH_DATE'],
    ['分析明天的浦发银行','DATE_IN_FUTURE'],
    ['按 2026-12-19 研究浦发银行','DATE_IN_FUTURE'],
  ]
  for(const [text,code] of cases){
    const policy=studyDatePolicy(text,accepted)
    assert.equal(resolveStudyDate(policy).code,code,text)
    assert.equal(resolveStudyDate(policy,policy.today).code,code,text)
  }
})

test('relative dates use the Shanghai receipt day and repeated dates are not ambiguous',()=>{
  const before='2026-12-17T15:59:59.999Z', after='2026-12-17T16:00:00.000Z'
  const request=when=>studyDatePolicy('分析截至昨天的浦发银行',when)
  assert.equal(resolveStudyDate(request(before)).asOf,'2026-12-16')
  assert.equal(resolveStudyDate(request(after)).asOf,'2026-12-17')
  assert.equal(resolveStudyDate(studyDatePolicy('按前天（2026-12-16）分析浦发银行',after)).asOf,'2026-12-16')
  assert.equal(resolveStudyDate(studyDatePolicy('Research day before yesterday',after)).asOf,'2026-12-16')
  assert.equal(resolveStudyDate(studyDatePolicy('截至上周五研究浦发银行','2026-12-20T15:59:59Z')).asOf,'2026-12-11')
  assert.equal(resolveStudyDate(studyDatePolicy('截至上周五研究浦发银行','2026-12-20T16:00:00Z')).asOf,'2026-12-18')
  assert.equal(resolveStudyDate(studyDatePolicy('Non-stock text containing tomorrowland',after)).asOf,'2026-12-18')
})

test('price decimals and ordinary weekly scope do not become cutoff candidates',()=>{
  const accepted='2026-12-17T16:00:00Z'
  for(const text of [
    '帮我研究茅台，我买入成本 1385.25',
    '帮我分析茅台，成本 2026.05 元',
    '帮我研究茅台，看看本周有什么变化',
  ]){
    const policy=studyDatePolicy(text,accepted)
    assert.equal(policy.code,null,text)
    assert.deepEqual(resolveStudyDate(policy),{ok:true,asOf:'2026-12-18'},text)
  }
  for(const text of ['截至 2026.05 研究茅台','截至上周末研究茅台','截至上一个交易日研究茅台']){
    assert.equal(resolveStudyDate(studyDatePolicy(text,accepted)).code,'DATE_NEEDS_CLARIFICATION',text)
  }
  assert.equal(resolveStudyDate(studyDatePolicy('截至 2026.05.01 研究茅台，看看本周有没有变化',accepted)).asOf,'2026-05-01')
})
