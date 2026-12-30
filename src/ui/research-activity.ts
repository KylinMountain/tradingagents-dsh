import type {Horizon,SpotSnapshot,TerminalClaim,TerminalProduct,TerminalRun} from './terminal-model'
import {researchRunIsSettled} from './client-api.ts'
import {horizonIds,ownerHorizonIds} from './terminal-model.ts'

export type ActivityLine = Readonly<{
  id:string; at?:string; text:string; excerpt?:string; live?:boolean;
  tools?:readonly {name:string; input:string; done:boolean}[];
}>

const kindNames:Record<string,string>={spot:'盘中快照',market:'日线行情',valuation:'估值',moneyflow:'资金流向',trading:'龙虎榜、大宗交易和两融',chips:'筹码分布',context:'市场与板块',fundamentals:'财务业绩',holders:'股东结构',announcements:'公司公告',news:'新闻'}
export const stanceNames:Record<string,string>={bullish:'偏多',neutral:'中性',bearish:'偏空'}
/** What a study's own states and outcomes are called. */
const statusNames:Record<string,string>= {
  accepted:'已收到', queued:'排队中', starting:'正在启动', completed:'已完成', pending:'等待中', not_started:'还没开始', waiting:'等待中', running:'进行中', unavailable:'状态待确认', in_progress:'进行中', revision_required:'需要修订', approved_for_research:'复核通过',
  revision_exhausted:'修订次数用完', rejected:'复核未通过', unreviewed:'快速研究 · 未复核', failed:'没能完成', cancelled:'已取消',
  timed_out:'超时了', interrupted:'中断了', reconciliation_needed:'正在确认进度',
}
export const statusLabel=(status:string)=>Object.hasOwn(statusNames,status)?statusNames[status]:'状态待确认'
export const horizonNames:Record<Horizon,string>={intraday:'盘中',short:'短期',long:'中长期'}
/** The day a study runs to, and the time of the session's snapshot when it froze one: 2026-12-25 盘中 10:02. */
export const studyDay=(run:{asOf?:string;spot?:SpotSnapshot})=>(run.asOf??'')+(run.spot?' 盘中 '+run.spot.at.slice(11,16):'')
/** Two studies of one stock on one day are two files. */
export const reportFile=(run:{name?:string;symbol?:string;asOf?:string;spot?:SpotSnapshot})=>
  (run.name??run.symbol??'研究')+'-'+studyDay(run).replaceAll(' ','-').replace(':','')+'.md'
/** Which horizons a study looks at when it leaves out the short term or the long; nothing when it has both or none. */
export const horizonNote=({horizons}:{horizons?:readonly Horizon[]})=>horizons?.length&&!ownerHorizonIds.every(id=>horizons.includes(id))?'只看'+horizons.map(id=>horizonNames[id]).join('和'):''
type Indexed<T>=Readonly<{index:number}&T>
/**
 * A view's points, horizon by horizon. `index` is the point's place in the
 * flat list, which is how the figure check names it. A view from before
 * horizons is one group with no horizon.
 */
export function pointGroups(item:TerminalProduct):{horizon?:Horizon;basis:Indexed<{text:string}>[];risks:Indexed<{text:string}>[]}[]{
  if(!item.basis)return []
  const numbered=(texts:readonly string[],from=0)=>texts.map((text,i)=>({text,index:from+i}))
  if(!item.views?.length)return [{basis:numbered(item.basis),risks:numbered(item.risks??[])}]
  let basis=0,risks=0
  return item.views.map(view=>{
    const group={horizon:view.horizon,basis:numbered(view.basis,basis),risks:numbered(view.risks,risks)}
    basis+=view.basis.length;risks+=view.risks.length
    return group
  })
}
/** The analyst's reading of a study by horizon: the facts the report sets out under each horizon. */
export const horizonFacts=(run:TerminalRun)=>run.products?.find(product=>product.role==='desk_analyst'&&product.claims?.some(claim=>claim.horizon))
/** A seat's claims, horizon by horizon in the horizons' order, then any that name none. `index` is the claim's place as written. */
export function claimGroups(item:TerminalProduct):{horizon?:Horizon;claims:Indexed<{claim:TerminalClaim}>[]}[]{
  const all=(item.claims??[]).map((claim,index)=>({claim,index}))
  if(!all.some(row=>row.claim.horizon))return all.length?[{claims:all}]:[]
  return [...horizonIds.map(horizon=>({horizon,claims:all.filter(row=>row.claim.horizon===horizon)})),
    {claims:all.filter(row=>!row.claim.horizon)}].filter(group=>group.claims.length)
}
export const disclaimer='仅为研究参考，不构成投资建议。'
const cloudNotes:Record<string,string>={
  CLOUD_QUOTA_EXHAUSTED:'研究额度用完了，部分资料没取到',
  CLOUD_BLOCKED:'数据服务暂停了，部分资料没取到',
  CLOUD_AUTH_FAILED:'登录已失效，部分资料没取到',
  CLOUD_DEVICE_LIMIT:'账户登录的电脑满了，部分资料没取到',
  CLOUD_UNAVAILABLE:'云端数据服务暂时不可用，部分资料没取到，研究照常进行',
  CLOUD_NOT_CONFIGURED:'云端数据服务还没开通',
}
export const cloudNote=(code:string|undefined)=>code&&Object.hasOwn(cloudNotes,code)?cloudNotes[code]:'云端数据服务没能回答，部分资料没取到'
// Why a seat gave nothing usable, in words. The host names it by a code; one this page has no words for is still a failed model call.
const faultNotes:Record<string,string>={
  MODEL_RATE_LIMIT:'模型限流或额度用完',MODEL_INVALID_REQUEST:'模型拒绝了这次请求',MODEL_TRANSPORT:'连不上模型服务',MODEL_PI_AI_ERROR:'模型服务报错',MODEL_FAILED:'模型调用失败',
  OUTPUT_LIMIT:'回答超出了模型的输出上限',OUTPUT_UNUSABLE:'回答不符合要求的格式',
  HOST_STOPPED:'DSH 中途退出或重启了',
}
export const faultNote=(code:string|undefined)=>!code?undefined:Object.hasOwn(faultNotes,code)?faultNotes[code]
  :code.startsWith('MODEL_')?'模型调用失败（'+code.slice(6)+'）':undefined
export const kindName=(kind:string)=>Object.hasOwn(kindNames,kind)?kindNames[kind]:kind
/** The kinds of evidence a gathered study went without, in plain names. */
export function missingKinds(run:TerminalRun){
  return Object.entries(run.coverage??{}).filter(([,state])=>state==='missing').map(([kind])=>kindName(kind))
}
const stageNames:Record<string,string>={analyst:'资料分析',research:'多空辩论',trader:'形成观点',risk:'复核裁决'}
const toolNames:Record<string,string>={team_task_get:'查看任务',team_task_list:'查看任务列表',ta_research_step:'派出下一位分析师',ta_evidence:'取资料'}
// The kinds of evidence a seat reads on demand, as the Host names them.
const shelfNames:Record<string,string>={bars:'逐日行情',flow:'资金流向',chip:'筹码分布',mkt:'市场环境与指数',brd:'所属板块',fin:'财务业绩',hold:'股东结构',notice:'公司公告',news:'新闻'}
export const shelfName=(kind:string)=>Object.hasOwn(shelfNames,kind)?shelfNames[kind]:kind
// An item of prices, money flow or the market covers a stretch of sessions, so counting those items
// says nothing; the other kinds are a board, a reporting period, an announcement or a news item each.
const shelfUnits:Record<string,string>={brd:'个',fin:'期',notice:'条',news:'条'}
const readCount=(kind:string,count:number)=>Object.hasOwn(shelfUnits,kind)?' '+count+' '+shelfUnits[kind]:Object.hasOwn(shelfNames,kind)?'':' '+count+' 条'
export const toolLabel=(name:string)=>Object.hasOwn(toolNames,name)?toolNames[name]+' · '+name:name

function stageText(stage:string|undefined,round:number|undefined){
  const name=stage&&Object.hasOwn(stageNames,stage)?stageNames[stage]:'下一阶段'
  if(stage==='research'&&round)return round>1?'多空辩论第 '+round+' 轮':'多空辩论第 1 轮'
  return round&&round>1?name+'（第 '+round+' 次修订）':name
}

/** Whether a seat of the study is waiting for its model to answer again. */
export function awaitsModel(run:TerminalRun){
  const last=new Map<string,string>()
  for(const e of run.timeline??[])if(e.role)last.set(e.role,e.kind)
  return [...last.values()].includes('role_waiting')
}

/** Elapsed time as m:ss or h:mm:ss, never negative. */
export function elapsed(since:string|undefined,now:number){
  const ms=since?now-Date.parse(since):NaN
  if(!Number.isFinite(ms)||ms<0)return ''
  const s=Math.floor(ms/1000),h=Math.floor(s/3600),m=Math.floor(s%3600/60),r=String(s%60).padStart(2,'0')
  return h?h+':'+String(m).padStart(2,'0')+':'+r:m+':'+r
}

/**
 * The research as a list of plain steps, oldest first: what was read, which
 * stage started, which role is working and what it called, and a short line
 * of what each role handed in.
 */
export function activityLines(run:TerminalRun,label:(role:string)=>string,now=Date.now()):ActivityLine[]{
  const lines:ActivityLine[]=[]
  for(const e of run.timeline??[]){
    const who=e.role?label(e.role):''
    let text:string|undefined
    switch(e.kind){
      case 'reserved':text='已受理研究请求';break
      case 'chart_ready':text='读取 '+(run.symbol??'')+' 日线 '+(e.bars??0)+' 根'+(e.through?'，截至 '+e.through:'')+(e.source?'（'+e.source+'）':'');break
      case 'chart_missing':text='没有取到日线，只用投研资料继续';break
      case 'evidence_collected':text='取'+kindName(e.category??'')+'：'+(e.outcome==='ok'?(e.category==='holders'?'已取到':(e.count??0)+' 条')+(e.source?'（'+e.source+'）':'')
        :e.outcome==='none'?'这段时间没有':'来源暂时取不到，研究照常进行');break
      case 'cloud_error':text=cloudNote(e.code);break
      case 'evidence_read':text=who+' 取用'+shelfName(e.category??'')+readCount(e.category??'',e.count??0);break
      case 'evidence_unread':text=who+' 没有另取资料，后面各席改读全部资料';break
      case 'native_root_ready':text='研究团队就绪';break
      case 'queued':text='排队等待开始';break
      case 'stage_claimed':text='开始'+stageText(e.stage,e.round);break
      case 'role_claimed':text=who+' 开始工作';break
      case 'role_published':text=who+' 已提交';break
      case 'study_resumed':text='从「'+stageText(e.stage,e.round)+'」继续，沿用原始资料和已完成的研究';break
      case 'role_restored':text=who+' 上次的提交已修复并通过校验';break
      case 'role_waiting':text=who+' 等模型恢复'+(faultNote(e.code)?'（'+faultNote(e.code)+'）':'')+(e.seconds?'，'+e.seconds+' 秒后再试':'');break
      case 'role_correcting':text=who+' 正在按校验提示修正上次的提交';break
      case 'role_retried':text=who+' 没给出可用结果'+(faultNote(e.code)?'（'+faultNote(e.code)+'）':'')+'，重新作答';break
      case 'stage_completed':text=stageText(e.stage,e.round)+'完成';break
      case 'completed':text='研究完成';break
      case 'native_start_failed':text='研究没能启动';break
      case 'native_ended_without_report':text='研究中途结束，没有报告'+(faultNote(e.code)?'：'+faultNote(e.code):'');break
    }
    if(text)lines.push({id:e.id,at:e.at,text,excerpt:e.kind==='role_published'?e.excerpt:undefined})
  }
  if(run.live){
    const time=elapsed(run.live.since,now)
    lines.push({id:'live',at:run.live.since,live:true,tools:run.live.tools,
      text:label(run.live.role)+(run.timeline?.findLast(e=>e.role===run.live!.role)?.kind==='role_waiting'?' 等模型恢复':' 正在工作')+(time?' · 已用 '+time:'')})
  }
  return lines
}

type Part='text'|'claim'|'basis'|'risk'
const findingsIn=(item:TerminalProduct,part:Part,index?:number)=>(item.audit?.unverified??[]).filter(f=>f.part===part&&f.index===index)
/** Figures in one part of a product that the check found in none of the study's evidence. */
export function unverifiedIn(item:TerminalProduct,part:Part,index?:number):string[]{
  return findingsIn(item,part,index).filter(f=>!f.elsewhere).map(f=>f.figure)
}
/** Figures in one part that the study's evidence does state, in items the part does not cite: each with those items. */
export function uncitedIn(item:TerminalProduct,part:Part,index?:number):string[]{
  return findingsIn(item,part,index).flatMap(f=>f.elsewhere?[f.figure+'（见 '+f.elsewhere.join('、')+'）']:[])
}
export const unverifiedNote=(figures:readonly string[])=>'未在引用证据中找到：'+figures.join('、')
export const uncitedNote=(figures:readonly string[])=>'出处没有列入引用：'+figures.join('、')
/** One line on how a product's figures checked out; nothing when it has no figures or was not checked. */
export function auditLine(item:TerminalProduct):string|null{
  const audit=item.audit
  if(!audit||!audit.figures)return null
  const uncited=audit.unverified.filter(f=>f.elsewhere).length, missed=audit.unverified.length-uncited
  const said=[missed&&missed+' 个未在引用证据中找到',uncited&&uncited+' 个的出处没有列入引用'].filter(Boolean)
  const worked=audit.worked?audit.worked+' 个按文中写明的算式算出，':''
  return '数字核对：'+audit.figures+' 个数字，'+worked+(said.length?said.join('，'):(worked?'其余':'')+'都能在引用证据中找到')
}
const flagged=(item:TerminalProduct,part:Part,index?:number)=>{
  const missed=unverifiedIn(item,part,index), uncited=uncitedIn(item,part,index)
  return (missed.length?' ⚠ '+unverifiedNote(missed):'')+(uncited.length?'（'+uncitedNote(uncited)+'）':'')
}
const claimLines=(item:TerminalProduct)=>claimGroups(item).flatMap(group=>[...(group.horizon?['**'+horizonNames[group.horizon]+'**','']:[]),
  ...group.claims.map(({claim,index})=>'- '+claim.text+'（'+claim.evidenceIds.join('、')+'）'+flagged(item,'claim',index)),''])
const checkLines=(item:TerminalProduct)=>{
  const line=auditLine(item), inText=[...unverifiedIn(item,'text'),...uncitedIn(item,'text')]
  return line?[line+(inText.length?'（正文：'+inText.join('、')+'）':'')+'。','']:[]
}
const pointLines=(item:TerminalProduct,part:'basis'|'risk',points:readonly Indexed<{text:string}>[])=>points.map(({text,index})=>'- '+text+flagged(item,part,index))

/** The finished report as Markdown, for copying or saving. */
export function reportMarkdown(run:TerminalRun,label:(role:string)=>string,outcome:(status:string)=>string):string|null{
  const report=run.report
  if(!report)return null
  const lines=['# '+(run.name?run.name+' '+run.symbol:run.symbol??'研究报告')+(run.asOf?' · 研究截至 '+studyDay(run):'')+(horizonNote(run)?' · '+horizonNote(run):''),'']
  if(run.researchQuestion)lines.push('> '+run.researchQuestion.replace(/\n+/g,' '),'')
  const proposal=report.proposal
  if(proposal?.basis){
    // Without a stance the study concluded no direction.
    const stated=proposal.stance
    lines.push(stated?'## 研究结论：'+stanceNames[stated]:'## 研究小结','',proposal.text,'')
    const facts=horizonFacts(run)
    for(const group of pointGroups(proposal)){
      if(group.horizon)lines.push('### '+horizonNames[group.horizon],'')
      const shown=group.horizon&&facts?claimGroups(facts).find(found=>found.horizon===group.horizon):undefined
      if(shown)lines.push('**资料显示**','',...shown.claims.map(({claim,index})=>'- '+claim.text+'（'+claim.evidenceIds.join('、')+'）'+flagged(facts!,'claim',index)),'')
      if(group.basis.length)lines.push(stated?'**主要依据**':'**有利的论据**','',...pointLines(proposal,'basis',group.basis),'')
      if(group.risks.length)lines.push(stated?'**风险点**':'**不利的论据和风险**','',...pointLines(proposal,'risk',group.risks),'')
    }
    lines.push(...checkLines(proposal))
  }
  const {synthesis,risk}=report
  if(synthesis)lines.push('## 研究总监 · 综合','',synthesis.text,'',...claimLines(synthesis),...checkLines(synthesis))
  if(risk){
    lines.push('## '+(risk.role==='reviewer'?'复核':'风控')+' · '+outcome(report.outcome),'',risk.text,'',...claimLines(risk),...checkLines(risk))
    if(risk.limitations?.length)lines.push('**未确认 / 反证**','',...risk.limitations.map(t=>'- '+t),'')
  }else if(run.mode==='quick')lines.push(quickNote,'')
  const gaps=missingKinds(run)
  if(gaps.length)lines.push('本次研究缺少：'+gaps.join('、')+'。','')
  lines.push('---','',disclaimer)
  return lines.join('\n')
}

/** `stopped` is a seat that was at work when the study ended without it; `awaiting`, a live one whose model does not answer for now. */
export type RelaySeat={role:string;label:string;state:'done'|'live'|'wait'|'stopped';awaiting?:true}
export type Relay={seats:RelaySeat[];current?:RelaySeat;gathering:boolean;finished:boolean;since?:string;
  lines:{id:string;text:string}[]}
const teamAfterAnalysts:Record<string,readonly string[]>={
  full:['bull_researcher','bear_researcher','research_manager','trader','risk_judge'],
  standard:['bull_researcher','bear_researcher','research_manager','reviewer'],
  quick:['research_manager'],
}
const seatTitles:Record<string,string>={desk_analyst:'分析师',bull_researcher:'多头研究员',bear_researcher:'空头研究员',research_manager:'研究总监',trader:'交易员',risk_judge:'风控',reviewer:'复核'}
/** What a study's mode is called, and what a quick one went without. */
export const modeNames:Record<string,string>={quick:'快速',standard:'标准',full:'完整'}
export const quickNote='快速研究：只有研究总监一席读证据并给出观点，没有分析师、多空辩论和复核。'
const analystRole=(role:string)=>role.endsWith('_analyst')
/** What a seat is called in the relay line: an analyst by its field, the rest by their job. */
export function seatName(role:string,label:(role:string)=>string){
  return Object.hasOwn(seatTitles,role)?seatTitles[role]:analystRole(role)?label(role)+'分析师':label(role)
}

/**
 * The study as a relay: each seat in the order it works, which one holds the
 * baton now, and the newest few things it did. Data gathering comes first.
 */
export function relayOf(run:TerminalRun,label:(role:string)=>string):Relay{
  const last=new Map<string,string>(), waiting=new Set<string>()
  for(const e of run.timeline??[])if(e.role){
    if(e.kind==='role_claimed'||e.kind==='role_published')last.set(e.role,e.kind)
    if(e.kind==='role_waiting')waiting.add(e.role);else waiting.delete(e.role)
  }
  const analysts=(run.analysts??[]).map(a=>a.role)
  const order=[...analysts,...teamAfterAnalysts[run.mode??'full'].filter(r=>!analysts.includes(r))]
  const finished=run.status==='completed'
  const over=researchRunIsSettled(run.status)
  const liveRole=over?undefined:run.live?.role
  const seats:RelaySeat[]=order.map(role=>{
    const roster=run.analysts?.find(a=>a.role===role)
    const state=finished?'done':role===liveRole?'live'
      :roster?.status==='completed'||last.get(role)==='role_published'?'done'
      :last.get(role)==='role_claimed'||roster&&['running','in_progress'].includes(roster.status)?over?'stopped':'live':'wait'
    return {role,label:seatName(role,label),state,...(state==='live'&&waiting.has(role)&&{awaiting:true as const})}
  })
  const current=seats.find(s=>s.role===liveRole)??seats.find(s=>s.state==='live')
  const started=seats.some(s=>s.state!=='wait')
  const gathering=!finished&&!started&&['queued','running','in_progress','accepted','starting'].includes(run.status)
  const lines:{id:string;text:string}[]=[]
  if(gathering){
    for(const line of activityLines(run,label))if(line.id!=='live')lines.push({id:line.id,text:line.text})
  }else if(current&&run.live?.role===current.role){
    run.live.tools.forEach((call,i)=>lines.push({id:'tool-'+i+'-'+call.name,text:(call.done?'已':'正在')+(Object.hasOwn(toolNames,call.name)?toolNames[call.name]:'调用 '+call.name)}))
  }
  return {seats,current,gathering,finished,since:current?run.live?.since:undefined,lines:lines.slice(-3)}
}

export type FlowNode=RelaySeat&{stage:string;excerpt?:string}
export type FlowEdge={from:string;to:string;kind:'feed'|'pass'|'debate';state:'idle'|'flowing'|'done'}
export type TeamFlow={columns:{id:string;title:string;nodes:FlowNode[]}[];edges:FlowEdge[]}
const columnTitles:Record<string,string>={analysts:'分析团队',debate:'多空辩论',research_manager:'综合观点',trader:'交易方案',reviewer:'独立复核',risk_judge:'风控裁决'}
const seatStages:Record<string,string>={bull_researcher:'research',bear_researcher:'research',research_manager:'trader',trader:'trader',reviewer:'risk',risk_judge:'risk'}
const firstClause=(text:string,max=46)=>{
  const clause=text.replace(/\s+/g,' ').trim().split(/[。；\n]/)[0]
  return clause.length>max?clause.slice(0,max)+'…':clause
}

/**
 * The team as a graph: the analysts in one column, the two sides of the
 * debate in the next, then each seat that hands on alone. An edge is flowing
 * while the seat it leads to works on what the seat before it handed in.
 */
export function teamFlow(run:TerminalRun,label:(role:string)=>string):TeamFlow{
  const {seats}=relayOf(run,label)
  const stages=new Map<string,string>(), excerpts=new Map<string,string>()
  for(const e of run.timeline??[]){
    if(!e.role)continue
    if(e.stage)stages.set(e.role,e.stage)
    if(e.kind==='role_published'&&e.excerpt)excerpts.set(e.role,e.excerpt)
  }
  for(const product of run.products??[])if(product.role&&product.text)excerpts.set(product.role,product.text)
  // A card is narrow and its column says what the seat is, so it carries the short name.
  const node=(seat:RelaySeat):FlowNode=>({...seat,label:label(seat.role),stage:stages.get(seat.role)??(analystRole(seat.role)?'analyst':seatStages[seat.role]??'analyst'),
    excerpt:seat.state==='done'&&excerpts.has(seat.role)?firstClause(excerpts.get(seat.role)!):undefined})
  const columns:TeamFlow['columns']=[]
  for(const seat of seats){
    const id=analystRole(seat.role)?'analysts':seat.role==='bull_researcher'||seat.role==='bear_researcher'?'debate':seat.role
    const last=columns.at(-1)
    if(last?.id===id)last.nodes.push(node(seat))
    // The one analyst of a study by horizon is not a team.
    else columns.push({id,title:seat.role==='desk_analyst'?'资料分析':columnTitles[id]??seat.label,nodes:[node(seat)]})
  }
  const edges:FlowEdge[]=[]
  columns.forEach((column,i)=>{
    if(column.id==='debate'&&column.nodes.length===2){
      const [a,b]=column.nodes
      edges.push({from:a.role,to:b.role,kind:'debate',state:a.state==='done'&&b.state==='done'?'done':a.state==='live'||b.state==='live'?'flowing':'idle'})
    }
    const next=columns[i+1]
    if(!next)return
    for(const from of column.nodes)for(const to of next.nodes)edges.push({from:from.role,to:to.role,kind:column.id==='analysts'?'feed':'pass',
      state:from.state!=='done'||to.state==='wait'||to.state==='stopped'?'idle':to.state==='live'?'flowing':'done'})
  })
  return {columns,edges}
}
