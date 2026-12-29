import test from 'node:test'
import assert from 'node:assert/strict'
import {heatColor,mapPage,raised,tiles} from '../../src/ui/heat.ts'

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

test('on one map of several hundred boards the smallest can still be pointed at, and the order of size holds',()=>{
  const input=Array.from({length:379},(_,i)=>({id:i,weight:4200/(i+1)**1.2}))
  const shown=raised(input,1/(input.length*6)), layout=tiles(shown,1130,720)
  assert.equal(layout.length,379)
  assert.ok(Math.min(...layout.map(t=>t.w*t.h))>300)
  assert.ok(shown.every((t,i)=>!i||t.weight<=shown[i-1].weight))
  assert.equal(shown[0].weight,4200)
  // Without any figure at all nothing is divided by zero.
  assert.ok(raised([{weight:0},{weight:0}],.1).every(t=>t.weight===0))
})

test('the map shows the page of the stock picked, whatever a page holds, else the page turned to',()=>{
  const ids=Array.from({length:200},(_,i)=>'s'+i)
  assert.deepEqual([72,40,24].map(per=>mapPage(ids,per,1,'s100')),[1,2,4])
  assert.deepEqual([mapPage(ids,72,1),mapPage(ids,72,9),mapPage(ids,72,1,'gone'),mapPage([],72,3),mapPage(ids,Infinity,0)],[1,2,1,0,0])
})
