import assert from 'node:assert/strict'
import test from 'node:test'
import {aboutLinks,qqGroup} from '../../src/ui/about.ts'
import {qqGroupCode} from '../../src/ui/about-qr.ts'

test('the settings give the site, the project, who keeps it and where to report a problem',()=>{
  assert.deepEqual(aboutLinks.map(row=>row.name),['官网','项目主页','维护者','反馈问题'])
  for(const row of aboutLinks){
    assert.ok(row.links.length>0)
    for(const link of row.links){
      assert.match(link.href,/^(https:\/\/ta\.xiruistar\.cn\/|https:\/\/github\.com\/KylinMountain(\/tradingagents-dsh(\/issues\/new)?)?|mailto:[^@\s]+@[^@\s]+)$/)
      assert.ok(link.text.trim())
    }
  }
  // the keeper is reached by mail first, and the address is written out so it can be copied where a mail link does nothing
  const keeper=aboutLinks.find(row=>row.name==='维护者')!.links
  assert.match(keeper[0].href,/^mailto:/)
  assert.equal(keeper[0].href,'mailto:'+keeper[0].text)
  assert.equal(keeper[1].href,'https://github.com/KylinMountain')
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
