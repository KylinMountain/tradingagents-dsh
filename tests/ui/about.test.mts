import assert from 'node:assert/strict'
import test from 'node:test'
import {aboutLinks} from '../../src/ui/about.ts'

test('the settings say who keeps the plugin and where to report a problem, each by a link to the project',()=>{
  assert.deepEqual(aboutLinks.map(link=>link.name),['项目主页','维护者','反馈问题'])
  for(const link of aboutLinks){
    assert.match(link.href,/^https:\/\/github\.com\/KylinMountain(\/tradingagents-dsh(\/issues\/new)?)?$/)
    assert.ok(link.text.trim())
  }
})
