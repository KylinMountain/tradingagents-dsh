import test from 'node:test'
import assert from 'node:assert/strict'
import {heatColor,tiles} from '../../src/ui/heat.ts'

test('treemap uses proportional area, covers the viewport without overlap and preserves every id',()=>{
  for(const [w,h] of [[310,620],[1600,600]]){
    const input=Array.from({length:72},(_,i)=>({id:i,weight:1+i}))
    const layout=tiles(input,w,h)
    assert.equal(new Set(layout.map(x=>x.item.id)).size,input.length)
    const total=input.reduce((s,x)=>s+x.weight,0)
    for(const [i,a] of layout.entries()){
      assert.ok(Math.abs(a.w*a.h-w*h*a.item.weight/total)<1e-6)
      assert.ok(a.x>=0&&a.y>=0&&a.x+a.w<=w+1e-6&&a.y+a.h<=h+1e-6)
      for(const b of layout.slice(i+1))assert.ok(a.x+a.w<=b.x+1e-6||a.y+a.h<=b.y+1e-6||b.x+b.w<=a.x+1e-6||b.y+b.h<=a.y+1e-6)
    }
  }
  assert.notEqual(heatColor(undefined,5),heatColor(0,5))
  assert.notEqual(heatColor(-1,5),heatColor(1,5))
  assert.equal(heatColor(10,5),heatColor(5,5))
})
