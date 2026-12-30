import {parseAnswerCards} from './answer-cards.ts'
import {parseTranscript, parseTurn} from './conversation.ts'
import {readReplyStream} from './reply-stream.ts'
import {readSeatStream} from './seat-stream.ts'
import type {Gathered} from './study-stream.ts'
import type { TerminalHost, TerminalSubject, TerminalReceipt, TerminalRun, TerminalProduct, TerminalChart, ChartBar, TerminalClaim, TerminalAudit, TerminalFinding, TerminalView, Horizon, SpotSnapshot } from './terminal-model'
import { horizonIds } from './terminal-model.ts'

const conversationEndpoint = '/api/tradingagents/conversation'
const endpoint = '/api/tradingagents/research'
const messages: Record<string,string> = {
  BAD_REQUEST:'提交的内容不完整，请检查股票、日期和问题。',
  INVALID_INPUT:'请检查 A 股代码、日期和问题。',
  OWNER_REQUIRED:'当前会话没有权限发起或查看研究。',
  RECEIPT_STORE_UNCONFIGURED:'DSH 还没有设置研究记录的保存位置，请联系部署的人。',
  EVIDENCE_UNAVAILABLE:'这只股票这一天的资料没取到。',
  AUTHORIZED_MODEL_UNAVAILABLE:'DSH 还没有可用的研究模型，这次没有开始研究。',
  STUDY_SETTINGS_UNREADABLE:'设置没读到，这次没有开始研究，请稍后再试。',
  STUDY_MODEL_UNAVAILABLE:'设置里选的研究模型在 DSH 里没有了，这次没有开始研究。',
  START_RECONCILIATION_NEEDED:'已经收到这次提交，但还不能确认是否开始排队，稍后会自动再看。',
  UNAUTHORIZED:'当前会话没有权限。',
  FORBIDDEN:'当前会话没有权限。',
  NO_MODEL:'DSH 还没有可用的研究模型。',
  UNAVAILABLE:'研究服务暂时不可用，请稍后再试。',
  NOT_FOUND:'找不到这次研究的记录。',
}
export class TerminalRequestError extends Error {
  readonly code:string
  readonly retrySafe:boolean
  constructor(code:string,retrySafe:boolean) {
    super(messages[code]||'DSH 没有给出明确的结果，请稍后再试。')
    this.code=code;this.retrySafe=retrySafe
  }
}

type Submission = {symbol:string;asOf:string;question:string;requestId:string}
const nonempty=(value:unknown):value is string=>typeof value==='string'&&value.length>0&&value.length<=250
const object=(value:unknown):Record<string,unknown>|null=>value&&typeof value==='object'&&!Array.isArray(value)?value as Record<string,unknown>:null
const stringValue=(value:unknown)=>typeof value==='string'?value:undefined
/** The stock's name, when the Host knows one that says more than the code. */
const stockName=(row:Record<string,unknown>)=>{
  // The exchange pads a short name with spaces (五 粮 液); nobody writes it so.
  const name=typeof row.name==='string'?row.name.replace(/(?<=[\u4e00-\u9fff])\s+(?=[\u4e00-\u9fffA-Za-zＡ-Ｚ])/g,'').trim().slice(0,20):''
  return name&&name!==row.symbol?{name}:{}
}
/** The session's snapshot a study froze, whole or not at all. */
export const spotSnapshot=(value:unknown):{spot?:SpotSnapshot}=>{
  const row=object(value)
  return row&&typeof row.at==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\+08:00$/.test(row.at)&&Number.isFinite(row.price)&&Number.isFinite(row.pct)
    ?{spot:{at:row.at,price:row.price as number,pct:row.pct as number}}:{}
}
const strings=(value:unknown):string[]=>Array.isArray(value)?value.filter((item):item is string=>typeof item==='string'):[]
const isoDay=(value:unknown):value is string=>{
  if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))return false
  const date=new Date(value+'T00:00:00Z')
  return Number.isFinite(date.valueOf())&&date.toISOString().slice(0,10)===value
}
const revisionValue=(value:unknown)=>typeof value==='number'&&Number.isSafeInteger(value)&&value>0?value:undefined
const shortText=(value:unknown,max:number)=>typeof value==='string'&&value.trim()?(value.length>max?value.slice(0,max-1)+'…':value):undefined
export function parseChart(raw:unknown,symbol:unknown,asOf:unknown):TerminalChart|null{
  const chart=object(raw)
  if(!chart||!nonempty(symbol)||!isoDay(asOf)||chart.symbol!==symbol||chart.asOf!==asOf||
    !nonempty(chart.source)||!nonempty(chart.adjustment)||!['unadjusted','qfq','hfq'].includes(chart.adjustment)||
    !Array.isArray(chart.bars)||!chart.bars.length||chart.bars.length>300)return null
  const bars:ChartBar[]=[]
  for(const item of chart.bars){
    const b=object(item)
    if(!b||!isoDay(b.date)||b.date>asOf||b.date<=(bars.at(-1)?.date??''))return null
    const {date,open,high,low,close,volume}=b
    if(typeof open!=='number'||typeof high!=='number'||typeof low!=='number'||typeof close!=='number'||typeof volume!=='number'||
      ![open,high,low,close,volume].every(Number.isFinite)||low<=0||low>Math.min(open,close)||high<Math.max(open,close)||volume<0)return null
    bars.push({date,open,high,low,close,volume})
  }
  return {symbol,asOf,source:chart.source,adjustment:chart.adjustment,bars}
}
// Research date is the requested cutoff; the accepted OHLC snapshot may
// precede it. Leave the general chart parser exact for data-management reads.
function readRunChart(raw:unknown,symbol:unknown,asOf:unknown):TerminalChart|null{
  const snapshotDate=object(raw)?.asOf
  return isoDay(asOf)&&isoDay(snapshotDate)&&snapshotDate<=asOf?parseChart(raw,symbol,snapshotDate):null
}
/** null for anything but a study being gathered; an item of the wrong shape is left out. */
export function parseGathered(raw:unknown):Gathered|null{
  const v=object(raw)
  if(!v||typeof v.symbol!=='string'||!/^\d{6}\.(SH|SZ|BJ)$/.test(v.symbol)||!isoDay(v.asOf)||!Array.isArray(v.kinds))return null
  return {symbol:v.symbol,asOf:v.asOf,chart:readRunChart(v.chart,v.symbol,v.asOf),kinds:v.kinds.flatMap(item=>{
    const row=object(item)
    return row&&nonempty(row.kind)&&Array.isArray(row.items)?[{kind:row.kind,items:row.items.flatMap(entry=>{
      const e=object(entry)
      return e&&nonempty(e.id)&&typeof e.summary==='string'?[{id:e.id,summary:e.summary}]:[]
    })}]:[]
  })}
}
const horizon=(value:unknown):value is Horizon=>horizonIds.includes(value as Horizon)
function parseRun(raw: unknown, runId:string):TerminalRun{
  const v=object(raw)
  if(!v||v.runId!==runId||typeof v.status!=='string')throw Error('DSH 返回的研究信息对不上，请稍后再试。')
  const evidence=Array.isArray(v.evidence)?v.evidence.flatMap(item=>{
    const e=object(item)
    return e&&nonempty(e.id)&&typeof e.summary==='string'?[{id:e.id,summary:e.summary,...(typeof e.article==='string'&&e.article&&{article:e.article})}]:[]
  }):[]
  const exactEvidenceIds=new Set(evidence.map(item=>item.id))
  const rawReading=object(v.reading), known=(value:unknown)=>strings(value).filter(id=>exactEvidenceIds.has(id))
  const reading=rawReading&&{handed:known(rawReading.handed),read:known(rawReading.read)}
  const published=(item:unknown):TerminalProduct[]=>{
    const row=object(item)
    if(!row||row.kind!=='published'||typeof row.title!=='string'||!row.title.trim()||
      typeof row.text!=='string'||!row.text.trim()||
      !['analyst','research','trader','risk'].includes(String(row.stage)))return []
    const references=strings(row.evidenceIds)
    if(!references.length||references.some(id=>!exactEvidenceIds.has(id)))return []
    const limitations=Array.isArray(row.limitations)&&row.limitations.length>0&&row.limitations.length<=3&&
      row.limitations.every((item):item is string=>typeof item==='string'&&!!item.trim()&&item.length<=256)
      ?row.limitations:undefined
    const points=(value:unknown)=>Array.isArray(value)&&value.length>=1&&value.length<=6&&
      value.every((item):item is string=>typeof item==='string'&&!!item.trim()&&item.length<=512)?value:undefined
    const stance=['bullish','neutral','bearish'].includes(row.stance as string)?row.stance as TerminalProduct['stance']:undefined
    // A study that concludes no direction has the points without a stance; a stance that is not one of the three voids them.
    const whole=stance||row.stance===undefined
    // By horizon the points come under their horizon, each horizon once and none empty; the flat lists are those in order.
    const side=(value:unknown)=>Array.isArray(value)&&value.length<=6&&
      value.every((item):item is string=>typeof item==='string'&&!!item.trim()&&item.length<=512)?value:undefined
    const viewRows=whole&&Array.isArray(row.views)&&row.views.length>=1&&row.views.length<=horizonIds.length?row.views.map(item=>{
      const view=object(item), basis=side(view?.basis), risks=side(view?.risks)
      return view&&horizon(view.horizon)&&basis&&risks&&basis.length+risks.length>0?{horizon:view.horizon,basis,risks}:null
    }):undefined
    const views=viewRows?.every((view):view is TerminalView=>!!view)&&new Set(viewRows.map(view=>view!.horizon)).size===viewRows.length?viewRows:undefined
    const basis=views?views.flatMap(view=>view.basis):whole&&points(row.basis), risks=views?views.flatMap(view=>view.risks):whole&&points(row.risks)
    // Claims are shown only when every one is whole and cites evidence of this run.
    const claimRows=Array.isArray(row.claims)&&row.claims.length>=1&&row.claims.length<=6*horizonIds.length?row.claims.map(item=>{
      const claim=object(item), ids=strings(claim?.evidenceIds)
      return claim&&typeof claim.text==='string'&&!!claim.text.trim()&&claim.text.length<=512&&ids.length>=1&&ids.length<=4&&
        ids.every(id=>exactEvidenceIds.has(id))&&(claim.horizon===undefined||horizon(claim.horizon))
        ?{text:claim.text,evidenceIds:ids,...(horizon(claim.horizon)?{horizon:claim.horizon}:{})}:null
    }):undefined
    const claims=claimRows?.every((claim):claim is TerminalClaim=>!!claim)?claimRows:undefined
    const check=object(row.audit)
    const findings=Array.isArray(check?.unverified)&&check.unverified.length<=64?check.unverified.map(item=>{
      const f=object(item)
      const elsewhere=f?.elsewhere===undefined?undefined:Array.isArray(f.elsewhere)&&f.elsewhere.length>0&&f.elsewhere.length<=3&&
        f.elsewhere.every(id=>typeof id==='string'&&/^[A-Za-z0-9_-]{1,96}$/.test(id))?f.elsewhere as string[]:null
      return f&&elsewhere!==null&&['text','claim','basis','risk'].includes(f.part as string)&&typeof f.figure==='string'&&!!f.figure&&f.figure.length<=40&&
        (f.index===undefined||Number.isSafeInteger(f.index)&&(f.index as number)>=0)
        ?{part:f.part as TerminalFinding['part'],...(f.index===undefined?{}:{index:f.index as number}),figure:f.figure,...(elsewhere?{elsewhere}:{})}:null
    }):undefined
    const audit:TerminalAudit|undefined=check&&Number.isSafeInteger(check.figures)&&(check.figures as number)>=0&&
      findings?.every((f):f is TerminalFinding=>!!f)?{figures:check.figures as number,...(Number.isSafeInteger(check.worked)&&(check.worked as number)>0?{worked:check.worked as number}:{}),unverified:findings}:undefined
    return [{stage:row.stage as TerminalProduct['stage'],title:row.title,text:row.text,id:stringValue(row.id),taskId:stringValue(row.taskId),
      evidenceIds:[...new Set(references)],limitations,role:stringValue(row.role),revision:revisionValue(row.revision),
      ...(basis&&risks?{...(stance?{stance}:{}),basis,risks,...(views?{views}:{})}:{}),...(claims?{claims}:{}),...(audit?{audit}:{})}]
  }
  const products=Array.isArray(v.products)?v.products.flatMap(published):[]
  const rawReport=object(v.report)
  const synthesis=published(rawReport?.synthesis)[0], risk=published(rawReport?.risk)[0], proposal=published(rawReport?.proposal)[0]
  const sameProduct=(product:TerminalProduct)=>products.some(candidate=>candidate.stage===product.stage&&candidate.role===product.role&&
    candidate.id===product.id&&candidate.taskId===product.taskId&&candidate.revision===product.revision&&candidate.title===product.title&&candidate.text===product.text&&
    (candidate.limitations?.length??0)===(product.limitations?.length??0)&&
    (candidate.limitations??[]).every((item,index)=>item===product.limitations?.[index])&&
    candidate.evidenceIds.length===product.evidenceIds.length&&candidate.evidenceIds.every((id,index)=>id===product.evidenceIds[index]))
  // A Host from before modes sends none: that is the full flow.
  const mode:NonNullable<TerminalRun['mode']>=v.mode==='quick'||v.mode==='standard'?v.mode:'full'
  const settledReport=v.stage==='complete'&&v.status==='completed'&&rawReport?.kind==='published'&&
    typeof v.outcome==='string'&&rawReport.outcome===v.outcome&&
    (mode==='quick'?['unreviewed']:['approved_for_research','rejected','revision_exhausted']).includes(v.outcome)
  const stated=(role:string)=>proposal?.stage==='trader'&&proposal.role===role&&!!proposal.basis&&products.some(p=>p.id===proposal.id&&p.stance===proposal.stance)
  const judged=(role:string)=>risk?.stage==='risk'&&risk.role===role&&sameProduct(risk)
  const report=!settledReport?null
    :mode==='full'?synthesis?.stage==='research'&&synthesis.role==='research_manager'&&sameProduct(synthesis)&&risk&&judged('risk_judge')
      ?{kind:'published' as const,synthesis,risk,outcome:v.outcome as string,...(proposal&&stated('trader')?{proposal}:{})}:null
    // The shorter flows report the director's view; a quick study has no verdict to show.
    :proposal&&stated('research_manager')&&sameProduct(proposal)&&(mode==='quick'?rawReport?.risk===undefined:!!risk&&judged('reviewer'))
      ?{kind:'published' as const,proposal,outcome:v.outcome as string,...(mode==='standard'&&risk?{risk}:{})}:null
  const analysts=Array.isArray(v.analysts)?v.analysts.flatMap(item=>{
    const row=object(item)
    return row&&nonempty(row.role)&&nonempty(row.status)?[{role:row.role,status:row.status,taskId:stringValue(row.taskId),revision:revisionValue(row.revision)}]:[]
  }):[]
  const timeline=Array.isArray(v.timeline)?v.timeline.flatMap(item=>{
    const row=object(item)
    return row&&nonempty(row.id)&&nonempty(row.kind)&&nonempty(row.at)&&Number.isFinite(Date.parse(row.at))
      ?[{id:row.id,kind:row.kind,at:row.at,taskId:stringValue(row.taskId),stage:stringValue(row.stage),role:stringValue(row.role),
        round:revisionValue(row.round),excerpt:shortText(row.excerpt,120),source:shortText(row.source,40),
        bars:revisionValue(row.bars),through:isoDay(row.through)?row.through:undefined,
        category:shortText(row.category,20),outcome:['ok','none','unavailable'].includes(row.status as string)?row.status as string:undefined,
        count:typeof row.count==='number'&&Number.isSafeInteger(row.count)&&row.count>=0?row.count:undefined,
        seconds:typeof row.seconds==='number'&&Number.isSafeInteger(row.seconds)&&row.seconds>0?row.seconds:undefined,
        code:typeof row.code==='string'&&/^[A-Z_]{1,60}$/.test(row.code)?row.code:undefined}]:[]
  }):[]
  const rawCoverage=object(v.coverage)
  const coverage=rawCoverage?Object.fromEntries(Object.entries(rawCoverage).filter(
    (entry):entry is [string,'available'|'missing']=>/^[a-z_]{1,40}$/.test(entry[0])&&(entry[1]==='available'||entry[1]==='missing'))):null
  const rawLive=object(v.live)
  const live=rawLive&&nonempty(rawLive.role)?{role:rawLive.role,
    since:typeof rawLive.since==='string'&&Number.isFinite(Date.parse(rawLive.since))?rawLive.since:undefined,
    tools:(Array.isArray(rawLive.tools)?rawLive.tools:[]).slice(-8).flatMap(item=>{
      const call=object(item)
      return call&&nonempty(call.name)&&typeof call.input==='string'?[{name:shortText(call.name,60)!,input:shortText(call.input,200)??'',done:call.done===true}]:[]
    })}:null
  const tasks=Array.isArray(v.tasks)?v.tasks.flatMap(item=>{
    const t=object(item)
    return t&&nonempty(t.id)&&typeof t.title==='string'&&typeof t.status==='string'&&typeof t.revision==='number'?
      [{id:t.id,title:t.title,status:t.status,revision:t.revision}]:[]
  }):[]
  const rawPhase=object(v.nativePhase)
  const phaseTask=rawPhase&&tasks.find(task=>task.id===rawPhase.taskId&&task.status===rawPhase.status&&task.revision===rawPhase.revision)
  const nativePhase=phaseTask&&typeof rawPhase?.stage==='string'&&rawPhase.stage===v.stage?
    {stage:rawPhase.stage,taskId:phaseTask.id,status:phaseTask.status,revision:phaseTask.revision}:undefined
  return {runId,rootSessionId:stringValue(v.rootSessionId),symbol:stringValue(v.symbol),...stockName(v),asOf:isoDay(v.asOf)?v.asOf:undefined,...spotSnapshot(v.spot),status:v.status,code:stringValue(v.code),outcome:stringValue(v.outcome),stage:stringValue(v.stage)??'unknown',
    evidenceVersion:stringValue(v.evidenceVersion),pendingRoles:strings(v.pendingRoles),evidence,products,tasks,nativePhase,mode,...(reading?{reading}:{}),
    ...(Array.isArray(v.horizons)&&v.horizons.length>0&&v.horizons.every(horizon)?{horizons:horizonIds.filter(id=>(v.horizons as unknown[]).includes(id))}:{}),
    report, analysts, timeline, live, coverage, researchQuestion:stringValue(v.researchQuestion),chart:readRunChart(v.chart,v.symbol,v.asOf),
  }
}

/** One same-origin request per submit. A lost receipt is never recreated by the browser. */
export function createTerminalHost(
  request: typeof fetch=(url,options)=>fetch(url,options),
):TerminalHost {
  async function call(url:string, options:RequestInit = {}) {
    const result=await request(url,{...options,credentials:'same-origin',signal:options.signal?AbortSignal.any([options.signal,AbortSignal.timeout(12_000)]):AbortSignal.timeout(12_000),cache:'no-store'})
    if(result.status===401||result.status===403)throw new TerminalRequestError(result.status===401?'UNAUTHORIZED':'FORBIDDEN',false)
    const raw=object(await result.json().catch(()=>null))
    if(!raw)throw new TerminalRequestError('INVALID_RECEIPT',false)
    return raw
  }
  return {
    replies:(emit,signal)=>readReplyStream(request,emit,signal),
    seats:(emit,signal)=>readSeatStream(request,emit,signal),
    async conversation(signal?:AbortSignal){
      const raw=await call(conversationEndpoint,{signal})
      if(raw.ok!==true||!Array.isArray(raw.turns))throw new TerminalRequestError(stringValue(raw.code)??'UNAVAILABLE',false)
      return parseTranscript(raw.turns)
    },
    async send({requestId,text}){
      const raw=await call(conversationEndpoint,{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({requestId,text})})
      if(raw.ok!==true)throw new TerminalRequestError(stringValue(raw.code)??'INVALID_RECEIPT',raw.ok===false&&raw.retrySafe===true)
      const turn=parseTurn(raw.turn)
      if(turn.requestId!==requestId||turn.text!==text)throw new TerminalRequestError('INVALID_RECEIPT',false)
      return turn
    },
    async resume(requestId:string,version:number){
      const raw=await call(conversationEndpoint,{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({action:'resume',requestId,version})})
      if(raw.ok!==true)throw new TerminalRequestError(stringValue(raw.code)??'INVALID_RECEIPT',false)
      const turn=parseTurn(raw.turn)
      if(turn.requestId!==requestId||!turn.runId)throw new TerminalRequestError('INVALID_RECEIPT',false)
      return turn
    },
    async abandon(requestId:string){
      const raw=await call(conversationEndpoint,{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({action:'abandon',requestId})})
      if(raw.ok!==true)throw new TerminalRequestError(stringValue(raw.code)??'INVALID_RECEIPT',false)
      const turn=parseTurn(raw.turn)
      if(turn.requestId!==requestId)throw new TerminalRequestError('INVALID_RECEIPT',false)
      return turn
    },
    async gathered(requestId){
      const raw=await call(endpoint+'?gathering='+encodeURIComponent(requestId))
      return raw.ok===true?parseGathered(raw.gathered):null
    },
    async answerCards(requestId){
      const raw=await call(conversationEndpoint+'?cards='+encodeURIComponent(requestId))
      if(raw.ok!==true)throw new TerminalRequestError(stringValue(raw.code)??'UNAVAILABLE',true)
      return parseAnswerCards(raw.cards,readRunChart)
    },
    async resolve(question,signal):Promise<readonly TerminalSubject[]>{
      const v=await call(endpoint+'/resolve',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({query:question}),signal})
      if(v.ok!==true||!Array.isArray(v.matches)||v.matches.length>20)throw new TerminalRequestError(stringValue(v.code)??'UNAVAILABLE',true)
      const result:TerminalSubject[]=[]
      for(const raw of v.matches){
        const row=object(raw)
        if(!row||typeof row.symbol!=='string'||!/^\d{6}\.(SH|SZ|BJ)$/.test(row.symbol)||!nonempty(row.name)||!row.name.trim()||result.some(item=>item.symbol===row.symbol))throw new TerminalRequestError('INVALID_RECEIPT',true)
        const asOf=typeof row.asOf==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(row.asOf)?row.asOf:undefined
        result.push({symbol:row.symbol,name:row.name,asOf})
      }
      return result
    },
    async submit(input:Submission):Promise<TerminalReceipt> {
      const {requestId}=input
      const v=await call(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...input,requestId})})
      const r=object(v.receipt)
      if(r&&nonempty(r.runId)&&nonempty(r.rootSessionId)&&r.requestId===requestId){
        const receipt={runId:r.runId,rootSessionId:r.rootSessionId,requestId,
          messageId:stringValue(r.messageId),symbol:input.symbol,asOf:input.asOf,status:stringValue(r.status)??(v.ok===true?'accepted':'unavailable')}
        return {runId:receipt.runId,rootSessionId:receipt.rootSessionId,messageId:receipt.messageId,status:receipt.status}
      }
      throw new TerminalRequestError(stringValue(v.code)??'INVALID_RECEIPT',v.ok===false&&v.retrySafe===true)
    },
    async list(){
      const v=await call(endpoint)
      if(v.ok!==true||!Array.isArray(v.runs))throw new TerminalRequestError(stringValue(v.code)??'UNAVAILABLE',true)
      return v.runs.flatMap(item=>{
        const row=object(item)
        if(!row||!nonempty(row.runId))return []
        return [{runId:row.runId,rootSessionId:nonempty(row.rootSessionId)?row.rootSessionId:undefined,symbol:stringValue(row.symbol),...stockName(row),asOf:stringValue(row.asOf),...spotSnapshot(row.spot),status:stringValue(row.status)??'unavailable',
          ...(typeof row.code==='string'&&{code:row.code}),
          ...(typeof row.startedAt==='string'&&Number.isFinite(Date.parse(row.startedAt))&&{startedAt:row.startedAt}),
          ...(nonempty(row.researchQuestion)&&{question:row.researchQuestion.slice(0,200)})}]
      })
    },
    async recover(requestId:string){
      const v=await call(endpoint+'?'+new URLSearchParams({requestId}))
      if(v.ok!==true){if(v.code==='NOT_FOUND'||v.code==='RUN_NOT_FOUND')return null;throw new TerminalRequestError(stringValue(v.code)??'UNAVAILABLE',true)}
      const r=object(v.receipt)
      if(!r||!nonempty(r.runId)||!nonempty(r.rootSessionId)||r.requestId!==requestId)return null
      const receipt={runId:r.runId,rootSessionId:r.rootSessionId,requestId,messageId:stringValue(r.messageId),
        status:stringValue(r.status)??'unavailable',symbol:stringValue(r.symbol),asOf:stringValue(r.asOf)}
      return receipt
    },
    async read(runId:string){
      if(!nonempty(runId))return null
      const v=await call(endpoint+'?'+new URLSearchParams({runId}))
      if(v.ok!==true){if(v.code==='NOT_FOUND'||v.code==='RUN_NOT_FOUND')return null;throw new TerminalRequestError(stringValue(v.code)??'UNAVAILABLE',true)}
      return parseRun(v.view,runId)
    },
  }
}


/** Let textarea and IME handle everything except unmodified Enter. */
export function isResearchSendKey(key:string, shift:boolean, composing:boolean, keyCode:number):boolean {
  return key==='Enter'&&!shift&&!composing&&keyCode!==229
}

/** Never infer that an accepted run ended from a failed read or a history summary. */
export function researchRunIsSettled(status:string|undefined):boolean {
  return status!==undefined&&['completed','failed','cancelled','timed_out','interrupted'].includes(status)
}

/** A study its owner gave up on is over, though its own record was never closed. */
export function closedRun<R extends {status:string;code?:string}>(run:R,status:string|undefined):R {
  return status==='failed'&&run.status==='reconciliation_needed'&&run.code!=='RESEARCH_RECEIPT_UNREADABLE'?{...run,status}:run
}

/** Only these statuses can still change on their own; anything else waits for a new signal. */
export function researchRunIsLive(status:string|undefined):boolean {
  return status!==undefined&&['queued','starting','running','in_progress'].includes(status)
}

/**
 * Delay before the next card read, or undefined to stop. A missing, unreadable
 * or reconciling run does not change by itself, so it is read again only when
 * the conversation moves or the owner asks. Network errors retry a few times.
 */
export function nextResearchPoll(result:{status?:string}|{missing:true}|{failures:number}):number|undefined {
  if('failures' in result)return result.failures<=5?5000:undefined
  if('missing' in result)return undefined
  return researchRunIsLive(result.status)?2000:undefined
}

/** The list is a receipt feed, not a live task state. */
export function historyDisplayState(
  summary: Readonly<{runId:string;rootSessionId?:string;status:string}>,
  detail: Readonly<{runId:string;rootSessionId?:string;status:string;outcome?:string}> | null,
  fresh: boolean,
): Readonly<{status:string;isReceipt:boolean}> {
  if (fresh && detail?.runId === summary.runId && detail.rootSessionId
    && detail.rootSessionId === summary.rootSessionId) return {status:detail.outcome??detail.status,isReceipt:false}
  return {status:summary.status,isReceipt:true}
}


export function researchSubmissionLabel(state:'submitting'|'failed'|'unknown'):string {
  return state==='submitting'?'正在提交，尚未收到回执…':state==='failed'?'未能提交研究':'提交结果尚未确认'
}

/** Motion only follows fresh, matching native task state, never a local receipt or stale read. */
export function researchPhaseIsRunning(run:string|undefined, task:string|undefined, current:boolean, fresh:boolean):boolean {
  return fresh&&current&&(run==='running'||run==='in_progress')&&(task==='running'||task==='in_progress')
}


/** A known in-flight run resumes inline ahead of the old selected view. */
export function initialResearchRunId(active:string|null,selected:string|null):string|null {
  return active?.trim()?active:selected?.trim()?selected:null
}
