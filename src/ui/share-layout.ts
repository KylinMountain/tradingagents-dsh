import {closeLine,coverFacts,type CoverFact} from './desk-model.ts'
import {coverDay,type Mark} from './digest.ts'
import {sentences} from './report-view.ts'
import {disclaimer,horizonNames,horizonNote,pointGroups,stanceNames,statusLabel,unverifiedIn,unverifiedNote} from './research-activity.ts'
import {quietZone,siteCode} from './site-code.ts'
import {wrapText,type Measure,type TextLine} from './share-text.ts'
import type {Horizon,TerminalProduct,TerminalRun} from './terminal-model.ts'

/**
 * A finished report as one tall picture: what it says (`shareContent`) and
 * where each word, panel and line stands (`shareLayout`), as a list of marks
 * that share-image.ts puts on a canvas. Nothing here needs a browser.
 */

type Tint='up'|'down'
type Point=Readonly<{text:string;warn?:string}>
type Side=Readonly<{title:string;tint:Tint;points:readonly Point[];none:string}>
type Group=Readonly<{title:string;caption:string;sides:readonly [Side,Side]}>
export type ShareContent=Readonly<{
  name:string;labels:readonly string[];day:string;facts:readonly CoverFact[];
  closes:Readonly<{path:string;end:number;days:number}>|null;
  summary:Readonly<{title:string;stance?:NonNullable<TerminalProduct['stance']>;lines:readonly string[];more:boolean;warn?:string}>;
  groups:readonly Group[];
}>

export const website='ta.xiruistar.cn'
export const madeWith='由 DeepSeek Harness 的 TradingAgents-AShare 插件生成'
export const pitch='DeepSeek Harness 原生 A 股研究插件 · 开箱即用'
export const continued='完整报告见插件'
export const summaryContinued='完整小结见插件'
/** The picture opens with this much of the summary; what sets it apart, the two sides, comes next. */
const summaryLines=4
const captions:Readonly<Record<Horizon,string>>={intraday:'INTRADAY',short:'SHORT TERM',long:'LONG TERM'}
const lineDays=60

/** The words of the picture, which are the report page's own. Null where the page shows no report. */
export function shareContent(run:TerminalRun):ShareContent|null{
  const report=run.report, item=report?.proposal?.basis?report.proposal:report?.synthesis
  if(!item||run.stage!=='complete'||run.status!=='completed')return null
  // Only a view states a direction, and only when the study was asked for one.
  const stance=item.basis?item.stance:undefined
  const warned=(part:'basis'|'risk',index:number)=>{
    const missed=unverifiedIn(item,part,index)
    return missed.length?{warn:unverifiedNote(missed)}:{}
  }
  const lines=sentences(item.text), opening=lines.slice(0,summaryLines), unsaid=lines.slice(summaryLines)
  // A warning goes with its figure: none for one that stands only in the part left out.
  const missed=unverifiedIn(item,'text').filter(figure=>opening.some(line=>line.includes(figure))||!unsaid.some(line=>line.includes(figure)))
  const bars=(run.chart?.bars??[]).slice(-lineDays), line=closeLine(bars), only=horizonNote(run)
  const labels=[run.name&&run.symbol,...(only?[only]:(run.horizons??[]).map(id=>horizonNames[id])),run.outcome&&statusLabel(run.outcome)]
  return {
    name:run.name??run.symbol??'研究报告',labels:labels.filter(label=>!!label) as string[],
    day:run.asOf?'截至 '+coverDay(run.asOf)+(run.spot?' 盘中 '+run.spot.at.slice(11,16):''):'',
    facts:coverFacts(run),closes:line&&{...line,days:bars.length},
    summary:{title:stance?'研究结论':item.basis?'研究小结':'阶段综合',...(stance?{stance}:{}),lines:opening,more:!!unsaid.length,...(missed.length?{warn:unverifiedNote(missed)}:{})},
    groups:pointGroups(item).map(({horizon,basis,risks})=>({
      title:horizon?horizonNames[horizon]:'论据和风险',caption:horizon?captions[horizon]:'FOR AND AGAINST',
      sides:[
        {title:stance?'主要依据':'有利的论据',tint:'up',points:basis.map(({text,index})=>({text,...warned('basis',index)})),none:'这个维度上，资料里没有明显有利的论据。'},
        {title:stance?'风险点':'不利的论据和风险',tint:'down',points:risks.map(({text,index})=>({text,...warned('risk',index)})),none:'这个维度上，资料里没有明显不利的论据。'},
      ]})),
  }
}

/** The plugin's dark colours (theme-css.ts, and the cover's in sheet-css.ts), which the picture keeps whatever the page wears. */
export const palette={
  sheet:'#1b1e23',surface:'#212429',line:'#3a3f48',ink:'#f2f4f7',muted:'#abb2bd',on:'#101216',title:'#f6e9cf',gilt:'#e0ad55',cream:'#2a2720',
  up:'#ff5c6b',down:'#2fd680',warning:'#f0c477',foot:'#14171b',
  cover:['#0b1830','#16345f','#2b5b96'],coverInk:'#ffffff',coverSoft:'#c3daff',coverUp:'#ffb0a4',coverDown:'#86e2b4',spark:'#8fc0ff',dot:'#dca54a',
  icon:'#fcf1e4',iconInk:'#17161a',
} as const
const channels=(hex:string)=>[1,3,5].map(at=>parseInt(hex.slice(at,at+2),16))
/** `share` of one colour over another, as color-mix has it. */
export const mixed=(over:string,under:string,share:number)=>{
  const a=channels(over), b=channels(under)
  return '#'+a.map((c,i)=>Math.round(c*share+b[i]*(1-share)).toString(16).padStart(2,'0')).join('')
}

export type ShareMark=
  |Readonly<{kind:'cover';x:number;y:number;w:number;h:number}>
  |Readonly<{kind:'box';x:number;y:number;w:number;h:number;r:number;color:string;edge?:string}>
  |Readonly<{kind:'text';x:number;y:number;w:number;size:number;text:string;font:string;color:string;spacing?:number}>
  |Readonly<{kind:'spark';x:number;y:number;w:number;h:number;path:string;end:number;alpha:number}>
  |Readonly<{kind:'bull';x:number;y:number;size:number}>
  |Readonly<{kind:'code';x:number;y:number;module:number;rows:readonly string[]}>
/** A text stands on `y`, its baseline; everything else hangs from its top left corner. */
export type ShareLayout=Readonly<{width:number;height:number;marks:readonly ShareMark[];truncated:boolean}>

// Latin and digits from the system's own face, Chinese from the face each system reads best.
const face='-apple-system,"Segoe UI","PingFang SC","Microsoft YaHei","Noto Sans CJK SC",system-ui,sans-serif'
const font=(size:number,weight=400)=>weight+' '+size+'px '+face
export const shareWidth=1080
/** The picture is drawn at twice its size, and a canvas ends at 16384 a side. */
export const shareScale=2
export const maxHeight=Math.floor(16384/shareScale)
const side=48, gap=24, inner=shareWidth-side*2
// Body, warnings and small print. A phone shows the picture at about a third of its size.
const body=34, note=26, small=23

type Wrap=(text:string,size:number,width:number,plain?:boolean)=>readonly TextLine[]
const leading=(size:number)=>Math.round(size*1.6)
const tone=(mark:Mark|undefined,ink:string)=>mark==='up'?palette.up:mark==='down'?palette.down:ink

/** Lays the report out; a report too tall for one canvas loses whole points from its end, and says so. */
export function shareLayout(content:ShareContent,measure:Measure,limit=maxHeight):ShareLayout{
  const wrapped=new Map<string,readonly TextLine[]>()
  const wrap:Wrap=(text,size,width,plain=false)=>{
    const key=size+'|'+width+'|'+text
    let lines=wrapped.get(key)
    if(!lines)wrapped.set(key,lines=wrapText(text,{font:font(size),...(plain?{}:{markFont:font(size,600)}),width,measure}))
    return lines
  }
  let shown:ShareContent|null=content, last=arrange(content,false,wrap,measure)
  while(last.height>limit&&(shown=shorter(shown)))last=arrange(shown,true,wrap,measure)
  return last
}
/**
 * Without the last point of each side, so that neither gains on the other. A horizon that would lose
 * all of a side goes whole: the half left of it would read as a verdict.
 */
function shorter(content:ShareContent):ShareContent|null{
  const {groups,summary}=content, group=groups.at(-1)
  if(!group)return summary.lines.length>1?{...content,summary:{...summary,lines:summary.lines.slice(0,-1),more:true}}:null
  if(group.sides.some(({points})=>points.length===1))return {...content,groups:groups.slice(0,-1)}
  const [first,second]=group.sides, cut=(of:Side)=>({...of,points:of.points.slice(0,-1)})
  return {...content,groups:[...groups.slice(0,-1),{...group,sides:[cut(first),cut(second)]}]}
}

function arrange(content:ShareContent,truncated:boolean,wrap:Wrap,measure:Measure):ShareLayout{
  const marks:ShareMark[]=[]
  let y=0
  /** One line of text around the height `middle`. */
  const say=(text:string,x:number,middle:number,size:number,color:string,{weight=400,right=false,spacing=0}={})=>{
    const w=measure(text,font(size,weight))+spacing*text.length
    marks.push({kind:'text',x:right?x-w:x,y:Math.round(middle+size*.36),w,size,text,font:font(size,weight),color,...(spacing?{spacing}:{})})
    return w
  }
  /** Wrapped lines hanging from `top`; their height. */
  const write=(lines:readonly TextLine[],x:number,top:number,size:number,ink:string)=>{
    lines.forEach((line,i)=>{
      for(const run of line.runs)say(run.text,x+run.x,top+leading(size)*(i+.5),size,tone(run.mark,ink),{weight:run.mark?600:400})
    })
    return lines.length*leading(size)
  }

  function cover(){
    y=44
    marks.push({kind:'box',x:side,y,w:56,h:56,r:13,color:palette.icon},{kind:'bull',x:side+6,y:y+6,size:44})
    say('TradingAgents-AShare',side+72,y+28,31,palette.coverInk,{weight:700})
    if(content.day)say(content.day,shareWidth-side,y+28,26,palette.coverSoft,{right:true})
    y+=56+46
    const top=y, size=[100,84,68,54].find(size=>measure(content.name,font(size,700))<=inner*.62)??54
    const lines=wrapText(content.name,{font:font(size,700),width:inner,measure})
    for(const line of lines){say(line.runs.map(run=>run.text).join(''),side,y+size*.6,size,palette.coverInk,{weight:700});y+=size*1.2}
    y+=14
    let x=side
    for(const label of content.labels){
      const w=measure(label,font(28,600))
      if(x>side&&x+w>shareWidth-side){x=side;y+=42}
      say(label,x,y+21,28,palette.coverSoft,{weight:600})
      x+=w+32
    }
    y+=42
    if(content.closes){
      // Beside the name when there is room, else faint behind it.
      const from=side+Math.max(...lines.map(line=>line.width))+44, beside=lines.length===1&&shareWidth-side-from>=300
      const left=beside?Math.max(from,shareWidth*.4):shareWidth*.36
      marks.push({kind:'spark',x:left,y:top+4,w:shareWidth-side-8-left,h:y-top-50,path:content.closes.path,end:content.closes.end,alpha:beside?1:.35})
      if(beside)say('近 '+content.closes.days+' 个交易日收盘价',shareWidth-side,y-14,22,palette.coverSoft,{right:true})
    }
    y+=34
    facts()
    y+=44
    marks.unshift({kind:'cover',x:0,y:0,w:shareWidth,h:y})
  }
  function facts(){
    const {facts}=content
    if(!facts.length)return
    // Up to four figures make a row; more stand three to a row, under one another.
    const across=facts.length>4?3:facts.length, room=inner/across
    facts.forEach((fact,i)=>{
      const x=side+i%across*room
      if(i&&i%across===0)y+=114
      const size=[44,38,32].find(size=>measure(fact.text,font(size,700))<=room-20)??26
      say(fact.name,x,y+14,26,palette.coverSoft)
      say(fact.text,x,y+62,size,!fact.value?palette.coverInk:fact.value>0?palette.coverUp:palette.coverDown,{weight:700})
    })
    y+=88
  }

  function heading(title:string,caption:string,stance?:string){
    marks.push({kind:'box',x:side,y:y+8,w:8,h:38,r:4,color:palette.gilt})
    let x=side+26
    x+=say(title,x,y+27,38,palette.title,{weight:700})+18
    x+=say(caption,x,y+30,19,palette.muted,{weight:600,spacing:2.6})+18
    if(stance){
      const w=measure(stanceNames[stance],font(26,600))+44
      marks.push({kind:'box',x,y:y+5,w,h:44,r:22,color:stance==='bullish'?palette.up:stance==='bearish'?palette.down:palette.muted})
      say(stanceNames[stance],x+22,y+27,26,palette.on,{weight:600})
    }
    y+=74
  }
  function summary(){
    const {title,stance,lines,more,warn}=content.summary
    heading(title,'SUMMARY',stance)
    const under=marks.length, top=y, numbered=lines.length>1||more, x=side+36, indent=numbered?54:0, width=inner-68-indent
    y+=30
    lines.forEach((text,i)=>{
      if(i)y+=18
      if(numbered){
        const number=String(i+1)
        marks.push({kind:'box',x,y:y+leading(body)/2-18,w:36,h:36,r:18,color:palette.gilt})
        say(number,x+18-measure(number,font(21,700))/2,y+leading(body)/2,21,palette.on,{weight:700})
      }
      y+=write(wrap(text,body,width),x+indent,y,body,palette.ink)
    })
    if(warn)y+=4+write(wrap(warn,note,width,true),x+indent,y+4,note,palette.warning)
    if(more){say(summaryContinued,x+indent,y+36,note,palette.muted);y+=54}
    y+=30
    marks.splice(under,0,{kind:'box',x:side,y:top,w:inner,h:y-top,r:18,color:palette.cream,edge:mixed(palette.gilt,palette.sheet,.32)},
      {kind:'box',x:side,y:top+18,w:7,h:y-top-36,r:3.5,color:palette.gilt})
  }

  /** One side's points in a panel as wide as the picture. */
  function slab({title,tint:which,points,none}:Side){
    const pad=36, tint=palette[which], under=marks.length, top=y, x=side+pad, width=inner-pad*2-26
    marks.push({kind:'box',x,y:y+42,w:16,h:16,r:8,color:tint})
    say(title,x+30,y+50,36,tint,{weight:700})
    y+=92
    if(!points.length)y+=write(wrap(none,note+2,inner-pad*2),x,y,note+2,palette.muted)
    points.forEach(({text,warn},i)=>{
      if(i)y+=20
      marks.push({kind:'box',x:x+3,y:y+leading(body)/2-5,w:10,h:10,r:5,color:mixed(tint,palette.surface,.75)})
      y+=write(wrap(text,body,width),x+26,y,body,palette.ink)
      if(warn)y+=4+write(wrap(warn,note,width,true),x+26,y+4,note,palette.warning)
    })
    y+=30
    marks.splice(under,0,{kind:'box',x:side,y:top,w:inner,h:y-top,r:18,color:mixed(tint,palette.surface,.09),edge:mixed(tint,palette.sheet,.32)})
  }
  function pair({title,caption,sides}:Group){
    heading(title,caption)
    slab(sides[0])
    y+=gap
    slab(sides[1])
  }

  function foot(){
    const top=y=Math.ceil(y), under=marks.length, module=8, plate=(siteCode.length+quietZone*2)*module, right=shareWidth-side-plate
    y+=44
    // Whole pixels for the code: a module between two of them would blur into its neighbour.
    marks.push({kind:'box',x:right,y,w:plate,h:plate,r:18,color:palette.icon},{kind:'code',x:right+quietZone*module,y:y+quietZone*module,module,rows:siteCode})
    marks.push({kind:'box',x:side,y:y+18,w:76,h:76,r:17,color:palette.icon},{kind:'bull',x:side+8,y:y+26,size:60})
    say('TradingAgents-AShare',side+96,y+56,40,palette.ink,{weight:700})
    say(pitch,side,y+138,note,palette.ink)
    say(website,side,y+212,52,palette.gilt,{weight:700})
    y+=plate+36
    marks.push({kind:'box',x:side,y,w:inner,h:1,r:0,color:palette.line})
    y+=22
    say(madeWith,side,y+18,small,palette.muted)
    say(disclaimer,side,y+56,small,palette.muted)
    y+=112
    marks.splice(under,0,{kind:'box',x:0,y:top,w:shareWidth,h:y-top,r:0,color:palette.foot})
  }

  cover()
  y+=44
  summary()
  for(const group of content.groups){y+=48;pair(group)}
  if(truncated){
    y+=40
    say(continued,(shareWidth-measure(continued,font(28,600)))/2,y+22,28,palette.gilt,{weight:600})
    y+=44
  }
  y+=52
  foot()
  return {width:shareWidth,height:y,marks,truncated}
}
