import type { RoleSpec } from './contract.mts'
import { inHorizonOrder, type Horizon } from './horizon.mts'

export const TRADER_ROLE = {
  id: 'trader',
  team: 'proposal',
  phase: 'proposal',
  reads: ['frozen_evidence', 'investment_plan', 'prior_proposal', 'risk_feedback'],
  writes: ['research_proposal'],
  dataTools: [],
  inputConstraints: [
    'Use frozen SYNTH evidence and the investment manager artifact; identify assumptions and invalidators.',
    'Use the supplied run ID, evidence version and proposal revision; a revision must consume the matching prior feedback.',
    'Return a research artifact only. Do not submit or encode an executable instruction, order or account action.',
    'State the view only as bullish, neutral or bearish with its main basis and risks. Never give buy, sell or hold calls, price targets, position sizes or stop-loss levels.',
  ],
  sourceRefs: [
    'tradingagents/graph/setup.py:157-175,244-278',
    'tradingagents/agents/trader/trader.py:15-85',
    'tradingagents/agents/managers/risk_manager.py:98-113',
  ],
} as const satisfies RoleSpec

export type ProposalRef = Readonly<{ runId: string; evidenceVersion: string; revision: number }>
/** `noStance`: the study concludes no direction, and a stance in its view is refused. */
/** `horizons`: the view sets out its points horizon by horizon, one entry for each of these. */
export type ProposalScope = ProposalRef & Readonly<{ evidenceIds: readonly string[]; symbol?: string; noStance?: boolean; horizons?: readonly Horizon[] }>
/** The points for and against at one horizon. One side may be empty when the evidence gives it nothing. */
export type HorizonView = Readonly<{ horizon: Horizon; basis: readonly string[]; risks: readonly string[] }>
export type ResearchProposal = Readonly<{
  ref: ProposalRef
  symbol: string
  evidenceIds: readonly string[]
  // A research view, not an instruction: 偏多 / 中性 / 偏空. Absent in a study that concludes no direction.
  stance?: 'bullish' | 'neutral' | 'bearish'
  summary: string
  basis: readonly string[]
  risks: readonly string[]
  /** A study organised by horizon: the same points, kept apart by horizon. `basis` and `risks` are these in order. */
  views?: readonly HorizonView[]
}>
export const stances = ['bullish', 'neutral', 'bearish'] as const

const refKeys = ['runId', 'evidenceVersion', 'revision']
const proposalKeys = ['ref', 'symbol', 'evidenceIds', 'stance', 'summary', 'basis', 'risks']
const limitedText = (value: unknown, max: number): value is string =>
  typeof value === 'string' && value.trim().length > 0 && value.length <= max

function requireRecord(input: unknown, keys: readonly string[]): Record<string, unknown> {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    throw new Error('Expected a research object')
  }
  const obj = input as Record<string, unknown>
  const ownKeys = Reflect.ownKeys(obj)
  if (ownKeys.length !== keys.length || keys.some(key => !Object.hasOwn(obj, key))) {
    const missing=keys.filter(key=>!Object.hasOwn(obj,key))
    const extra=Object.keys(obj).filter(key=>!keys.includes(key)).slice(0,6).map(key=>key.slice(0,40))
    throw new Error('Unexpected or missing research fields. Required: '+keys.join(', ')+
      (missing.length?'. Missing: '+missing.join(', '):'')+(extra.length?'. Remove: '+extra.join(', '):''))
  }
  return obj
}

/**
 * A view is asked for at most this many evidence ids, and for one to six
 * points on each side. A model overshoots what it is asked for by an item or
 * two, and a study must not fail on a seventh point, so a little more is
 * accepted than is asked for.
 */
export const askProposalEvidence = 20
export const maxProposalEvidence = 32
const maxPoints = 8
// By horizon a view is asked for one to four points a side at each, and may bring six.
const maxHorizonPoints = 6
const viewKeys = ['horizon', 'basis', 'risks']

function requireViews(input: unknown, horizons: readonly Horizon[]): HorizonView[] {
  if (!Array.isArray(input) || input.length !== horizons.length) throw new Error('A view by horizon has one entry for each horizon of the study')
  const found = new Map<Horizon, HorizonView>()
  for (const item of Array.from(input)) {
    const view = requireRecord(item, viewKeys)
    const horizon = view.horizon as Horizon
    if (!horizons.includes(horizon) || found.has(horizon)) throw new Error('Unknown or repeated horizon in the view')
    const basis = requireTexts(view.basis, maxHorizonPoints, 512, horizon + ' basis')
    const risks = requireTexts(view.risks, maxHorizonPoints, 512, horizon + ' risks')
    if (!basis.length && !risks.length) throw new Error('A horizon of the view has no points')
    found.set(horizon, Object.freeze({ horizon, basis: Object.freeze(basis), risks: Object.freeze(risks) }))
  }
  return inHorizonOrder(horizons).map(horizon => found.get(horizon)!)
}

function requireTexts(input: unknown, maxItems: number, maxText: number, name = 'list'): string[] {
  if (!Array.isArray(input)) throw new Error('Invalid research list: ' + name + ' is not a list')
  if (input.length > maxItems) throw new Error('Invalid research list: ' + name + ' has ' + input.length + ' items, at most ' + maxItems)
  const texts = Array.from(input)
  if (!texts.every(item => limitedText(item, maxText))) throw new Error('Invalid research text')
  return texts as string[]
}

/** The coordinator supplies current state; a model receipt never advances the revision itself. */
export function assertCurrentProposalRef(input: unknown, current: ProposalRef): ProposalRef {
  const candidate = requireRecord(input, refKeys)
  if (!limitedText(candidate.runId, 128) || !limitedText(candidate.evidenceVersion, 128)
    || typeof candidate.revision !== 'number' || !Number.isSafeInteger(candidate.revision) || candidate.revision < 1
    || candidate.runId !== current.runId || candidate.evidenceVersion !== current.evidenceVersion
    || candidate.revision !== current.revision) {
    throw new Error('Proposal reference does not match the current run, evidence and revision')
  }
  return Object.freeze({
    runId: candidate.runId, evidenceVersion: candidate.evidenceVersion, revision: candidate.revision,
  })
}

/**
 * Validate a typed inert artifact. Text is not parsed for actions, tools or decisions;
 * unknown/extra fields are rejected, including nested ref fields and action payloads.
 */
export function validateResearchProposal(input: unknown, scope: ProposalScope): ResearchProposal {
  const byHorizon = !!scope.horizons?.length
  const proposal = requireRecord(input, [
    ...proposalKeys.filter(key => !(scope.noStance && key === 'stance') && !(byHorizon && (key === 'basis' || key === 'risks'))),
    ...(byHorizon ? ['views'] : []),
  ])
  const ref = assertCurrentProposalRef(proposal.ref, scope)
  const symbol = scope.symbol ?? 'SYNTH'
  if (!limitedText(symbol, 32) || proposal.symbol !== symbol) {
    throw new Error(scope.symbol === undefined ? 'First-stage proposals allow only SYNTH' : 'Proposal symbol does not match the frozen run')
  }
  const { stance, summary } = proposal
  if (!scope.noStance && !stances.includes(stance as ResearchProposal['stance'])) throw new Error('Invalid research stance')
  if (!limitedText(summary, 2_048)) throw new Error('Invalid proposal summary')
  // A study gathers some forty items; the view cites the ones it rests on.
  const evidenceIds = requireTexts(proposal.evidenceIds, maxProposalEvidence, 128, 'evidenceIds')
  const allowed = new Set(scope.evidenceIds)
  if (evidenceIds.length === 0 || evidenceIds.some(id => !allowed.has(id))
    || new Set(evidenceIds).size !== evidenceIds.length) {
    throw new Error('Proposal requires unique references to frozen evidence')
  }
  const views = byHorizon ? requireViews(proposal.views, scope.horizons!) : undefined
  const basis = views ? views.flatMap(view => view.basis) : requireTexts(proposal.basis, maxPoints, 512, 'basis')
  const risks = views ? views.flatMap(view => view.risks) : requireTexts(proposal.risks, maxPoints, 512, 'risks')
  if (!basis.length || !risks.length) throw new Error('A research view needs its main basis and risks')
  return Object.freeze({
    ref, symbol, ...(scope.noStance ? {} : { stance: stance as ResearchProposal['stance'] }), summary,
    evidenceIds: Object.freeze(evidenceIds),
    basis: Object.freeze(basis),
    risks: Object.freeze(risks),
    ...(views ? { views: Object.freeze(views) } : {}),
  })
}
