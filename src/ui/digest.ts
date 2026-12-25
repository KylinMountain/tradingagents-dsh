/**
 * How published words are set out on a sheet: the shared digests, which the
 * cloud writes as plain text (numbered section titles, items that open with a
 * dot), and a study's own paragraphs. All of it is layout: no word is changed,
 * added or judged, and text of another shape is shown as it stands.
 */

export type TextPart=Readonly<{kind:'line';text:string}|{kind:'items';items:readonly string[]}>
export type TextBlock=Readonly<{title?:string;parts:readonly TextPart[]}>
/** A text by its own marks: 一、 or 【】 opens a block, a dot opens an item, any other line is a line. The order is the text's. */
export function textBlocks(text:string):TextBlock[]{
  const blocks:{title?:string;parts:({kind:'line';text:string}|{kind:'items';items:string[]})[]}[]=[]
  for(const raw of text.split('\n')){
    const line=raw.trim()
    if(!line)continue
    const title=/^(?:[一二三四五六七八九十]+、\s*(.+)|【([^】]+)】)$/.exec(line)
    if(title){blocks.push({title:title[1]??title[2],parts:[]});continue}
    if(!blocks.length)blocks.push({parts:[]})
    const parts=blocks.at(-1)!.parts, last=parts.at(-1)
    // A hyphen opens an item only with a space after it: "-0.77%" is a figure.
    const item=/^(?:[·•]\s*|[-*]\s+)(.+)$/.exec(line)
    if(!item)parts.push({kind:'line',text:line})
    else if(last?.kind==='items')last.items.push(item[1])
    else parts.push({kind:'items',items:[item[1]]})
  }
  return blocks
}

const opening='（《“「【(', closing='）》”」】)'
/** Where the clauses of a sentence end, leaving out marks inside brackets, quotes and titles. */
function clauseEnds(text:string):number[]{
  const ends:number[]=[]
  let depth=0
  for(let i=0;i<text.length-1;i++){
    if(opening.includes(text[i]))depth++
    else if(closing.includes(text[i]))depth=Math.max(0,depth-1)
    else if(!depth&&'，；。：'.includes(text[i]))ends.push(i)
  }
  return ends
}
// A clause that only sets the scene (截至收盘, 除麻醉药品外) is not yet the news: what follows belongs with it.
const setsScene=/^(?:截至|截止|根据|据|按照|由于|随着|受|除|当地时间|北京时间)|(?:外|后|时|中|下|前|起|来|日|收盘|开盘|称|表示|显示|指出|强调|认为|透露|披露|方面)$/
const wholeAt=26, longest=46
/** An item's opening clause, to be set as its headline, and the rest of the sentence under it. A short item is all headline. */
export function headline(item:string):Readonly<{head:string;rest:string}>{
  const text=item.trim(), whole={head:text.replace(/。$/,''),rest:''}
  if(text.length<=wholeAt)return whole
  let cut=0,from=0
  for(const end of clauseEnds(text)){
    if(cut>=8&&end>longest)break
    cut=end
    if(end>=8&&!setsScene.test(text.slice(from,end)))return {head:text.slice(0,cut),rest:text.slice(cut+1)}
    from=end+1
  }
  return cut<8||text.length<=longest?whole:{head:text.slice(0,cut),rest:text.slice(cut+1)}
}

export type Mark='up'|'down'|'figure'
export type Marked=Readonly<{text:string;mark?:Mark}>
const number=String.raw`\d[\d,]*(?:\.\d+)?`, unit=String.raw`\s?(?:%|个百分点|个?基点|(?:万亿|亿|万)?(?:(?:美|港|欧|日)?元(?:\/[股吨桶克])?|股|倍|家|只|吨|辆|台|手)|万亿|亿|万)`
const index=String.raw`(?:沪深|中证|上证|深证|国证|科创|北证)\d{2,4}`
const figures=new RegExp([
  // Said as a rise or a fall: 收涨1.2%, 跌超 3%, 跌停.
  String.raw`(?<rise>涨停|(?<!涨跌)(?:上涨|收涨|大涨|涨幅|涨)(?:超|逾|近|约|达|至|为|了)?\s?${number}%)`,
  String.raw`(?<fall>跌停|(?:下跌|收跌|大跌|(?<!涨)跌幅|(?<!涨)跌)(?:超|逾|近|约|达|至|为|了)?\s?${number}%)`,
  // Signed. A hyphen between figures is a range or a date, unless the first is an index's name: 沪深300-1.58%.
  String.raw`(?<plus>(?:(?<![\d.])|(?<=${index}))[+＋]${number}(?:${unit})?)`,
  String.raw`(?<minus>(?:(?<![\d.A-Za-z%])|(?<=${index}))[-−]${number}(?:${unit})?)`,
  // An amount with its unit, or an index's level. A bare number may be a year or a count of days, and 9点 the time.
  String.raw`(?<![\d.])${number}${unit}`,
  String.raw`(?<![\d.])\d[\d,]{2,}(?:\.\d+)?\s?点`,
].join('|'),'g')
/** The figures of a text, so that they can be set apart. A rise is up and a fall is down as prices are; the rest are figures only. */
export function markFigures(text:string):Marked[]{
  const pieces:Marked[]=[]
  let from=0
  for(const found of text.matchAll(figures)){
    const {rise,fall,plus,minus}=found.groups!
    if(found.index>from)pieces.push({text:text.slice(from,found.index)})
    pieces.push({text:found[0],mark:rise||plus?'up':fall||minus?'down':'figure'})
    from=found.index+found[0].length
  }
  if(from<text.length)pieces.push({text:text.slice(from)})
  return pieces
}

export type Tint='gold'|'rose'|'steel'|'plain'
const looks:readonly Readonly<{of:RegExp;tint:Tint;caption:string}>[]=[
  {of:/要闻|头条/,tint:'gold',caption:'TOP STORIES'},
  {of:/公司|行业|个股|板块/,tint:'rose',caption:'COMPANIES & SECTORS'},
  {of:/宏观|市场|政策|海外/,tint:'steel',caption:'MACRO & MARKETS'},
]
/** The colour and the caption of a digest's section, by what its title is about. */
export const sectionLook=(title=''):Readonly<{tint:Tint;caption:string}>=>looks.find(look=>look.of.test(title))??{tint:'plain',caption:''}

export type Edition='dawn'|'noon'|'dusk'|'night'
/** Which of the day's four digests a slot is, by the hours the cloud names them by. */
export function editionOf(slot:string):Edition{
  const hour=Number(slot.slice(11,13))
  return hour<10?'dawn':hour<14?'noon':hour<19?'dusk':'night'
}
const dayBefore=(day:string)=>new Date(Date.parse(day)-86400000).toISOString().slice(0,10)
/** A slot's day beside today's, both in Beijing: 今天, 昨天 or 12月21日. */
export function dayName(slot:string,today:string):string{
  const day=slot.slice(0,10)
  return day===today?'今天':day===dayBefore(today)?'昨天':Number(day.slice(5,7))+'月'+Number(day.slice(8))+'日'
}
/** 2026-12-22 as it stands on a cover: 2026.12.22 / 周二. */
export const coverDay=(day:string)=>day.replaceAll('-','.')+' / 周'+'日一二三四五六'[new Date(day).getUTCDay()]
