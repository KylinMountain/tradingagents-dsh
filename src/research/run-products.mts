import { createHash } from 'node:crypto'
import { defaultAnalystIds, deskAnalystId } from './catalog.mts'
import { inHorizonOrder, validHorizons, type Horizon } from './horizon.mts'
import { defaultResearchRounds, missingConfigResearchRounds, nextResearchRole } from './research.mts'
import { nextRiskRole, reviewerId, riskJudgeId, riskOutcome } from './risk.mts'
import { validateResearchProposal, type ResearchProposal } from './trader.mts'
import type { Claim } from './audit.mts'

export { auditProduct } from './audit.mts'
export { askProposalEvidence } from './trader.mts'
export { horizonIds, ownerHorizonIds, validHorizons, type Horizon } from './horizon.mts'
export { deskAnalystId } from './catalog.mts'
export { fullFlowPresets } from './compose.mts'

export type EvidenceItem = Readonly<{ id: string; summary: string }>
export type EvidenceRequest = Readonly<{ ownerId: string; runId: string; symbol: string; asOf: string }>
export type EvidencePort = Readonly<{
  /** Must authorize as owner and return publication-safe summaries, never session credentials. */
  read(request: EvidenceRequest): Promise<Readonly<{ version: string; items: readonly EvidenceItem[] }>>
}>
/**
 * How much of the team a study uses. Without one it is the full flow:
 * analysts, a bull/bear debate in turns, the research director's synthesis,
 * the trader's view, three risk seats and their judge.
 * - `standard`: analysts, bull and bear side by side, the research director
 *   stating the view, one reviewer.
 * - `quick`: the research director reads the evidence and states the view;
 *   no analysts, no debate and no review.
 * Stages keep their names: in both, the director's view is the `trader`
 * (proposal) stage and the reviewer is the `risk` stage.
 *
 * A study with `horizons` is organised by horizon, in any flow. It has one
 * analyst, who reads all the evidence, in place of the analysts by desk; every
 * claim names its horizon and the view keeps its points apart by horizon.
 * Every study the Host opens is one; the analysts by desk remain for studies
 * admitted before horizons, which are read as they were written.
 */
export type Flow = 'standard' | 'quick'
export const flows: readonly Flow[] = ['standard', 'quick']
export type RunInput = Readonly<{ runId: string; symbol: string; asOf: string; selected?: readonly string[]; rounds?: number; flow?: Flow; noStance?: boolean; horizons?: readonly Horizon[] }>
type Stage = 'analyst' | 'research' | 'trader' | 'risk'
/** `unreviewed`: a quick study, complete without a review. */
type Status = 'in_progress' | 'revision_required' | 'approved_for_research' | 'revision_exhausted' | 'rejected' | 'unreviewed'

export type Assignment = Readonly<{
  runId: string; evidenceVersion: string; role: string; stage: Stage; slot: number; revision: number; key: string
}>
/** `claims` are the statements the text rests on, each with its own references; receipts from before claims have none. */
type ReportText = Readonly<{ text: string; evidenceIds: readonly string[]; claims?: readonly Claim[]; limitations?: readonly string[] }>
type Report = ReportText & Readonly<{ kind: 'report' }>
type Judgment = ReportText & Readonly<{ kind: 'judgment'; verdict: 'pass' | 'revise' | 'reject' }>
type Product = Report | Judgment | Readonly<{ kind: 'proposal'; proposal: ResearchProposal }>
type Receipt = Readonly<{ assignment: Assignment; product: Product }>
export type RunProducts = Readonly<EvidenceRequest & {
  evidenceVersion: string; evidence: readonly EvidenceItem[]; selected: readonly string[]; receipts: readonly Receipt[]
  /** Bull/bear debate rounds before the research director; older runs have none and use the default. */
  rounds?: number
  flow?: Flow
  /**
   * The study concludes no direction: its view is a summary with the points for
   * and against, and a stance is refused. Only the shorter flows can be such a
   * study; the full flow's trader and risk seats exist to state and test a stance.
   */
  noStance?: true
  /** The horizons the study looks at, the nearest first. Studies from before horizons have none. */
  horizons?: readonly Horizon[]
}>
export type RunView = Readonly<{
  runId:string; symbol:string; asOf:string; evidenceVersion:string; evidence:readonly EvidenceItem[];
  status:Status; stage:Stage | 'complete'; pendingRoles:readonly string[];
  reports: Readonly<{kind:'not_published'} | {kind:'published'; judgment:Judgment; researchPlan:Report}
    | {kind:'published'; judgment?:Judgment; proposal:ResearchProposal}>
}>

const ID = /^[A-Za-z0-9_-]{1,128}$/
// A seat is asked for two to five claims at each horizon, and may bring six.
const maxClaims = (horizons: number) => 6 * Math.max(2, horizons)
const text = (v: unknown, max: number): v is string => typeof v === 'string' && v.trim() !== '' && v.length <= max
const obj = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v)
const exact = (v: Record<string, unknown>, keys: readonly string[]) =>
  Reflect.ownKeys(v).length === keys.length && keys.every(k => Object.hasOwn(v, k))

export async function openRun(ownerId: string, input: RunInput, port?: EvidencePort): Promise<RunProducts> {
  if (!port) throw new Error('Authorized evidence adapter unavailable')
  if (!text(ownerId, 128) || !text(input.runId, 128) || !ID.test(input.runId)
    || !text(input.symbol, 32) || !/^[A-Za-z0-9._-]+$/.test(input.symbol)
    || !/^\d{4}-\d{2}-\d{2}$/.test(input.asOf)
    || !Number.isFinite(Date.parse(input.asOf)) || new Date(input.asOf).toISOString().slice(0, 10) !== input.asOf) {
    throw new Error('Invalid authorized run identity')
  }
  if (input.flow !== undefined && !flows.includes(input.flow)) throw new Error('Unknown research flow')
  if (input.noStance !== undefined && typeof input.noStance !== 'boolean') throw new Error('Invalid stance setting')
  if (input.noStance && !input.flow) throw new Error('A study without a stance is quick or standard')
  if (input.horizons !== undefined && !validHorizons(input.horizons)) throw new Error('Choose from the session under way, the short term and the medium and long term, each once')
  const horizons = input.horizons ? inHorizonOrder(input.horizons) : undefined
  // A quick study has no analyst seats, and a study by horizon has the one who reads everything. The Host opens no
  // other kind; a run without horizons, with its analysts by desk, is the shape of studies from before them.
  const selected = input.flow === 'quick' ? [] : horizons ? [deskAnalystId] : [...(input.selected ?? defaultAnalystIds)]
  if (input.flow !== 'quick' && !horizons && (selected.length < 1 || selected.length > defaultAnalystIds.length || new Set(selected).size !== selected.length
    || selected.some(role => !defaultAnalystIds.includes(role)))) throw new Error('Select one to seven distinct enabled analysts')
  if (input.rounds !== undefined && input.rounds !== 1 && input.rounds !== 2) throw new Error('Debate rounds must be 1 or 2')
  const request = Object.freeze({ ownerId, runId: input.runId, symbol: input.symbol, asOf: input.asOf })
  const source = await port.read(request)
  if (!obj(source) || !text(source.version, 128) || !Array.isArray(source.items) ||
    !source.items.length || source.items.length > 64) throw new Error('Missing authorized frozen evidence')
  const seen = new Set<string>()
  const evidence = Object.freeze(source.items.map(item => {
    if (!obj(item) || !exact(item, ['id', 'summary']) || !text(item.id, 128) || !ID.test(item.id)
      || !text(item.summary, 4096) || seen.has(item.id)) throw new Error('Invalid evidence item')
    seen.add(item.id)
    return Object.freeze({id:item.id, summary:item.summary})
  }))
  const evidenceVersion = createHash('sha256').update(JSON.stringify([input.symbol, input.asOf, source.version, evidence])).digest('hex')
  return Object.freeze({ ...request, evidenceVersion, evidence, selected: Object.freeze(selected),
    ...(input.rounds && input.flow !== 'quick' ? {rounds:input.rounds} : {}), ...(input.flow ? {flow:input.flow} : {}),
    ...(input.noStance ? {noStance:true as const} : {}), ...(horizons ? {horizons:Object.freeze(horizons)} : {}), receipts: Object.freeze([]) })
}

function assignment(run: RunProducts, role: string, stage: Stage, slot: number, revision: number): Assignment {
  return Object.freeze({runId:run.runId,evidenceVersion:run.evidenceVersion,role,stage,slot,revision,key:`${stage}:${revision}:${slot}:${role}`})
}

function derive(run: RunProducts): { status: Status; pending: readonly Assignment[]; stage: RunView['stage'] } {
  const waiting = (stage:Stage, pending:readonly Assignment[], status:Status='in_progress') => ({stage,pending,status})
  const get = (stage:Stage, revision=1) => run.receipts.filter(r => r.assignment.stage === stage && r.assignment.revision === revision)
  if (run.flow === 'quick') return get('trader').length
    ? {stage:'complete',pending:[],status:'unreviewed'}
    : waiting('trader',[assignment(run,'research_manager','trader',0,1)])
  const analysts = new Set(get('analyst').map(r => r.assignment.role))
  if (analysts.size !== run.selected.length) return waiting('analyst',
    run.selected.map((role,i) => assignment(run,role,'analyst',i,1)).filter(a => !analysts.has(a.role)))
  const research = get('research')
  if (run.flow === 'standard') {
    // Bull and bear write each round side by side: neither reads the other's reply of the same round.
    const done = new Set(research.map(r => r.assignment.key))
    for (let round = 0; round < (run.rounds ?? missingConfigResearchRounds); round++) {
      const missing = [assignment(run,'bull_researcher','research',round*2,1), assignment(run,'bear_researcher','research',round*2+1,1)]
        .filter(a => !done.has(a.key))
      if (missing.length) return waiting('research',missing)
    }
    for (const revision of [1,2]) {
      if (!get('trader',revision).length) return waiting('trader',[assignment(run,'research_manager','trader',0,revision)],revision===2?'revision_required':'in_progress')
      const judgment = get('risk',revision).at(-1)?.product
      if (judgment?.kind !== 'judgment') return waiting('risk',[assignment(run,reviewerId,'risk',0,revision)])
      const outcome = riskOutcome(judgment.verdict,revision)
      if (outcome.status !== 'revision_required') return {stage:'complete',pending:[],status:outcome.status}
    }
    throw new Error('Invalid proposal lifecycle')
  }
  const last = research.at(-1)?.assignment.role
  if (last !== 'research_manager') {
    const role = nextResearchRole({count:research.length,currentSpeaker:!last ? '' : last === 'bull_researcher' ? 'Bull' : 'Bear'},run.rounds ?? defaultResearchRounds)
    if (!role) throw new Error('Research manager receipt missing')
    return waiting('research',[assignment(run,role,'research',research.length,1)])
  }
  for (const revision of [1,2]) {
    if (!get('trader',revision).length) return waiting('trader',[assignment(run,'trader','trader',0,revision)],revision===2?'revision_required':'in_progress')
    const risk = get('risk',revision)
    const judgment = risk.at(-1)?.product
    if (judgment?.kind === 'judgment') {
      const outcome = riskOutcome(judgment.verdict,revision)
      if (outcome.status === 'revision_required') continue
      return {stage:'complete',pending:[],status:outcome.status}
    }
    const role = nextRiskRole(risk.map(r => r.assignment.role))
    return waiting('risk',[assignment(run,role,'risk',risk.length,revision)])
  }
  throw new Error('Invalid proposal lifecycle')
}

export function nextAssignments(run: RunProducts): readonly Assignment[] {
  return derive(run).pending
}

function normalize(run: RunProducts, a: Assignment, product: unknown): Product {
  if (!obj(product)) throw new Error('Missing role product')
  const allowedIds = run.evidence.map(item => item.id)
  // The view is the product of the proposal stage: the trader's, or the research director's in the shorter flows.
  if (a.stage === 'trader') {
    if (!exact(product,['kind','proposal']) || product.kind !== 'proposal') throw new Error('Expected typed Trader proposal')
    return Object.freeze({kind:'proposal',proposal:validateResearchProposal(product.proposal,{
      runId:run.runId,evidenceVersion:run.evidenceVersion,revision:a.revision,symbol:run.symbol,evidenceIds:allowedIds,noStance:run.noStance,horizons:run.horizons,
    })})
  }
  const judge = a.role === riskJudgeId || a.role === reviewerId
  // With claims, each claim carries its references and the product's own list is optional.
  const structured = Object.hasOwn(product,'claims')
  const keys = ['kind','text']
  if (structured) keys.push('claims')
  if (!structured || Object.hasOwn(product,'evidenceIds')) keys.push('evidenceIds')
  if (judge) keys.push('verdict')
  const hasLimitations = Object.hasOwn(product,'limitations')
  if(hasLimitations) keys.push('limitations')
  const references = (ids: unknown, min: number, max: number): ids is string[] =>
    Array.isArray(ids) && ids.length >= min && ids.length <= max && new Set(ids).size === ids.length
    && ids.every(id => allowedIds.includes(id))
  const own = product.evidenceIds ?? []
  if (!exact(product,keys)
    || product.kind !== (judge ? 'judgment' : 'report')
    || !text(product.text,4096) || !references(own,structured ? 0 : 1,16)) throw new Error('Invalid role product or evidence references')
  let claims: readonly Claim[] | undefined
  if (structured) {
    const proposed = product.claims
    // By horizon a claim names the horizon it speaks to. The seats whose claims
    // the report sorts by horizon must name it; with one horizon there is only one it can be.
    const known = run.horizons ?? []
    const sorted = known.length > 0 && !judge
    const horizonOf = (claim: Record<string, unknown>): Horizon | undefined =>
      Object.hasOwn(claim,'horizon') ? claim.horizon as Horizon : sorted && known.length === 1 ? known[0] : undefined
    if (!Array.isArray(proposed) || proposed.length < 1 || proposed.length > (sorted ? maxClaims(known.length) : 8)
      || !proposed.every(claim => obj(claim) && exact(claim,Object.hasOwn(claim,'horizon') ? ['text','evidenceIds','horizon'] : ['text','evidenceIds'])
        && text(claim.text,512) && references(claim.evidenceIds,1,4)
        && (Object.hasOwn(claim,'horizon') ? known.includes(claim.horizon as Horizon) : !sorted || known.length === 1)))
      throw new Error('Invalid claims or claim references')
    claims = Object.freeze(proposed.map(claim => {
      const horizon = horizonOf(claim)
      return Object.freeze({text:claim.text as string,evidenceIds:Object.freeze([...claim.evidenceIds as string[]]),...(horizon ? {horizon} : {})})
    }))
  }
  const evidenceIds = [...new Set([...(claims ?? []).flatMap(claim => claim.evidenceIds), ...own])]
  let limitations: readonly string[] | undefined
  if(hasLimitations){
    const proposed=product.limitations
    if(!Array.isArray(proposed)||proposed.length>3||!proposed.every(item=>text(item,256)))
      throw new Error('Invalid role limitations')
    limitations=Object.freeze([...proposed])
  }
  const report = {text:product.text,evidenceIds:Object.freeze(evidenceIds),...(claims?{claims}:{}),...(limitations===undefined?{}:{limitations})}
  if (!judge) return Object.freeze({kind:'report',...report})
  const {verdict} = product
  if (verdict !== 'pass' && verdict !== 'revise' && verdict !== 'reject') throw new Error('Invalid risk verdict')
  return Object.freeze({kind:'judgment',verdict,...report})
}

/** Host passes the assignment associated with the admitted DSH activation,
 * never an identity supplied by the model. Pure; accepted products are immutable.
 */
export function acceptProduct(run: RunProducts, requested: Assignment, product: unknown): RunProducts {
  const existing = run.receipts.find(r => r.assignment.key === requested.key)
  const a = existing?.assignment ?? nextAssignments(run).find(next => next.key === requested.key)
  if (!a || a.runId !== requested.runId || a.evidenceVersion !== requested.evidenceVersion
    || a.role !== requested.role || a.stage !== requested.stage || a.slot !== requested.slot || a.revision !== requested.revision) {
    throw new Error('Unexpected DSH assignment for current run')
  }
  const validated = normalize(run,a,product)
  if (existing) {
    if (JSON.stringify(existing.product) !== JSON.stringify(validated)) throw new Error('Conflicting role product replay')
    return run
  }
  return Object.freeze({...run,receipts:Object.freeze([...run.receipts,Object.freeze({assignment:a,product:validated})])})
}

export function readRunProducts(authorizedOwnerId: string, runId: string, run: RunProducts): RunView {
  if (authorizedOwnerId !== run.ownerId || runId !== run.runId) throw new Error('Run unavailable')
  const hint = derive(run)
  let reports:RunView['reports'] = {kind:'not_published'}
  if (run.flow && (hint.status === 'approved_for_research' || hint.status === 'unreviewed')) {
    const judgment = run.receipts.at(-1)?.product
    const view = run.receipts.findLast(r => r.assignment.stage === 'trader')?.product
    if (view?.kind !== 'proposal' || (run.flow === 'standard' && judgment?.kind !== 'judgment')) throw new Error('Final report receipts missing')
    reports = {kind:'published',proposal:view.proposal,...(judgment?.kind === 'judgment' ? {judgment} : {})}
  } else if (hint.status === 'approved_for_research') {
    const judgment = run.receipts.at(-1)?.product
    const researchPlan = run.receipts.find(r => r.assignment.role === 'research_manager')?.product
    if (judgment?.kind !== 'judgment' || researchPlan?.kind !== 'report') throw new Error('Final report receipts missing')
    reports = {kind:'published',judgment,researchPlan}
  }
  const {symbol,asOf,evidenceVersion,evidence} = run
  return {runId,symbol,asOf,evidenceVersion,evidence,status:hint.status,stage:hint.stage,pendingRoles:hint.pending.map(a=>a.role),reports}
}
