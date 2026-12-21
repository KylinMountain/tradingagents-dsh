import type { RoleSpec } from './contract.mts'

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
export type ProposalScope = ProposalRef & Readonly<{ evidenceIds: readonly string[]; symbol?: string; noStance?: boolean }>
export type ResearchProposal = Readonly<{
  ref: ProposalRef
  symbol: string
  evidenceIds: readonly string[]
  // A research view, not an instruction: 偏多 / 中性 / 偏空. Absent in a study that concludes no direction.
  stance?: 'bullish' | 'neutral' | 'bearish'
  summary: string
  basis: readonly string[]
  risks: readonly string[]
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
    throw new Error('Unexpected or missing research fields')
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
  const proposal = requireRecord(input, scope.noStance ? proposalKeys.filter(key => key !== 'stance') : proposalKeys)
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
  const basis = requireTexts(proposal.basis, maxPoints, 512, 'basis')
  const risks = requireTexts(proposal.risks, maxPoints, 512, 'risks')
  if (!basis.length || !risks.length) throw new Error('A research view needs its main basis and risks')
  return Object.freeze({
    ref, symbol, ...(scope.noStance ? {} : { stance: stance as ResearchProposal['stance'] }), summary,
    evidenceIds: Object.freeze(evidenceIds),
    basis: Object.freeze(basis),
    risks: Object.freeze(risks),
  })
}
