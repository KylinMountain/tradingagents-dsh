import type {TerminalRun} from './terminal-model'

export type ActivityLine = Readonly<{
  id:string; at?:string; text:string; excerpt?:string; live?:boolean;
  tools?:readonly {name:string; input:string; done:boolean}[];
}>

const kindNames:Record<string,string>={market:'日线行情',fundamentals:'财务业绩',announcements:'公司公告',news:'新闻'}
export const stanceNames:Record<string,string>={bullish:'偏多',neutral:'中性',bearish:'偏空'}
export const disclaimer='仅为研究参考，不构成投资建议。'
const cloudNotes:Record<string,string>={
  CLOUD_QUOTA_EXHAUSTED:'今天的数据额度用完了，部分资料没取到',
  CLOUD_AUTH_FAILED:'登录已失效，部分资料没取到',
  CLOUD_DEVICE_LIMIT:'账户登录的电脑满了，部分资料没取到',
  CLOUD_UNAVAILABLE:'云端数据服务暂时不可用，部分资料没取到，研究照常进行',
  CLOUD_NOT_CONFIGURED:'云端数据服务还没开通',
}
export const cloudNote=(code:string|undefined)=>code&&Object.hasOwn(cloudNotes,code)?cloudNotes[code]:'云端数据服务没能回答，部分资料没取到'
export const kindName=(kind:string)=>Object.hasOwn(kindNames,kind)?kindNames[kind]:kind
/** The kinds of evidence a gathered study went without, in plain names. */
export function missingKinds(run:TerminalRun){
  return Object.entries(run.coverage??{}).filter(([,state])=>state==='missing').map(([kind])=>kindName(kind))
}
const stageNames:Record<string,string>={analyst:'资料分析',research:'多空辩论',trader:'交易方案',risk:'风控裁决'}
const toolNames:Record<string,string>={team_task_get:'查看任务',team_task_list:'查看任务列表',ta_research_step:'派出下一位分析师'}
export const toolLabel=(name:string)=>Object.hasOwn(toolNames,name)?toolNames[name]+' · '+name:name

function stageText(stage:string|undefined,round:number|undefined){
  const name=stage&&Object.hasOwn(stageNames,stage)?stageNames[stage]:'下一阶段'
  if(stage==='research'&&round)return round>1?'多空辩论第 '+round+' 轮':'多空辩论第 1 轮'
  return round&&round>1?name+'（第 '+round+' 次修订）':name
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
      case 'evidence_collected':text='取'+kindName(e.category??'')+'：'+(e.outcome==='ok'?(e.count??0)+' 条'+(e.source?'（'+e.source+'）':'')
        :e.outcome==='none'?'这段时间没有':'来源暂时取不到，研究照常进行');break
      case 'cloud_error':text=cloudNote(e.code);break
      case 'native_root_ready':text='研究团队就绪';break
      case 'queued':text='排队等待开始';break
      case 'stage_claimed':text='开始'+stageText(e.stage,e.round);break
      case 'role_claimed':text=who+' 开始工作';break
      case 'role_published':text=who+' 已提交';break
      case 'stage_completed':text=stageText(e.stage,e.round)+'完成';break
      case 'completed':text='研究完成';break
      case 'native_start_failed':text='研究没能启动';break
      case 'native_ended_without_report':text='研究中途结束，没有报告';break
    }
    if(text)lines.push({id:e.id,at:e.at,text,excerpt:e.kind==='role_published'?e.excerpt:undefined})
  }
  if(run.live){
    const time=elapsed(run.live.since,now)
    lines.push({id:'live',at:run.live.since,live:true,tools:run.live.tools,
      text:label(run.live.role)+' 正在工作'+(time?' · 已用 '+time:'')})
  }
  return lines
}

/** The finished report as Markdown, for copying or saving. */
export function reportMarkdown(run:TerminalRun,label:(role:string)=>string,outcome:(status:string)=>string):string|null{
  const report=run.report
  if(!report)return null
  const lines=['# '+(run.symbol??'研究报告')+(run.asOf?' · 研究截至 '+run.asOf:''),'']
  if(run.researchQuestion)lines.push('> '+run.researchQuestion.replace(/\n+/g,' '),'')
  const proposal=report.proposal
  if(proposal?.stance){
    lines.push('## 研究结论：'+stanceNames[proposal.stance],'',proposal.text,'')
    if(proposal.basis?.length)lines.push('**主要依据**','',...proposal.basis.map(t=>'- '+t),'')
    if(proposal.risks?.length)lines.push('**风险点**','',...proposal.risks.map(t=>'- '+t),'')
  }
  lines.push('## 研究总监 · 综合','',report.synthesis.text,'')
  lines.push('## 风控 · '+outcome(report.outcome),'',report.risk.text,'')
  if(report.risk.limitations?.length)lines.push('**未确认 / 反证**','',...report.risk.limitations.map(t=>'- '+t),'')
  const gaps=missingKinds(run)
  if(gaps.length)lines.push('本次研究缺少：'+gaps.join('、')+'。','')
  lines.push('---','',disclaimer)
  return lines.join('\n')
}
