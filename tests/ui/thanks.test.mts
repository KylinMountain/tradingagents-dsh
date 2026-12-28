import assert from 'node:assert/strict'
import test from 'node:test'
import {hueOf,initialOf,thanksGroups,thanksLayout} from '../../src/ui/thanks.ts'
import type {Sponsor} from '../../src/ui/data-api.ts'

const gift=(i:number):Sponsor=>({kind:'money',name:'赞助者'+i,day:'2026-12-01'})

test('a name has a disc of its first character and a colour of its own',()=>{
  assert.deepEqual(['张三','alice',' Bob ','😀笑','7号',''].map(initialOf),['张','A','B','😀','7','?'])
  assert.equal(hueOf('张三'),hueOf('张三'))
  assert.notEqual(hueOf('张三'),hueOf('李四'))
  for(const name of ['张三','alice','😀笑',''])assert.ok(Number.isInteger(hueOf(name))&&hueOf(name)>=0&&hueOf(name)<360)
})

test('the list is grouped by the way of supporting, and a long group folds until it is asked for',()=>{
  const quota:Sponsor={kind:'token',name:'乙',day:'2026-12-20',provider:'某模型服务'}
  const work:Sponsor={kind:'code',name:'丙',day:'2026-11-20',github:'coder',provider:'修了续跑'}
  const few=thanksLayout([quota,gift(1),work,gift(2)])
  assert.equal(few.total,4)
  assert.deepEqual(few.groups.map(g=>[g.kind,g.title,g.form,g.count,g.items,g.folded]),[
    ['code','开发贡献','faces',1,[work],0],['token','模型额度','cards',1,[quota],0],['money','资金赞助','wall',2,[gift(1),gift(2)],0]])
  // Only the groups with anyone in them are shown.
  assert.deepEqual(thanksLayout([gift(1)]).groups.map(g=>g.kind),['money'])
  assert.deepEqual(thanksLayout([]),{total:0,groups:[]})
  const limit=thanksGroups.find(g=>g.kind==='money')!.shown
  const many=[quota,...Array.from({length:limit+12},(_,i)=>gift(i))]
  const wall=thanksLayout(many).groups.find(g=>g.kind==='money')!
  assert.deepEqual([thanksLayout(many).total,wall.count,wall.items.length,wall.folded,wall.items[0]],[limit+13,limit+12,limit,12,gift(0)])
  const opened=thanksLayout(many,new Set(['money'])).groups.find(g=>g.kind==='money')!
  assert.deepEqual([opened.items.length,opened.folded],[limit+12,0])
})
