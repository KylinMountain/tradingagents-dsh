import assert from 'node:assert/strict'
import test from 'node:test'
import { acceptProduct, nextAssignments, openRun, readRunProducts, type RunProducts } from '../../src/research/run-products.mts'

const port = { read: async () => ({ version: 'fixture', items: [{ id: 'e1', summary: '市盈率 21.35' }] }) }
const open = (extra: object = {}) => openRun('owner', { runId: 'run-flow', symbol: '600000.SH', asOf: '2026-01-05', ...extra }, port)
const claims = [{ text: 'Observed.', evidenceIds: ['e1'] }]
const view = (run: RunProducts, revision = 1, stance = 'neutral') => ({ kind: 'proposal', proposal: {
  ref: { runId: run.runId, evidenceVersion: run.evidenceVersion, revision }, symbol: run.symbol, evidenceIds: ['e1'],
  stance, summary: 'View.', basis: ['Basis'], risks: ['Risk'],
} })
const roles = (run: RunProducts) => nextAssignments(run).map(a => a.role)
/** Accepts every pending seat's product, in the order given, and returns the run. */
function hand(run: RunProducts, product: (role: string, revision: number) => unknown, order = (list: readonly ReturnType<typeof nextAssignments>[number][]) => list) {
  for (const a of order(nextAssignments(run))) run = acceptProduct(run, a, product(a.role, a.revision))
  return run
}
const report = () => ({ kind: 'report', text: 'Report.', claims })

test('a quick study is the research director reading the evidence, complete without a review', async () => {
  let run = await open({ flow: 'quick', selected: ['market_analyst'], rounds: 2 })
  assert.deepEqual(run.selected, [])
  assert.equal(run.rounds, undefined)
  assert.deepEqual(nextAssignments(run).map(a => [a.role, a.stage, a.revision]), [['research_manager', 'trader', 1]])
  // The director states the view; a report is not one.
  assert.throws(() => acceptProduct(run, nextAssignments(run)[0], report()), /Expected typed Trader proposal/)
  run = hand(run, () => view(run, 1, 'bullish'))
  assert.deepEqual(nextAssignments(run), [])
  const read = readRunProducts('owner', run.runId, run)
  assert.equal(read.status, 'unreviewed')
  assert.equal(read.stage, 'complete')
  assert.deepEqual(read.reports, { kind: 'published', proposal: view(run, 1, 'bullish').proposal })
})

test('a standard study runs bull and bear side by side, then the director and one reviewer', async () => {
  let run = await open({ flow: 'standard', selected: ['market_analyst', 'news_analyst'], rounds: 1 })
  assert.deepEqual(roles(run), ['market_analyst', 'news_analyst'])
  run = hand(run, report)
  assert.deepEqual(nextAssignments(run).map(a => [a.role, a.stage, a.slot]), [['bull_researcher', 'research', 0], ['bear_researcher', 'research', 1]])
  // Either side may hand in first.
  run = hand(run, report, list => [...list].reverse())
  assert.deepEqual(nextAssignments(run).map(a => [a.role, a.stage]), [['research_manager', 'trader']])
  run = hand(run, () => view(run))
  assert.deepEqual(nextAssignments(run).map(a => [a.role, a.stage]), [['reviewer', 'risk']])
  assert.throws(() => acceptProduct(run, nextAssignments(run)[0], report()), /Invalid role product/)
  run = hand(run, () => ({ kind: 'judgment', verdict: 'pass', text: 'Holds.', claims }))
  const read = readRunProducts('owner', run.runId, run)
  assert.equal(read.status, 'approved_for_research')
  assert.equal(read.reports.kind === 'published' && read.reports.judgment?.verdict, 'pass')
  // Nine seats with two analysts would be 2 + 2 + 1 + 1.
  assert.deepEqual(run.receipts.map(r => r.assignment.role),
    ['market_analyst', 'news_analyst', 'bear_researcher', 'bull_researcher', 'research_manager', 'reviewer'])
})

test('two debate rounds are two pairs; a reviewer may send the view back once', async () => {
  let run = await open({ flow: 'standard', selected: ['market_analyst'], rounds: 2 })
  run = hand(run, report)
  run = hand(run, report)
  assert.deepEqual(nextAssignments(run).map(a => [a.role, a.slot]), [['bull_researcher', 2], ['bear_researcher', 3]])
  // One side of a round still owed keeps the director waiting.
  run = acceptProduct(run, nextAssignments(run)[1], report())
  assert.deepEqual(roles(run), ['bull_researcher'])
  run = hand(run, report)
  run = hand(run, () => view(run))
  run = hand(run, () => ({ kind: 'judgment', verdict: 'revise', text: 'Too strong.', claims }))
  assert.equal(readRunProducts('owner', run.runId, run).status, 'revision_required')
  assert.deepEqual(nextAssignments(run).map(a => [a.role, a.stage, a.revision]), [['research_manager', 'trader', 2]])
  assert.throws(() => acceptProduct(run, nextAssignments(run)[0], view(run, 1)), /does not match the current run/)
  run = hand(run, () => view(run, 2))
  assert.deepEqual(nextAssignments(run).map(a => [a.role, a.revision]), [['reviewer', 2]])
  const again = hand(run, () => ({ kind: 'judgment', verdict: 'revise', text: 'Still too strong.', claims }))
  assert.equal(readRunProducts('owner', again.runId, again).status, 'revision_exhausted')
  assert.equal(readRunProducts('owner', again.runId, again).reports.kind, 'not_published')
  const rejected = hand(run, () => ({ kind: 'judgment', verdict: 'reject', text: 'Unsupported.', claims }))
  assert.equal(readRunProducts('owner', rejected.runId, rejected).status, 'rejected')
})

test('a study that concludes no direction is quick or standard, and its view carries no stance', async () => {
  await assert.rejects(open({ noStance: true }), /quick or standard/)
  await assert.rejects(open({ flow: 'quick', noStance: 'yes' }), /Invalid stance setting/)
  assert.equal(Object.hasOwn(await open({ flow: 'quick', noStance: false }), 'noStance'), false)
  let run = await open({ flow: 'quick', noStance: true })
  assert.equal(run.noStance, true)
  const { stance: _, ...plain } = view(run).proposal
  assert.throws(() => acceptProduct(run, nextAssignments(run)[0], view(run, 1, 'bullish')), /fields/)
  run = acceptProduct(run, nextAssignments(run)[0], { kind: 'proposal', proposal: plain })
  assert.deepEqual(readRunProducts('owner', run.runId, run).reports, { kind: 'published', proposal: plain })
  // The standard flow the same way, through its reviewer.
  let std = await open({ flow: 'standard', selected: ['market_analyst'], noStance: true })
  const points = (r: RunProducts, revision: number) => { const { stance: __, ...p } = view(r, revision).proposal; return { kind: 'proposal', proposal: p } }
  while (nextAssignments(std).length) std = hand(std, (role, revision) => role === 'research_manager' ? points(std, revision)
    : role === 'reviewer' ? { kind: 'judgment', verdict: 'pass', text: 'Fine.', claims } : report())
  const read = readRunProducts('owner', std.runId, std)
  assert.equal(read.status, 'approved_for_research')
  assert.equal(read.reports.kind === 'published' && Object.hasOwn(read.reports.proposal, 'stance'), false)
})

test('without a flow a study is the full team, as before; an unknown flow is refused', async () => {
  let run = await open({ selected: ['market_analyst'], rounds: 1 })
  assert.equal(Object.hasOwn(run, 'flow'), false)
  run = hand(run, report)
  assert.deepEqual(roles(run), ['bull_researcher'])
  run = hand(run, report)
  assert.deepEqual(roles(run), ['bear_researcher'])
  run = hand(run, report)
  assert.deepEqual(roles(run), ['research_manager'])
  run = hand(run, report)
  assert.deepEqual(nextAssignments(run).map(a => [a.role, a.stage]), [['trader', 'trader']])
  await assert.rejects(open({ flow: 'deep' }), /Unknown research flow/)
  await assert.rejects(open({ flow: 'standard', selected: [] }), /Select one to seven/)
})
