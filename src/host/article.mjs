/**
 * The page behind a news item. A seat names the item, never an address: only a link that this
 * study's own evidence carries is opened, through DSH's web service and under its limits.
 */
export const maxArticle=3000, articlesPerCall=3, articlesPerSeat=6

const source=/。原文：(https?:\/\/\S+)$/
/** A news item's text with where it was published after it. The page reads the link back off the end. */
export const withLink=(text,url)=>url?text.replace(/。$/,'')+'。原文：'+url:text
/** The link of an item, when it is one to a public site. */
export function linkOf(summary){
  const found=source.exec(String(summary??''))?.[1]
  if(!found||!URL.canParse(found))return undefined
  const {hostname,username,port}=new URL(found)
  // A name on the public web: not an address, not this computer or its network.
  return !username&&!port&&/^(?:[a-z0-9-]+\.)+[a-z]{2,}$/i.test(hostname)&&!/\.(?:local|localhost|internal|lan|home|arpa)$/i.test(hostname)?found:undefined
}

const entities={nbsp:' ',ensp:' ',emsp:' ',lt:'<',gt:'>',quot:'"',apos:"'",ldquo:'“',rdquo:'”',lsquo:'‘',rsquo:'’',mdash:'—',hellip:'…',middot:'·',amp:'&'}
const plain=html=>html.replace(/<[^>]*>/g,'').replace(/&(?:#(\d{1,6})|#x([\da-f]{1,5})|([a-z]{2,8}));/gi,(whole,dec,hex,name)=>
  name?entities[name.toLowerCase()]??whole:String.fromCodePoint(Math.min(dec?Number(dec):Number.parseInt(hex,16),0x10ffff))).replace(/\s+/g,' ').trim()
const words=text=>text.replace(/[^\p{L}\p{N}]/gu,'')
// Some providers give a page as Markdown. Its menus and lists of other stories are links with little beside them.
const image=/!\[[^\[\]]*\]\([^()]*(?:\([^()]*\)[^()]*)*\)/g, link=/\[([^\[\]]*)\]\([^()]*(?:\([^()]*\)[^()]*)*\)/g, address=/<?https?:\/\/[!-~]+/g
function written(line){
  if(/^\s*#{1,6}\s/.test(line))return ''
  const text=line.replace(image,''), beside=text.replace(link,'').replace(address,'')
  return beside!==line&&words(beside).length<12?'':text.replace(link,'$1').replace(address,'').replace(/\s+/g,' ').trim()
}
const blocks=/<\/?(?:address|article|blockquote|body|dd|div|dl|dt|figure|h[1-6]|hr|li|main|ol|p|section|table|td|th|tr|ul)\b[^>]*>/gi
/** The paragraphs of a page. A page that sets its text straight in a block, as short news often is, gives the first block that reads as one: those after it are the site's own and other stories. */
function paragraphs(content){
  const html=content.replace(/<!--[\s\S]*?-->/g,'').replace(/<(script|style|noscript|head|nav|header|footer|aside|form)\b[\s\S]*?<\/\1>/gi,'')
  const marked=[...html.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)].map(match=>plain(match[1]))
  if(marked.some(line=>/[。！？.!?]/.test(line)&&words(line).length>=30))return marked
  const prose=html.split(blocks).map(plain).find(line=>/[。！？]/.test(line)&&words(line).length>=30)
  return prose?[prose]:marked
}
/** The paragraphs of a page that are sentences, without its menus, scripts, headings and slogans. */
export function articleText(content,kind='html'){
  const lines=kind==='html'?paragraphs(content):content.split('\n').map(written)
  const text=[...new Set(lines.filter(line=>line.length>=12&&(/[。！？；.!?;]/.test(line)||line.length>=60)))].join('\n')
  return text.length>maxArticle?text.slice(0,maxArticle-1)+'…':text
}
/** What the page of an item says beyond the item, or why there is nothing: {text} or {note}. */
export async function openArticle(web,summary,signal){
  const url=linkOf(summary)
  if(!url)return {note:'This item has no page to open.'}
  if(typeof web?.fetch!=='function')return {note:'Pages cannot be opened here. Work from the item.'}
  try{
    const page=await web.fetch({url},AbortSignal.any([AbortSignal.timeout(12_000),...(signal?[signal]:[])]))
    if(page?.statusCode!==200||typeof page.body?.content!=='string')throw Error('No page')
    const text=articleText(page.body.content,page.body.kind)
    const known=words(summary), more=text.split('\n').filter(line=>!known.includes(words(line)))
    return more.length&&words(more.join('')).length>=30?{text}:{note:'The page says no more than the item.'}
  }catch{
    signal?.throwIfAborted()
    return {note:'The page could not be opened. Work from the item.'}
  }
}
