/**
 * The Markdown a model writes in an answer, as blocks to draw: headings,
 * lists, tables, quotes, code, rules and paragraphs. It is read as text and
 * never as HTML, and only a web address becomes a link.
 */
export type Item=Readonly<{text:string;depth:number;mark?:string}>
export type Block=Readonly<
  |{kind:'heading';level:number;text:string}
  |{kind:'list';ordered:boolean;items:readonly Item[]}
  |{kind:'table';head:readonly string[];rows:readonly (readonly string[])[];right:readonly boolean[]}
  |{kind:'quote'|'code'|'text';text:string}
  |{kind:'rule'}>
export type Inline=Readonly<{text:string;bold?:true;italic?:true;code?:true;href?:string}>

const boldLine=/^ {0,3}\*\*([^*]{1,30}[^*。！？!?])\*\*[：:]?\s*$/
const headingLine=/^ {0,3}(#{1,6})\s+(.*?)\s*#*$/, itemLine=/^(\s*)(?:([-*+•])|(\d{1,3})[.)])\s+(.*)$/
const ruleLine=/^ {0,3}([-*_])(?:\s*\1){2,}\s*$/, dividerLine=/^\s*\|?\s*:?-{1,}:?\s*(?:\|\s*:?-{1,}:?\s*)*\|?\s*$/
const cells=(line:string)=>line.trim().replace(/^\|/,'').replace(/(?<!\\)\|$/,'').split(/(?<!\\)\|/).map(cell=>cell.trim().replace(/\\\|/g,'|'))
const tableAt=(lines:readonly string[],i:number)=>lines[i].includes('|')&&i+1<lines.length&&lines[i+1].includes('-')&&lines[i+1].includes('|')&&dividerLine.test(lines[i+1])

/** `live`: the text is still being written, so what is only half there is not shown as its marks. */
export function markdownBlocks(source:string,live=false):Block[]{
  const lines=source.replace(/\r\n?/g,'\n').split('\n'), blocks:Block[]=[]
  let text:string[]=[]
  const flush=()=>{if(text.length)blocks.push({kind:'text',text:text.join('\n')});text=[]}
  for(let i=0;i<lines.length;i++){
    const line=lines[i]
    if(!line.trim()){flush();continue}
    if(/^\s*```/.test(line)){
      flush()
      const code:string[]=[]
      while(++i<lines.length&&!/^\s*```\s*$/.test(lines[i]))code.push(lines[i])
      blocks.push({kind:'code',text:code.join('\n')})
      continue
    }
    const heading=headingLine.exec(line)
    if(heading){flush();if(heading[2])blocks.push({kind:'heading',level:heading[1].length,text:heading[2]});continue}
    // A short line all in bold is how many models head a part.
    const bold=!text.length&&boldLine.exec(line)
    if(bold){blocks.push({kind:'heading',level:4,text:bold[1]});continue}
    if(ruleLine.test(line)){flush();blocks.push({kind:'rule'});continue}
    if(tableAt(lines,i)){
      flush()
      const head=cells(line), right=cells(lines[i+1]).map(mark=>mark.endsWith(':')&&!mark.startsWith(':')), rows:string[][]=[]
      for(i+=2;i<lines.length&&lines[i].includes('|');i++)rows.push(head.map((_,n)=>cells(lines[i])[n]??''))
      i--
      blocks.push({kind:'table',head,rows,right})
      continue
    }
    if(live&&/^\s*\|/.test(line)&&i>=lines.length-2){flush();break} // a table's first line, before the one that says it is a table
    if(/^\s*>/.test(line)){
      flush()
      const quote=[line]
      while(i+1<lines.length&&/^\s*>/.test(lines[i+1]))quote.push(lines[++i])
      blocks.push({kind:'quote',text:quote.map(part=>part.replace(/^\s*>\s?/,'')).join('\n')})
      continue
    }
    const item=itemLine.exec(line)
    if(item){
      flush()
      const ordered=item[3]!==undefined, items:{text:string;depth:number;mark?:string}[]=[]
      const base=item[1].length
      for(;i<lines.length;i++){
        const next=itemLine.exec(lines[i])
        if(next&&(next[1].length>base||(next[3]!==undefined)===ordered)&&!ruleLine.test(lines[i]))
          items.push({text:next[4],depth:next[1].length>base+1?1:0,...(next[3]!==undefined&&{mark:next[3]+'.'})})
        else if(!next&&/^\s{2,}\S/.test(lines[i])&&items.length)items[items.length-1].text+='\n'+lines[i].trim()
        // A list goes on over an empty line when the next line is an item of it.
        else if(!lines[i].trim()&&i+1<lines.length&&itemLine.test(lines[i+1])&&(itemLine.exec(lines[i+1])![3]!==undefined)===ordered)continue
        else break
      }
      i--
      blocks.push({kind:'list',ordered,items})
      continue
    }
    text.push(line)
  }
  flush()
  return blocks
}

const web=(href:string)=>/^https?:\/\/[^\s"'<>]+$/i.test(href)?href:undefined
const marks=/(`[^`\n]+`)|(\*\*|__)(?=\S)([\s\S]+?\S|\S)\2|\[([^\]\n]+)\]\((\S+?)\)|(?<![\w*])\*(?=[^\s*])([^*\n]*[^\s*])\*(?![\w*])|(https?:\/\/[^\s"'<>，。；、）)\]]+)/g
export function inlines(source:string,live=false):Inline[]{
  // A bold run still being written is bold already.
  const text=live&&(source.match(/\*\*/g)?.length??0)%2?source.endsWith('**')?source.slice(0,-2):source+'**':source
  const out:Inline[]=[]
  let from=0
  for(const m of text.matchAll(marks)){
    if(m.index>from)out.push({text:text.slice(from,m.index)})
    from=m.index+m[0].length
    if(m[1])out.push({text:m[1].slice(1,-1),code:true})
    else if(m[3])out.push(...inlines(m[3]).map(part=>({...part,bold:true as const})))
    else if(m[4])out.push(web(m[5])?{text:m[4],href:web(m[5])}:{text:m[4]})
    else if(m[6])out.push({text:m[6],italic:true})
    else if(m[7])out.push({text:m[7],href:m[7]})
  }
  if(from<text.length)out.push({text:text.slice(from)})
  return out
}
/** A block's words without its marks, for finding what it is about. */
export const blockText=(block:Block):string=>block.kind==='rule'?'':block.kind==='list'?block.items.map(item=>item.text).join('\n')
  :block.kind==='table'?[block.head,...block.rows].map(row=>row.join(' ')).join('\n'):block.text
