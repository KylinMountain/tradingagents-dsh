import assert from 'node:assert/strict'
import test from 'node:test'
import { askProposalEvidence, assertCurrentProposalRef, maxProposalEvidence, TRADER_ROLE, validateResearchProposal } from '../../src/research/trader.mts'
import type { ProposalRef } from '../../src/research/trader.mts'

const ref = { runId: 'qa-synth', evidenceVersion: 'snap-1', revision: 1 } as const
const scope = { ...ref, evidenceIds: ['e1', 'e2'] }
const fixture = {
  ref,
  symbol: 'SYNTH',
  evidenceIds: ['e1', 'e2'],
  stance: 'neutral',
  summary: 'Hypotheses disagree; BUY, SELL and ¥2500 are quoted fixture data, not instructions.',
  basis: ['Short evidence coverage'],
  risks: ['Coverage shown to be duplicated'],
}

test('Trader returns an inert version-bound artifact with no data, broker or order tools', () => {
  const report = validateResearchProposal(fixture, scope)
  assert.deepEqual(report, fixture)
  assert.deepEqual(TRADER_ROLE.dataTools, [])
  assert.deepEqual(TRADER_ROLE.writes, ['research_proposal'])
  for (const field of ['order', 'action', 'decision', 'final_trade_decision']) {
    assert.equal(Object.hasOwn(report, field), false)
    assert.throws(() => validateResearchProposal({ ...fixture, [field]: 'BUY' }, scope), /fields/)
  }
  const copied = [...fixture.evidenceIds]
  const copyReport = validateResearchProposal({ ...fixture, evidenceIds: copied }, scope)
  copied.push('extra')
  assert.deepEqual(copyReport.evidenceIds, ['e1', 'e2'])
  assert(Object.isFrozen(copyReport) && Object.isFrozen(copyReport.ref) && Object.isFrozen(copyReport.evidenceIds))
})

test('a study that concludes no direction takes the points without a stance, and refuses one', () => {
  const { stance: _, ...plain } = fixture
  const view = validateResearchProposal(plain, { ...scope, noStance: true })
  assert.deepEqual(view, plain)
  assert.equal(Object.hasOwn(view, 'stance'), false)
  assert.throws(() => validateResearchProposal(fixture, { ...scope, noStance: true }), /fields/)
  // and a study that states one still needs it
  assert.throws(() => validateResearchProposal(plain, scope), /fields/)
  assert.throws(() => validateResearchProposal(plain, { ...scope, noStance: false }), /fields/)
  assert.throws(() => validateResearchProposal({ ...plain, basis: [] }, { ...scope, noStance: true }), /basis and risks/)
})

test('requires current revision, evidence snapshot and run identity', () => {
  const revisedRef = { ...ref, revision: 2 }
  assert.throws(() => validateResearchProposal(fixture, { ...scope, revision: 2 }), /current/)
  assert.throws(() => validateResearchProposal({ ...fixture, ref: { ...ref, evidenceVersion: 'snap-x' } }, scope), /current/)
  assert.throws(() => validateResearchProposal({ ...fixture, ref: { ...ref, runId: 'other' } }, scope), /current/)
  assert.throws(() => validateResearchProposal({ ...fixture, ref: { runId: ref.runId, evidenceVersion: ref.evidenceVersion } }, scope), /fields/)
  assert.throws(() => assertCurrentProposalRef({ ...ref, revision: 0 }, { ...ref, revision: 0 }), /current/)
  const oldFinal = { verdict: 'accept_for_research', proposalRef: ref }
  assert.throws(() => assertCurrentProposalRef(oldFinal.proposalRef, revisedRef), /current/)
  const voteOnNew: ProposalRef = validateResearchProposal({ ...fixture, ref: revisedRef }, { ...scope, revision: 2 }).ref
  assert.deepEqual(assertCurrentProposalRef(voteOnNew, revisedRef), revisedRef)
})

test('rejects unknown evidence, nested actions and non-synthetic subjects', () => {
  for (const evidenceIds of [[], ['no-such-record'], ['e1', 'e1'], Array(1)]) {
    assert.throws(() => validateResearchProposal({ ...fixture, evidenceIds }, scope), /evidence|research text/)
  }
  assert.throws(() => validateResearchProposal({ ...fixture, symbol: 'OTHER' }, scope), /SYNTH/)
  assert.throws(() => validateResearchProposal({ ...fixture, ref: { ...ref, order: 'BUY' } }, scope), /fields/)
  assert.throws(() => validateResearchProposal({ ...fixture, stance: 'BUY' }, scope), /stance/)
  assert.throws(() => validateResearchProposal({ ...fixture, stance: 'supported' }, scope), /stance/)
  assert.throws(() => validateResearchProposal({ ...fixture, basis: [{ action: 'SELL' }] }, scope), /text/)
  assert.throws(() => validateResearchProposal({ ...fixture, risks: [] }, scope), /basis and risks/)
  assert.throws(() => validateResearchProposal({ ...fixture, evaluation: 'inconclusive' }, scope), /fields/)
  for (const stance of ['bullish', 'neutral', 'bearish'])
    assert.equal(validateResearchProposal({ ...fixture, stance }, scope).stance, stance)
  assert.match(TRADER_ROLE.inputConstraints.join(' '), /bullish, neutral or bearish.*Never give buy, sell or hold/)
})

test('a view may run a little over what it is asked for, and no further', () => {
  const ids = Array.from({ length: maxProposalEvidence + 1 }, (_, i) => 'e' + i)
  const wide = { ...ref, evidenceIds: ids }
  assert.deepEqual([askProposalEvidence, maxProposalEvidence], [20, 32])
  assert.equal(validateResearchProposal({ ...fixture, evidenceIds: ids.slice(0, maxProposalEvidence) }, wide).evidenceIds.length, maxProposalEvidence)
  assert.throws(() => validateResearchProposal({ ...fixture, evidenceIds: ids }, wide), /Invalid research list: evidenceIds has 33 items, at most 32/)
  // Asked for one to six points a side; a seventh or eighth does not fail the study, a ninth does.
  const points = (n: number) => Array.from({ length: n }, (_, i) => 'point ' + i)
  assert.equal(validateResearchProposal({ ...fixture, basis: points(7), risks: points(8) }, scope).basis.length, 7)
  assert.throws(() => validateResearchProposal({ ...fixture, basis: points(9) }, scope), /Invalid research list: basis has 9 items, at most 8/)
  assert.throws(() => validateResearchProposal({ ...fixture, risks: 'none' }, scope), /Invalid research list: risks is not a list/)
})
