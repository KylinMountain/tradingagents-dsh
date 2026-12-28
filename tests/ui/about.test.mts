import assert from 'node:assert/strict'
import test from 'node:test'
import {aboutLinks,qqGroup} from '../../src/ui/about.ts'
import {qqGroupCode} from '../../src/ui/about-qr.ts'

test('the settings say who keeps the plugin and where to report a problem, each by a link to the project',()=>{
  assert.deepEqual(aboutLinks.map(link=>link.name),['项目主页','维护者','反馈问题'])
  for(const link of aboutLinks){
    assert.match(link.href,/^https:\/\/github\.com\/KylinMountain(\/tradingagents-dsh(\/issues\/new)?)?$/)
    assert.ok(link.text.trim())
  }
})

test('the settings give the QQ group by its number, its link and a code small enough to carry in the page',()=>{
  assert.match(qqGroup.number,/^\d{5,12}$/)
  assert.match(qqGroup.href,/^https:\/\/qm\.qq\.com\/q\/[A-Za-z0-9]+$/)
  assert.match(qqGroupCode,/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/)
  assert.ok(qqGroupCode.length<40_000)
})

test('the two codes for a gift are pictures small enough to carry in the page',async()=>{
  const {wechatPayCode,alipayCode}=await import('../../src/ui/sponsor-codes.ts')
  for(const code of [wechatPayCode,alipayCode]){
    assert.match(code,/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/)
    assert.ok(code.length<50_000)
  }
  assert.notEqual(wechatPayCode,alipayCode)
})
