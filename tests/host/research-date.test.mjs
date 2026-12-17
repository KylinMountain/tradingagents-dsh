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
