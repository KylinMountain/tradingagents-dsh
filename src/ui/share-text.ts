import {markFigures,type Mark} from './digest.ts'

/**
 * Lines of mixed Chinese and Latin text for a canvas, which has no layout of
 * its own. Widths come from the caller, so the same rules run in a test.
 */

/** The width of a text in a font, both as a canvas names them. */
export type Measure=(text:string,font:string)=>number
/** With a `markFont` the figures of the text are set apart in it; without one the text is all of a kind. */
export type TextStyle=Readonly<{font:string;markFont?:string;width:number;measure:Measure}>
export type TextRun=Readonly<{text:string;x:number;mark?:Mark}>
export type TextLine=Readonly<{runs:readonly TextRun[];width:number}>

type Token=Readonly<{text:string;mark?:Mark}>
// A line does not open with a mark that closes something, nor end with one that opens it.
const closes=/^[，。、；：！？）》”’」』】〉％…·—,.;:!?)\]}%]/, opens=/[（《“‘「『【〈([{]$/
// Latin letters and digits stay together; any other character may stand alone.
const words=/[\u0021-\u007e\u00a1-\u024f]+|\s+|./gsu

function units(text:string,figures:boolean):Token[][]{
  const found:Token[][]=[], plain=text.replace(/\s+/g,' ').trim()
  for(const {text:piece,mark} of figures?markFigures(plain):[{text:plain,mark:undefined}]){
    // A figure is set as one word: its sign, its number and its unit are read together.
    for(const word of mark?[piece]:piece.match(words)??[]){
      const last=found.at(-1), before=last?.at(-1)?.text
      if(last&&before!==undefined&&word!==' '&&before!==' '&&(closes.test(word)||opens.test(before)))last.push({text:word,mark})
      else found.push([{text:word,mark}])
    }
  }
  return found
}

/**
 * The text in lines no wider than the style's. A word or figure wider than a whole line is cut where the
 * line ends, or a character sooner where the next line would open with a mark that closes something.
 */
export function wrapText(text:string,{font,markFont,width,measure}:TextStyle):TextLine[]{
  const wide=(token:Token)=>measure(token.text,token.mark&&markFont||font)
  const lines:TextLine[]=[]
  let line:Token[]=[], used=0
  function end(){
    while(line.at(-1)?.text===' ')line.pop()
    if(line.length){
      const joined:{text:string;mark?:Mark}[]=[]
      for(const token of line){
        const last=joined.at(-1)
        if(last&&last.mark===token.mark)last.text+=token.text
        else joined.push({...token})
      }
      let x=0
      const runs=joined.map(run=>{const at=x;x+=wide(run);return {...run,x:at}})
      lines.push({runs,width:x})
    }
    line=[];used=0
  }
  const put=(token:Token,size:number)=>{line.push(token);used+=size}
  for(const unit of units(text,!!markFont)){
    if(unit[0].text===' '){if(line.length)put(unit[0],wide(unit[0]));continue}
    const size=unit.reduce((sum,token)=>sum+wide(token),0)
    if(used+size>width&&line.length)end()
    if(size<=width){for(const token of unit)put(token,wide(token));continue}
    for(const token of unit)for(const char of token.text){
      const one={text:char,mark:token.mark}, step=wide(one)
      if(used+step>width&&line.length){
        const carried:Token[]=[]
        while(line.length>1&&(closes.test((carried[0]??one).text)||opens.test(line.at(-1)!.text)))carried.unshift(line.pop()!)
        end()
        for(const token of carried)put(token,wide(token))
      }
      put(one,step)
    }
  }
  end()
  return lines
}
