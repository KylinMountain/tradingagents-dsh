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

test('a study by horizon has one analyst, claims that name their horizon and a view kept apart by horizon', async () => {
  // Any flow can be by horizon: the full flow too has the one analyst then.
  assert.deepEqual([(await open({ horizons: ['long', 'short'] })).selected, (await open({ horizons: ['long', 'short'] })).horizons, (await open({ horizons: ['short'] })).flow],
    [['desk_analyst'], ['short', 'long'], undefined])
  for (const wrong of [[], ['short', 'short'], ['week'], 'short', ['short', 'long', 'short']])
    await assert.rejects(open({ flow: 'standard', horizons: wrong }), /short term/)
  // The roster is the one analyst whatever was selected, and the horizons are kept short first.
  let run = await open({ flow: 'standard', selected: ['market_analyst', 'news_analyst'], horizons: ['long', 'short'], noStance: true, rounds: 1 })
  assert.deepEqual(run.selected, ['desk_analyst'])
  assert.deepEqual(run.horizons, ['short', 'long'])
  assert.deepEqual(roles(run), ['desk_analyst'])
  const tagged = (...horizons: string[]) => ({ kind: 'report', text: 'Report.', claims: horizons.map(horizon => ({ text: 'Observed.', evidenceIds: ['e1'], horizon })) })
  const analyst = nextAssignments(run)[0]
  // With two horizons a claim that names none cannot be sorted, and one that names another is not of this study.
  assert.throws(() => acceptProduct(run, analyst, report()), /Invalid claims/)
  assert.throws(() => acceptProduct(run, analyst, tagged('short', 'week')), /Invalid claims/)
  assert.throws(() => acceptProduct(run, analyst, tagged(...Array(13).fill('short'))), /Invalid claims/)
  run = acceptProduct(run, analyst, tagged(...Array(6).fill('short'), ...Array(6).fill('long')))
  assert.equal(run.receipts[0].product.kind === 'report' && run.receipts[0].product.claims?.[11].horizon, 'long')
  assert.deepEqual(roles(run), ['bull_researcher', 'bear_researcher'])
  run = hand(run, () => tagged('short', 'long'))
  assert.deepEqual(roles(run), ['research_manager'])
  const ref = { runId: run.runId, evidenceVersion: run.evidenceVersion, revision: 1 }
  const byHorizon = (views: unknown) => ({ kind: 'proposal', proposal: { ref, symbol: run.symbol, evidenceIds: ['e1'], summary: 'Summary.', views } })
  const short = { horizon: 'short', basis: ['Flow in.'], risks: ['Thin volume.'] }, long = { horizon: 'long', basis: ['Margin up.'], risks: [] }
  const director = nextAssignments(run)[0]
  // One entry for each horizon of the study, no flat lists beside them, and no horizon left without a point.
  assert.throws(() => acceptProduct(run, director, byHorizon([short])), /one entry for each horizon/)
  assert.throws(() => acceptProduct(run, director, byHorizon([short, { ...short }])), /Unknown or repeated horizon/)
  assert.throws(() => acceptProduct(run, director, byHorizon([short, { horizon: 'long', basis: [], risks: [] }])), /no points/)
  assert.throws(() => acceptProduct(run, director, { kind: 'proposal', proposal: { ...byHorizon([short, long]).proposal, basis: ['x'], risks: ['y'] } }), /Unexpected or missing/)
  assert.throws(() => acceptProduct(run, director, byHorizon([short, { ...long, basis: Array(7).fill('Point.') }])), /at most 6/)
  run = acceptProduct(run, director, byHorizon([long, short]))
  const stated = run.receipts.at(-1)!.product
  assert.ok(stated.kind === 'proposal')
  // The views are stored short first, and the flat lists every older reader uses are the same points in that order.
  assert.deepEqual(stated.proposal.views, [short, long])
  assert.deepEqual(stated.proposal.basis, ['Flow in.', 'Margin up.'])
  assert.deepEqual(stated.proposal.risks, ['Thin volume.'])
  // The reviewer's claims need no horizon: a judgment is about the view as a whole.
  assert.deepEqual(roles(run), ['reviewer'])
  run = hand(run, () => ({ kind: 'judgment', verdict: 'pass', text: 'Fine.', claims }))
  const read = readRunProducts('owner', run.runId, run)
  assert.equal(read.status, 'approved_for_research')
  assert.deepEqual(read.reports.kind === 'published' && 'proposal' in read.reports && read.reports.proposal.views, [short, long])
})

test('the session under way is a horizon of its own, with its own claims and its own points', async () => {
  let run = await open({ flow: 'standard', horizons: ['long', 'intraday', 'short'], noStance: true, rounds: 1 })
  assert.deepEqual(run.horizons, ['intraday', 'short', 'long'])
  const tagged = (each: number) => ({ kind: 'report', text: 'Report.', claims: ['intraday', 'short', 'long'].flatMap(horizon =>
    Array.from({ length: each }, () => ({ text: 'Observed.', evidenceIds: ['e1'], horizon }))) })
  // Five claims a horizon is what a seat is asked for at most, and a sixth is let through.
  assert.throws(() => acceptProduct(run, nextAssignments(run)[0], tagged(7)), /Invalid claims/)
  run = acceptProduct(run, nextAssignments(run)[0], tagged(6))
  run = hand(run, () => tagged(5))
  const views = [{ horizon: 'intraday', basis: ['Above the open.'], risks: ['Breadth is weak.'] }, { horizon: 'short', basis: ['Flow in.'], risks: [] }, { horizon: 'long', basis: [], risks: ['Dear.'] }]
  const proposal = { ref: { runId: run.runId, evidenceVersion: run.evidenceVersion, revision: 1 }, symbol: run.symbol, evidenceIds: ['e1'], summary: 'Summary.' }
  // A view that folds the session into the short term is refused.
  assert.throws(() => acceptProduct(run, nextAssignments(run)[0], { kind: 'proposal', proposal: { ...proposal, views: views.slice(1) } }), /one entry for each horizon/)
  run = acceptProduct(run, nextAssignments(run)[0], { kind: 'proposal', proposal: { ...proposal, views: [...views].reverse() } })
  const stated = run.receipts.at(-1)!.product
  assert.deepEqual(stated.kind === 'proposal' && stated.proposal.views, views)
})

test('with one horizon a claim is of that horizon, and a quick study by horizon is the director alone', async () => {
  let run = await open({ flow: 'standard', horizons: ['long'], noStance: true })
  assert.deepEqual(run.horizons, ['long'])
  run = hand(run, report)
  assert.equal(run.receipts[0].product.kind === 'report' && run.receipts[0].product.claims?.[0].horizon, 'long')
  let quick = await open({ flow: 'quick', horizons: ['short'], noStance: true })
  assert.deepEqual(quick.selected, [])
  assert.deepEqual(roles(quick), ['research_manager'])
  const proposal = { ref: { runId: quick.runId, evidenceVersion: quick.evidenceVersion, revision: 1 }, symbol: quick.symbol, evidenceIds: ['e1'],
    summary: 'Summary.', views: [{ horizon: 'short', basis: ['For.'], risks: ['Against.'] }] }
  assert.throws(() => acceptProduct(quick, nextAssignments(quick)[0], { kind: 'proposal', proposal: { ...proposal, views: [{ horizon: 'long', basis: ['For.'], risks: [] }] } }), /Unknown or repeated horizon/)
  quick = acceptProduct(quick, nextAssignments(quick)[0], { kind: 'proposal', proposal })
  assert.equal(readRunProducts('owner', quick.runId, quick).status, 'unreviewed')
  // A study from before horizons takes no horizon on a claim.
  const old = await open({ flow: 'standard', selected: ['market_analyst'] })
  assert.deepEqual(old.selected, ['market_analyst'])
  assert.throws(() => acceptProduct(old, nextAssignments(old)[0], { kind: 'report', text: 'Report.', claims: [{ ...claims[0], horizon: 'short' }] }), /Invalid claims/)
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
