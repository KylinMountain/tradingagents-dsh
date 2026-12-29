import type {TerminalEvidence,TerminalRun} from './terminal-model'

/**
 * How a study's evidence is shown to a reader: what an item is called, its
 * text as separate facts, and the day's market beside the report. Everything
 * here is read from the evidence the Host froze into the study; nothing is
 * computed anew, so the page can never state a figure the analysts did not see.
 */

type Family='stock'|'market'|'news'|'other'
type Kind=Readonly<{prefix:string;name:string;family:Family}>
// The Host's own ids. The longer prefix first: mkt-idx- is not a mkt- item, nor flow-days- and the like a flow- one, nor hold-list- a hold- one.
const kinds:readonly Kind[]=[
  {prefix:'spot-',name:'盘中快照',family:'stock'},
  {prefix:'market-',name:'日线行情',family:'stock'},
  {prefix:'bars-',name:'逐日行情',family:'stock'},
  {prefix:'val-',name:'估值',family:'stock'},
  {prefix:'flow-days-',name:'资金流向逐日',family:'stock'},
  {prefix:'flow-list-',name:'龙虎榜',family:'stock'},
  {prefix:'flow-seats-',name:'龙虎榜席位',family:'stock'},
  {prefix:'flow-block-',name:'大宗交易',family:'stock'},
  {prefix:'flow-margin-',name:'融资融券',family:'stock'},
  {prefix:'flow-',name:'资金流向',family:'stock'},
  {prefix:'chip-',name:'筹码分布',family:'stock'},
  {prefix:'fin-',name:'财报',family:'stock'},
  {prefix:'hold-list-',name:'前十大流通股东',family:'stock'},
  {prefix:'hold-',name:'股东结构',family:'stock'},
  {prefix:'mkt-idx-',name:'主要指数',family:'market'},
  {prefix:'mkt-',name:'大盘',family:'market'},
  {prefix:'brd-',name:'板块',family:'market'},
  {prefix:'notice-',name:'公告',family:'news'},
  {prefix:'news-',name:'新闻',family:'news'},
  {prefix:'gap-',name:'缺少的资料',family:'other'},
]
const kindOf=(id:string)=>kinds.find(kind=>id.startsWith(kind.prefix))
const familyNames:Record<Family,string>={stock:'个股',market:'大盘与板块',news:'公告与新闻',other:'其他'}

/** Split at a mark that is not inside full-width brackets; the mark stays out of the pieces. */
function splitOutside(text:string,mark:string):string[]{
  const pieces:string[]=[]
  let depth=0,from=0
  for(let i=0;i<text.length;i++){
    const c=text[i]
    if(c==='（')depth++
    else if(c==='）')depth=Math.max(0,depth-1)
    else if(c===mark&&!depth){pieces.push(text.slice(from,i));from=i+1}
  }
  pieces.push(text.slice(from))
  return pieces.map(piece=>piece.trim()).filter(Boolean)
}

/**
 * An item's text in its parts. The Host writes "name（where and when）：fact；fact。";
 * text of any other shape is one fact with no name. A news item ends with where it was published.
 */
export function evidenceParts(summary:string):{title:string;meta:string;facts:string[];link?:string}{
  const tail=/。原文：(https?:\/\/\S+)$/.exec(summary)
  if(tail)return {...evidenceParts(summary.slice(0,tail.index+1)),link:tail[1]}
  const head=/^([^（）：；。，\n]{1,16})(?:（((?:[^（）]|（[^（）]*）)*)）)?[：；]/.exec(summary)
  if(!head)return {title:'',meta:'',facts:[summary.trim()].filter(Boolean)}
  const rest=summary.slice(head[0].length).trim().replace(/。$/,'')
  return {title:head[1].trim(),meta:head[2]?.trim()??'',facts:splitOutside(rest,'；')}
}

/** The day an item is of and what else its head says, without the name of the service that gave it. */
export const evidenceDated=(item:TerminalEvidence)=>evidenceParts(item.summary).meta.split('，').filter(part=>part!=='TradingAgents-AShare Cloud').join('，')

const clipped=(text:string,max:number)=>text.length>max?text.slice(0,max)+'…':text
/** What a reader calls an item: its kind in plain words, and which one when a study has several. */
export function evidenceLabel(item:TerminalEvidence,room=14):string{
  const kind=kindOf(item.id)
  if(!kind)return item.id
  const {title,meta,facts}=evidenceParts(item.summary)
  if(kind.prefix==='fin-')return /^\d{4} 年/.test(title)?title:kind.name+' '+item.id.slice(kind.prefix.length)
  if(kind.prefix==='brd-'){
    if(title.startsWith('所属'))return title
    const name=meta.split('，')[0]
    return (title==='概念'||title==='行业')&&name?title+' · '+name:kind.name
  }
  if(kind.prefix==='notice-'||kind.prefix==='news-'){
    const headline=facts[0]?.split('。')[0]??''
    return headline?kind.name+' · '+clipped(headline,room):kind.name
  }
  // A day-by-day table too long for one item goes on in a second.
  return meta.startsWith('续 ')?kind.name+'（续）':kind.name
}

export type Shelf=readonly Readonly<{family:string;name:string;items:readonly Readonly<{id:string;label:string}>[]}>[]
/** A study's evidence by what it is about, in the Host's order. The note on what is missing is not evidence. */
export function evidenceShelf(run:Pick<TerminalRun,'evidence'>):Shelf{
  const order:Family[]=['stock','market','news','other']
  return order.map(family=>({family,name:familyNames[family],
    items:(run.evidence??[]).filter(item=>!item.id.startsWith('gap-')&&(kindOf(item.id)?.family??'other')===family)
      .map(item=>({id:item.id,label:evidenceLabel(item)}))})).filter(group=>group.items.length)
}

/** A summary as its sentences, one to a line, so a paragraph of figures can be read. */
export function sentences(text:string):string[]{
  return text.split(/\n+/).flatMap(line=>{
    const pieces:string[]=[]
    let depth=0,from=0
    for(let i=0;i<line.length;i++){
      const c=line[i]
      if(c==='（')depth++
      else if(c==='）')depth=Math.max(0,depth-1)
      else if(c==='。'&&!depth){pieces.push(line.slice(from,i+1));from=i+1}
    }
    pieces.push(line.slice(from))
    return pieces.map(piece=>piece.trim()).filter(Boolean)
  })
}
