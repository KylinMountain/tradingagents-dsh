import assert from 'node:assert/strict'
import test from 'node:test'
import { apply } from '../../src/host/research-scope.mjs'

function scope(config){
  const hidden=[], guards=[]
  apply({tools:{restrict(filter){assert.ok(!('allow' in filter));hidden.push(...filter.deny)},guard(check){guards.push(check)}}},config)
  const calls=name=>guards.every(check=>check({name})===undefined)
  return {hidden,calls}
}

test('only the seat that reads on demand is shown the evidence tool and may call it',()=>{
  const analyst=scope({role:'seat',evidence:true}), seat=scope({role:'seat'})
  assert.ok(!analyst.hidden.includes('ta_evidence')&&analyst.calls('ta_evidence'))
  assert.ok(seat.hidden.includes('ta_evidence')&&!seat.calls('ta_evidence'))
  // Neither is shown the coordinator's and the conversation's tools, and neither may call them.
  for(const s of [analyst,seat])for(const name of ['ta_research_step','ta_read_research','ta_read_market','ta_read_boards','ta_read_news','ta_read_intraday','ta_read_stock','ta_read_watchlist','ta_screen_fields','ta_screen_stocks','ta_read_trades','ta_add_trade','ta_enqueue_research','ta_respond','ta_read_book','cua_run_code','team_task_update']){
    assert.ok(s.hidden.includes(name),name)
    assert.equal(s.calls(name),false,name)
  }
  assert.ok(analyst.calls('team_task_get')&&seat.calls('team_task_list')&&!analyst.calls('bash'))
})

test('the coordinator and the conversation keep their tools and do not read evidence',()=>{
  const coordinator=scope({role:'coordinator',delegationTools:[]}), conversation=scope({role:'conversation'})
  assert.ok(coordinator.calls('ta_research_step')&&coordinator.hidden.includes('ta_evidence')&&!coordinator.calls('ta_evidence'))
  assert.ok(!coordinator.hidden.includes('ta_research_step'))
  assert.ok(conversation.calls('ta_respond')&&conversation.calls('ta_read_research')&&conversation.calls('ta_read_market')&&!conversation.calls('ta_research_step'))
  for(const name of ['ta_read_boards','ta_read_news','ta_read_intraday','ta_read_stock','ta_read_watchlist','ta_screen_fields','ta_screen_stocks','ta_read_trades','ta_add_trade','ta_read_book'])assert.ok(conversation.calls(name)&&!coordinator.calls(name),name)
  assert.deepEqual(conversation.hidden.sort(),['ta_evidence','ta_research_step'])
})
