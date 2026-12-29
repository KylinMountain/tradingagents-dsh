import type {ConversationPort} from './conversation'
import type {Gathered} from './study-stream'
import type {AnswerCards} from './answer-cards'
export type TerminalReceipt = Readonly<{runId:string; rootSessionId:string; messageId?:string; status?:string}>
/** The session's price a study froze when it was asked for: the exchange's own time in Beijing, 元 and the percentage against the previous close. */
export type SpotSnapshot = Readonly<{at:string; price:number; pct:number}>
export type TerminalRunSummary = Readonly<{runId:string; rootSessionId?:string; symbol?:string; name?:string; asOf?:string; spot?:SpotSnapshot; status:string; code?:string; startedAt?:string; question?:string}>
/** article: the page a news item links to, when the analyst opened it. */
export type TerminalEvidence = Readonly<{id:string; summary:string; article?:string}>
/** How far ahead a study looks: the session under way, the short term, or the medium and long term. */
export type Horizon = 'intraday'|'short'|'long'
export const horizonIds:readonly Horizon[] = ['intraday','short','long']
/** What the owner may choose for the next study; the session is looked at whenever a study froze a snapshot of it. */
export type OwnerHorizon = Exclude<Horizon,'intraday'>
export const ownerHorizonIds:readonly OwnerHorizon[] = ['short','long']
/** In a study by horizon a claim names the horizon it speaks to. */
export type TerminalClaim = Readonly<{text:string; evidenceIds:readonly string[]; horizon?:Horizon}>
/** The points for and against at one horizon. */
export type TerminalView = Readonly<{horizon:Horizon; basis:readonly string[]; risks:readonly string[]}>
/**
 * A figure the Host's check did not find in the evidence its part of the product cites.
 * `elsewhere` names evidence of the study that does state it: only the reference is missing.
 */
export type TerminalFinding = Readonly<{part:'text'|'claim'|'basis'|'risk'; index?:number; figure:string; elsewhere?:readonly string[]}>
export type TerminalAudit = Readonly<{figures:number; worked?:number; unverified:readonly TerminalFinding[]}>
export type TerminalProduct = Readonly<{
  stage:'analyst'|'research'|'trader'|'risk'; title:string; text:string; id?:string; taskId?:string;
  evidenceIds:readonly string[]; limitations?:readonly string[]; role?:string; revision?:number;
  stance?:'bullish'|'neutral'|'bearish'; basis?:readonly string[]; risks?:readonly string[];
  /** By horizon: the same points as `basis` and `risks`, in the same order, kept apart by horizon. */
  views?:readonly TerminalView[];
  claims?:readonly TerminalClaim[]; audit?:TerminalAudit;
}>
export type TerminalAnalyst = Readonly<{role:string; status:string; taskId?:string; revision?:number}>
export type TerminalEvent = Readonly<{id:string; kind:string; at:string; taskId?:string; role?:string; stage?:string;
  round?:number; excerpt?:string; source?:string; bars?:number; through?:string; category?:string; outcome?:string; count?:number; seconds?:number; code?:string}>
export type TerminalToolCall = Readonly<{name:string; input:string; done:boolean}>
export type TerminalLive = Readonly<{role:string; since?:string; tools:readonly TerminalToolCall[]}>
export type ChartBar = Readonly<{date:string;open:number;high:number;low:number;close:number;volume:number}>
export type TerminalChart = Readonly<{symbol:string;asOf:string;source:string;adjustment:string;bars:readonly ChartBar[]}>
export type TerminalRun = TerminalRunSummary & Readonly<{
  stage:string; outcome?:string; nativePhase?:{stage:string;taskId:string;status:string;revision:number}; evidenceVersion?:string; pendingRoles?:readonly string[];
  evidence?:readonly TerminalEvidence[]; products?:readonly TerminalProduct[]; tasks?:readonly {id:string; title:string; status:string; revision:number}[];
  chart?:TerminalChart|null; researchQuestion?:string; analysts?:readonly TerminalAnalyst[]; timeline?:readonly TerminalEvent[]; live?:TerminalLive|null; coverage?:Readonly<Record<string,'available'|'missing'>>|null;
  /** For a study whose analyst reads on demand: the ids it was handed and those it read, in that order. Without it every seat has everything. */
  reading?:Readonly<{handed:readonly string[];read:readonly string[]}>;
  /** The horizons the study looks at; a study from before horizons has none. */
  horizons?:readonly Horizon[];
  /** quick: the research director alone, not reviewed. standard: one reviewer. full: the nine-seat team, with a trader and risk seats. */
  mode?:'quick'|'standard'|'full';
  /** A full study has the synthesis and the judge's verdict; a standard one the view and the reviewer's verdict; a quick one the view alone. */
  report?: {kind:'published';outcome:string;synthesis?:TerminalProduct;risk?:TerminalProduct;proposal?:TerminalProduct}|null;
}>
export type TerminalSubject = Readonly<{symbol:string;name:string;asOf?:string}>
export type TerminalHost = ConversationPort & {
  resolve(question:string, signal:AbortSignal): Promise<readonly TerminalSubject[]>;
  submit(input: {symbol:string; asOf:string; question:string; requestId:string}): Promise<TerminalReceipt>;
  list(): Promise<readonly TerminalRunSummary[]>;
  recover(requestId:string): Promise<TerminalReceipt|null>;
  read(runId:string): Promise<TerminalRun | null>;
  /** What a study asked for by this message has gathered so far; null when nothing is being gathered. */
  gathered?(requestId:string): Promise<Gathered | null>;
  /** What was read for the answer to this message, to be drawn beside it. */
  answerCards?(requestId:string): Promise<AnswerCards | null>;
}
