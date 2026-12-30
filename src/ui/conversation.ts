import type {ReplyPhase, ReplyPreview, ReplyStreamEnd, ReplyUpdate} from './reply-stream.ts'
import type {SeatLive} from './seat-stream.ts'
import {faultNote} from './research-activity.ts'

/** The DSH conversation, not the browser, decides whether a message starts research. */
const statuses = [
  'thinking', 'answered', 'queued', 'starting', 'running', 'completed', 'failed', 'reconciliation_needed',
] as const
type TurnStatus = typeof statuses[number]
type Message = Readonly<{requestId:string;text:string}>
export type ConversationTurn = Message & Readonly<{
  status:TurnStatus
  reply?:string
  runId?:string
  resumeVersion?:number
  /** Why a study that can go on stopped, as the host's code for it. */
  fault?:string
  position?:number
  symbol?:string
  asOf?:string
  createdAt?:string
  code?:string
  /** How many reads have brought something to draw beside the answer. */
  cards?:number
  /** What the assistant did about it, one line for each tool it called; known only while the Host runs. */
  steps?:readonly AgentStep[]
}>
export type AgentStep=Readonly<{text:string;state:'doing'|'done'|'failed';found?:string}>
export type LocalTurn = Message & Readonly<{
  status:'sending'|'unknown'|'refused'
  error?:string
  reply?:never
  runId?:never
  symbol?:never
  asOf?:never
  position?:never
}>
export type Turn = ConversationTurn|LocalTurn
export interface ConversationPort {
  conversation(signal?:AbortSignal):Promise<readonly ConversationTurn[]>
  send(message:Message):Promise<ConversationTurn>
  resume?(requestId:string,version:number):Promise<ConversationTurn>
  /** Give up on a study whose start can't be confirmed. It is never retried. */
  abandon?(requestId:string):Promise<ConversationTurn>
  replies?(emit:(event:ReplyUpdate)=>void,signal:AbortSignal):Promise<ReplyStreamEnd>
  /** What each working seat is thinking or writing right now; a replacing snapshot per message. */
  seats?(emit:(seats:readonly SeatLive[])=>void,signal:AbortSignal):Promise<ReplyStreamEnd>
}
export function localTurn(turn:Turn):turn is LocalTurn {
  return turn.status==='sending'||turn.status==='unknown'||turn.status==='refused'
}
function readStep(value:unknown):AgentStep[]{
  const {text,state,found}=(value??{}) as Record<string,unknown>
  if(!string(text)||text.length>120||state!=='doing'&&state!=='done'&&state!=='failed')return []
  return [{text,state,...(string(found)&&found.length<=80&&{found})}]
}
/** The assistant is done with it: answered, handed on to a study, or ended. */
export const settledTurn=(turn:Turn)=>turn.status!=='sending'&&turn.status!=='thinking'
const string=(value:unknown):value is string=>typeof value==='string'&&value.trim().length>0
export function parseTurn(value:unknown):ConversationTurn {
  if(!value||typeof value!=='object')throw Error('消息格式不正确')
  const {requestId,text,status,reply,runId,resumeVersion,fault,position,symbol,asOf,code,createdAt,cards,steps}=value as Record<string,unknown>
  if(!string(requestId)||requestId.length>250||!string(text)||!statuses.some(s=>s===status)||
     (runId!=null&&(!string(runId)||runId.length>250))||
     (status==='answered'&&!string(reply)))throw Error('消息或回复不完整')
  return {
    requestId,text,status:status as TurnStatus,reply:string(reply)?reply:undefined,
    runId:string(runId)?runId:undefined,code:string(code)?code:undefined,
    ...(status==='failed'&&string(runId)&&typeof resumeVersion==='number'&&Number.isSafeInteger(resumeVersion)&&resumeVersion>0&&{resumeVersion,
      ...(typeof fault==='string'&&/^[A-Z_]{1,60}$/.test(fault)&&{fault})}),
    position:typeof position==='number'&&Number.isSafeInteger(position)&&position>0?position:undefined,
    symbol:string(symbol)&&/^\d{6}\.(SH|SZ|BJ)$/.test(symbol)?symbol:undefined,
    asOf:string(asOf)&&/^\d{4}-\d\d-\d\d$/.test(asOf)?asOf:undefined,
    createdAt:string(createdAt)&&Number.isFinite(Date.parse(createdAt))?createdAt:undefined,
    ...(typeof cards==='number'&&Number.isSafeInteger(cards)&&cards>0&&{cards}),
    ...(Array.isArray(steps)&&steps.length>0&&{steps:steps.slice(0,40).flatMap(readStep)}),
  }
}

/** A response may overlap a refresh or contain a legacy receipt for an already-linked run. */
export function parseTranscript(rows:readonly unknown[]):ConversationTurn[] {
  const requests=new Set<string>(), runs=new Set<string>()
  const turns:ConversationTurn[]=[]
  for(const raw of rows){
    const legacy=raw as Partial<ConversationTurn>|null
    const turn=legacy&&typeof legacy.runId==='string'&&legacy.requestId==='legacy:'+legacy.runId&&
      !statuses.includes(legacy.status as TurnStatus)?parseTurn({...legacy,status:'reconciliation_needed'}):parseTurn(raw)
    if(requests.has(turn.requestId)||(turn.runId&&runs.has(turn.runId)))continue
    requests.add(turn.requestId)
    if(turn.runId)runs.add(turn.runId)
    turns.push(turn)
  }
  return turns
}

/** A late POST acknowledgement must never roll a published answer back to 'thinking'. */
export function acknowledge(rows:readonly Turn[], id:string, value:Turn):readonly Turn[] {
  return rows.map(row=>row.requestId===id&&localTurn(row)&&id===value.requestId?value:row)
}
export function hydrate(rows:readonly Turn[], server:readonly ConversationTurn[]):readonly Turn[]{
  const seen=new Set(server.map(item=>item.requestId))
  return [...server,...rows.filter(item=>localTurn(item)&&!seen.has(item.requestId))]
}
export const unreadableStudyMessage='这条研究记录暂时读不到。'
export function unreadableStudy(value:{code?:string}):boolean {
  return value.code==='RESEARCH_RECEIPT_UNREADABLE'
}
export function unreadableHistory(turn:Turn):boolean {
  return !localTurn(turn)&&!!turn.runId&&turn.requestId==='legacy:'+turn.runId&&unreadableStudy(turn)
}
export function pendingConfirmation(turn:Turn):boolean {
  if(localTurn(turn)||turn.status!=='reconciliation_needed')return false
  // A corrupt archived placeholder says nothing about whether a live study
  // exists. Only a linked research request can make that claim.
  return !unreadableHistory(turn)&&!!(turn.symbol||turn.runId)
}

/** A study row (not a legacy run or an unreadable record) the owner may give up on. */
export function abandonable(turn:Turn):boolean {
  return !localTurn(turn)&&turn.status==='reconciliation_needed'&&!!turn.symbol&&
    !turn.requestId.startsWith('legacy:')&&!unreadableStudy(turn)
}
const phaseLabels:Readonly<Record<ReplyPhase,string>>={reading:'正在读研究报告…',market:'正在读大盘数据…',boards:'正在读板块数据…',news:'正在读今日资讯…',
  intraday:'正在读盘中行情…',stock:'正在读个股数据…',watchlist:'正在读自选股…',screen:'正在按条件筛选…',gathering:'正在发起研究…',writing:'正在写回答…'}
/** Whether an earlier message is still being answered: the model takes them one at a time. */
export const heldBack=(rows:readonly Turn[],turn:Turn)=>turn.status==='thinking'&&rows.slice(0,Math.max(0,rows.indexOf(turn))).some(row=>row.status==='thinking')
/**
 * The message the model is on, and since when it has been asked about it: one
 * held behind another waits for the model only from when that one is done.
 */
export type Asked=Readonly<{id?:string;since?:string}>
export function askedOf(last:Asked,rows:readonly Turn[],now:string):Asked{
  const turn=rows.find(row=>row.status==='thinking'&&!localTurn(row))
  if(!turn)return {}
  return turn.requestId===last.id?last:{id:turn.requestId,since:last.id?now:(turn as {createdAt?:string}).createdAt}
}
/**
 * The message the assistant is at work on and has no answer to show for yet,
 * with what it is doing and what it thinks. The live preview says which one
 * it is; without it, the oldest still open.
 */
export function atWork(rows:readonly Turn[],reply:ReplyPreview|null):{turn:Turn;phase?:ReplyPhase;thinking?:string}|undefined{
  const open=rows.filter(row=>(row.status==='thinking'||row.status==='sending')&&!row.reply&&!row.runId)
  const named=open.find(row=>row.requestId===reply?.requestId)
  const turn=named??open.find(row=>row.status==='thinking')??open[0]
  if(!turn||named&&reply!.text)return
  return {turn,...(named&&{phase:reply!.phase,thinking:reply!.thinking})}
}
/** What is being done about a turn now. `reply` is the live preview, of whichever message it is. */
export function progressLabel(turn:Turn,reply:ReplyPreview|null,held=false):string{
  const own=reply?.requestId===turn.requestId?reply:undefined
  if(own?.thinking&&!own.phase&&turn.status==='thinking')return '正在思考…'
  return held&&!own?'已收到，等上一条答完。':turnLabel(turn,own?.phase)
}
export function turnLabel(turn:Turn,phase?:ReplyPhase):string {
  if(!localTurn(turn)&&unreadableStudy(turn))return turn.status==='reconciliation_needed'?
    unreadableStudyMessage+'研究状态待确认，不会重复发起。':unreadableStudyMessage
  switch(turn.status){
    case 'sending':return '正在发送…'
    case 'unknown':return '还没确认送达，正在核对。不会重复发送。'
    case 'refused':return turn.error||'消息未送达，请稍后重试。'
    case 'thinking':return phase?phaseLabels[phase]:'收到，等模型回应…'
    case 'answered':return ''
    case 'queued':return turn.position?'已排队 · 第 '+turn.position+' 位':'已排队，等待开始研究。'
    case 'starting':return '正在准备研究…'
    case 'running':return '研究进行中'
    case 'completed':return '本轮研究已结束。'
    case 'reconciliation_needed':return '正在确认进度，不会重复发起研究。'+(abandonable(turn)?'如果不再需要，可以放弃这次研究。':'')
    case 'failed':return turn.reply?'':turn.resumeVersion?(faultNote(turn.fault)?faultNote(turn.fault)+'，研究停在这一步。':'这一步的结果未通过校验。')+'已保留原始资料和已完成的研究。':turn.code==='CONVERSATION_ENDED_NO_CONFIRMED_REPLY'?'这条消息已结束，没有可确认的回复。':turn.code==='NATIVE_RESEARCH_ENDED_WITHOUT_REPORT'?
      '研究已结束，但没有发布完整报告。':turn.code==='AUTHORIZED_MODEL_UNAVAILABLE'?
      '请先在 DSH 中确认可用的模型，再发这条消息。':turn.code==='STUDY_MODEL_UNAVAILABLE'?'设置里选的研究模型在 DSH 里没有了，请到设置里重新选。':turn.code==='STUDY_SETTINGS_UNREADABLE'?'设置没读到，这次没有开始研究，请稍后再试。':turn.code==='ABANDONED_BY_OWNER'?'已放弃这次研究，不会再发起。':
      turn.code==='NATIVE_START_FAILED'||turn.code==='START_NOT_ADMITTED'?'研究没能启动，可以重新提问。':turn.runId?'研究未完成。':'这条消息未能处理，请稍后再试。'
  }
}
