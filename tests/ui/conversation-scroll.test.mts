import assert from 'node:assert/strict'
import test from 'node:test'
import {followAfterScroll,scrollPosition} from '../../src/ui/conversation-scroll.ts'

const previous={scrollTop:2531,scrollHeight:3244,clientHeight:713}

test('a delayed scroll from an own write cannot turn late report growth into user scrolling',()=>{
  const larger={...previous,scrollHeight:4256}
  assert.equal(followAfterScroll(true,previous,larger),true)
  assert.equal(followAfterScroll(true,larger,{...larger,scrollTop:3543}),true)
  assert.equal(followAfterScroll(true,larger,{...larger,clientHeight:512}),true)
})

test('manual reading pauses follow and deliberate return to the bottom resumes it',()=>{
  const up={...previous,scrollTop:1700}
  assert.equal(followAfterScroll(true,previous,up),false)
  assert.equal(followAfterScroll(false,up,{scrollTop:3299,scrollHeight:4843,clientHeight:713}),false)
  assert.equal(followAfterScroll(false,up,{...previous,scrollTop:2510}),true)
})

test('unchanged offsets, hidden layout and observer initialization preserve the current follow state',()=>{
  assert.equal(followAfterScroll(true,null,previous),true)
  assert.equal(followAfterScroll(false,previous,previous),false)
  assert.equal(followAfterScroll(false,previous,{...previous,clientHeight:0,scrollTop:0}),false)
  assert.deepEqual(scrollPosition({...previous,unrelated:1} as typeof previous),previous)
})
