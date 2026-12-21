import type {TerminalEvidence,TerminalRun} from './terminal-model'

/**
 * How a study's evidence is shown to a reader: what an item is called, its
 * text as separate facts, and the day's market beside the report. Everything
 * here is read from the evidence the Host froze into the study; nothing is
 * computed anew, so the page can never state a figure the analysts did not see.
 */

type Family='stock'|'market'|'news'|'other'
type Kind=Readonly<{prefix:string;name:string;family:Family}>
// The Host's own ids. The longer prefix first: mkt-idx- is not a mkt- item.
const kinds:readonly Kind[]=[
  {prefix:'market-',name:'日线行情',family:'stock'},
  {prefix:'val-',name:'估值',family:'stock'},
  {prefix:'flow-',name:'资金流向',family:'stock'},
  {prefix:'fin-',name:'财报',family:'stock'},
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
 * text of any other shape is one fact with no name.
 */
export function evidenceParts(summary:string):{title:string;meta:string;facts:string[]}{
  const head=/^([^（）：；。，\n]{1,16})(?:（((?:[^（）]|（[^（）]*）)*)）)?[：；]/.exec(summary)
  if(!head)return {title:'',meta:'',facts:[summary.trim()].filter(Boolean)}
  const rest=summary.slice(head[0].length).trim().replace(/。$/,'')
  return {title:head[1].trim(),meta:head[2]?.trim()??'',facts:splitOutside(rest,'；')}
}

const clipped=(text:string,max:number)=>text.length>max?text.slice(0,max)+'…':text
/** What a reader calls an item: its kind in plain words, and which one when a study has several. */
export function evidenceLabel(item:TerminalEvidence):string{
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
    return headline?kind.name+' · '+clipped(headline,14):kind.name
  }
  return kind.name
}

export type Shelf=readonly Readonly<{family:string;name:string;items:readonly Readonly<{id:string;label:string}>[]}>[]
/** A study's evidence by what it is about, in the Host's order. The note on what is missing is not evidence. */
export function evidenceShelf(run:Pick<TerminalRun,'evidence'>):Shelf{
  const order:Family[]=['stock','market','news','other']
  return order.map(family=>({family,name:familyNames[family],
    items:(run.evidence??[]).filter(item=>!item.id.startsWith('gap-')&&(kindOf(item.id)?.family??'other')===family)
      .map(item=>({id:item.id,label:evidenceLabel(item)}))})).filter(group=>group.items.length)
}

export type IndexTile=Readonly<{name:string;close:string;pct?:string;tone?:'up'|'down'}>
export type MarketDay=Readonly<{date?:string;marketId?:string;facts:readonly string[];more:number;indexId?:string;indices:readonly IndexTile[]}>
const marketFactsShown=4
/**
 * The market on the study's day, as the analysts were given it: the first
 * facts of the market item, and each index's close and change of the day.
 * Null when the study has neither item.
 */
export function marketDay(run:Pick<TerminalRun,'evidence'>):MarketDay|null{
  const evidence=run.evidence??[]
  const indexItem=evidence.find(item=>item.id.startsWith('mkt-idx-'))
  const market=evidence.find(item=>item.id.startsWith('mkt-')&&!item.id.startsWith('mkt-idx-'))
  if(!market&&!indexItem)return null
  const facts=market?evidenceParts(market.summary).facts:[]
  const indices=indexItem?evidenceParts(indexItem.summary).facts.flatMap(fact=>{
    const read=/^(.+?)(?:（\d{4}-\d{2}-\d{2}）)?收 ([\d.]+) 点(?:，当日 ([+-]?\d+(?:\.\d+)?%))?/.exec(fact)
    if(!read)return []
    const pct=read[3], value=pct?Number.parseFloat(pct):0
    return [{name:read[1],close:read[2],pct,tone:value>0?'up' as const:value<0?'down' as const:undefined}]
  }):[]
  const date=/\d{4}-\d{2}-\d{2}$/.exec((market??indexItem)!.id)?.[0]
  return {date,marketId:market?.id,facts:facts.slice(0,marketFactsShown),more:Math.max(0,facts.length-marketFactsShown),indexId:indexItem?.id,indices}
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
