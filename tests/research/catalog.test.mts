import assert from 'node:assert/strict'
import { test } from 'node:test'
import { composeTradingTeam, renderRoleAssignment } from '../../src/research/compose.mts'
import { tradingRoles, defaultAnalystIds, deskAnalystId } from '../../src/research/catalog.mts'

test('seven analysts by desk, the one analyst of a study by horizon, eight downstream seats and the reviewer', () => {
  assert.equal(defaultAnalystIds.length,7)
  // The one analyst is not a seat to choose among the seven: it always has its preset.
  assert.ok(!defaultAnalystIds.includes(deskAnalystId))
  assert.equal(tradingRoles.length,17)
  assert.equal(tradingRoles.at(-1)?.id,'reviewer')
  const rows = composeTradingTeam(tradingRoles,defaultAnalystIds)[0].insert
  assert.equal(rows.length,18)
  const delegation = rows[0].config.plugins
  assert.equal(delegation.length,17)
  assert.ok(rows.some(row => row.id === 'ta-' + deskAnalystId))
  assert.ok(delegation.every(row => row.config.provider === 'spawn' && row.config.agentPreset &&
    row.config.maxDepth === 1 && !('allowedAgentPresets' in row.config)))
})

test('only selected analyst seats get DSH presets / tools; downstream seats remain', () => {
  const rows = composeTradingTeam(tradingRoles,['market_analyst'])[0].insert
  const names = rows[0].config.plugins.map(row => row.id)
  assert.equal(names.length,11)
  assert.ok(names.includes('ta_delegate_' + deskAnalystId))
  assert.ok(names.includes('ta_delegate_reviewer'))
  assert.ok(names.includes('ta_delegate_market_analyst'))
  assert.ok(names.includes('ta_delegate_risk_judge'))
  assert.ok(!names.includes('ta_delegate_news_analyst'))
  assert.ok(!rows.some(row => row.id === 'ta-social_media_analyst'))
  // With none selected, as the plugin is built, no analyst by desk has a preset and the one analyst still does.
  const built = composeTradingTeam(tradingRoles,[])[0].insert[0].config.plugins.map(row => row.id)
  assert.equal(built.length,10)
  assert.ok(built.includes('ta_delegate_' + deskAnalystId) && !built.some(id => /_(market|news|fundamentals|macro|smart_money|volume_price|social_media)_analyst$/.test(id)))
  assert.throws(() => composeTradingTeam(tradingRoles,['trader']))
})

test('standalone role task pins evidence and excludes unassigned input fields', () => {
  const role = tradingRoles.find(row => row.id === 'market_analyst')
  assert.ok(role)
  const digest = '1'.repeat(64)
  const result = renderRoleAssignment(role,digest,{trade_date:'2026-12-01',otherTeamDraft:'do not include'})
  assert.ok(result.includes(digest) && result.includes('market_analyst') && result.includes('market_report'))
  assert.ok(result.includes('2026-12-01') && result.includes('market_analyst.py'))
  assert.ok(!result.includes('otherTeamDraft') && !result.includes('do not include'))
  assert.throws(() => renderRoleAssignment(role,'unverified',{}))
})

test('projects flat or nested declared leaves and optional values without walking prototypes', () => {
  const role = {...tradingRoles[0], reads:['market_context.flow', 'focus_areas?', 'risk.secret'] }
  const inherited = Object.create({secret:'prototype secret'})
  const render = (state: Readonly<Record<string,unknown>>) => renderRoleAssignment(role,'a'.repeat(64),state)
  const output = render({market_context:{flow:'known inflow',ignored:'other-team draft'},focus_areas:['history'],risk:inherited})
  assert.match(output, /"market_context.flow":"known inflow"/)
  assert.match(output, /"focus_areas":\["history"\]/)
  assert.doesNotMatch(output, /other-team draft|prototype secret/)
  assert.match(render({'market_context.flow':'flat'}), /"market_context.flow":"flat"/)
  assert.throws(() => render({'market_context.flow':'flat',market_context:{flow:'nested'}}), /Ambiguous/)
  assert.throws(() => renderRoleAssignment({...role,reads:['market_context.__proto__.secret']},'a'.repeat(64),{}), /Unsafe/)
})
