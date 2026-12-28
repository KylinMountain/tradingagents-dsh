import {closeLine,coverFacts,type CoverFact} from './desk-model.ts'
import {coverDay,type Mark} from './digest.ts'
import {sentences} from './report-view.ts'
import {disclaimer,horizonNames,horizonNote,pointGroups,stanceNames,statusLabel,unverifiedIn,unverifiedNote} from './research-activity.ts'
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
  summary:Readonly<{title:string;stance?:NonNullable<TerminalProduct['stance']>;lines:readonly string[];warn?:string}>;
  groups:readonly Group[];
}>

export const website='ta.xiruistar.cn'
export const madeWith='由 DeepSeek Harness 的 TradingAgents-AShare 插件生成'
export const continued='完整报告见插件'
const captions:Readonly<Record<Horizon,string>>={intraday:'INTRADAY',short:'SHORT TERM',long:'LONG TERM'}
const lineDays=60

/** The words of the picture, which are the report page's own. Null where the page shows no report. */
export function shareContent(run:TerminalRun):ShareContent|null{
  const report=run.report, item=report?.proposal?.basis?report.proposal:report?.synthesis
  if(!item||run.stage!=='complete'||run.status!=='completed')return null
  // Only a view states a direction, and only when the study was asked for one.
  const stance=item.basis?item.stance:undefined
  const warned=(part:'text'|'basis'|'risk',index?:number)=>{
    const missed=unverifiedIn(item,part,index)
    return missed.length?{warn:unverifiedNote(missed)}:{}
  }
  const bars=(run.chart?.bars??[]).slice(-lineDays), line=closeLine(bars), only=horizonNote(run)
  const labels=[run.name&&run.symbol,...(only?[only]:(run.horizons??[]).map(id=>horizonNames[id])),run.outcome&&statusLabel(run.outcome)]
  return {
    name:run.name??run.symbol??'研究报告',labels:labels.filter(label=>!!label) as string[],
    day:run.asOf?'截至 '+coverDay(run.asOf)+(run.spot?' 盘中 '+run.spot.at.slice(11,16):''):'',
    facts:coverFacts(run),closes:line&&{...line,days:bars.length},
    summary:{title:stance?'研究结论':item.basis?'研究小结':'阶段综合',...(stance?{stance}:{}),lines:sentences(item.text),...warned('text')},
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

type Wrap=(text:string,size:number,width:number,plain?:boolean)=>readonly TextLine[]
const leading=(size:number)=>Math.round(size*1.68)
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
/** Without its last point. A horizon that would be left with one side is left out whole: half of it would read as a verdict. */
function shorter(content:ShareContent):ShareContent|null{
  const {groups,summary}=content, group=groups.at(-1)
  if(!group)return summary.lines.length>1?{...content,summary:{...summary,lines:summary.lines.slice(0,-1)}}:null
  const longer=group.sides[0].points.length>group.sides[1].points.length?0:1
  if(group.sides[longer].points.length<2)return {...content,groups:groups.slice(0,-1)}
  const sides=group.sides.map((s,i)=>i===longer?{...s,points:s.points.slice(0,-1)}:s) as unknown as Group['sides']
  return {...content,groups:[...groups.slice(0,-1),{...group,sides}]}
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
      marks.push({kind:'spark',x:left,y:top+4,w:shareWidth-side-8-left,h:y-top-46,path:content.closes.path,end:content.closes.end,alpha:beside?1:.35})
      if(beside)say('近 '+content.closes.days+' 个交易日收盘价',shareWidth-side,y-14,20,palette.coverSoft,{right:true})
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
      if(i&&i%across===0)y+=110
      const size=[44,38,32].find(size=>measure(fact.text,font(size,700))<=room-20)??26
      say(fact.name,x,y+16,23,palette.coverSoft)
      say(fact.text,x,y+60,size,!fact.value?palette.coverInk:fact.value>0?palette.coverUp:palette.coverDown,{weight:700})
    })
    y+=86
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
    const {title,stance,lines,warn}=content.summary
    heading(title,'SUMMARY',stance)
    const under=marks.length, top=y, numbered=lines.length>1, x=side+36, indent=numbered?50:0, width=inner-68-indent
    y+=30
    lines.forEach((text,i)=>{
      if(i)y+=18
      if(numbered){
        const number=String(i+1)
        marks.push({kind:'box',x,y:y+8,w:34,h:34,r:17,color:palette.gilt})
        say(number,x+17-measure(number,font(20,700))/2,y+25,20,palette.on,{weight:700})
      }
      y+=write(wrap(text,30,width),x+indent,y,30,palette.ink)
    })
    if(warn)y+=4+write(wrap(warn,22,width,true),x+indent,y+4,22,palette.warning)
    y+=30
    marks.splice(under,0,{kind:'box',x:side,y:top,w:inner,h:y-top,r:18,color:palette.cream,edge:mixed(palette.gilt,palette.sheet,.32)},
      {kind:'box',x:side,y:top+18,w:7,h:y-top-36,r:3.5,color:palette.gilt})
  }

  /** One side's points in a panel; without a place it is only measured. */
  function slab(of:Side,width:number,at?:{x:number;y:number;h:number}):number{
    const pad=28, tint=palette[of.tint], size=28, text=width-pad*2-22
    const put=(lines:readonly TextLine[],x:number,top:number,size:number,ink:string)=>{if(at)write(lines,at.x+x,at.y+top,size,ink);return lines.length*leading(size)}
    if(at){
      marks.push({kind:'box',x:at.x,y:at.y,w:width,h:at.h,r:18,color:mixed(tint,palette.surface,.09),edge:mixed(tint,palette.sheet,.32)},
        {kind:'box',x:at.x+pad,y:at.y+44,w:14,h:14,r:7,color:tint})
      say(of.title,at.x+pad+26,at.y+51,30,tint,{weight:700})
    }
    let down=86
    if(!of.points.length)down+=put(wrap(of.none,26,width-pad*2),pad,down,26,palette.muted)
    of.points.forEach(({text:words,warn},i)=>{
      if(i)down+=18
      if(at)marks.push({kind:'box',x:at.x+pad+2,y:at.y+down+leading(size)/2-4.5,w:9,h:9,r:4.5,color:mixed(tint,palette.surface,.75)})
      down+=put(wrap(words,size,text),pad+22,down,size,palette.ink)
      if(warn)down+=4+put(wrap(warn,22,text,true),pad+22,down+4,22,palette.warning)
    })
    return down+28
  }
  function pair({title,caption,sides}:Group){
    heading(title,caption)
    const half=(inner-gap)/2, tall=sides.map(of=>slab(of,half)), most=Math.max(...tall), least=Math.min(...tall)
    // Side by side as on the page, unless one side would stand mostly empty.
    if(most-least>420&&most>least*1.9)sides.forEach((of,i)=>{
      const h=slab(of,inner)
      if(i)y+=gap
      slab(of,inner,{x:side,y,h})
      y+=h
    })
    else{
      sides.forEach((of,i)=>slab(of,half,{x:side+i*(half+gap),y,h:most}))
      y+=most
    }
  }

  function foot(){
    const top=y, under=marks.length
    y+=44
    marks.push({kind:'box',x:side,y,w:84,h:84,r:19,color:palette.icon},{kind:'bull',x:side+9,y:y+9,size:66})
    say('TradingAgents-AShare',side+106,y+22,32,palette.ink,{weight:700})
    say(madeWith,side+106,y+64,22,palette.muted)
    say(website,shareWidth-side,y+22,38,palette.gilt,{weight:700,right:true})
    y+=114
    marks.push({kind:'box',x:side,y,w:inner,h:1,r:0,color:palette.line})
    y+=24
    say(disclaimer,side,y+16,22,palette.muted)
    y=Math.ceil(y+70)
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
