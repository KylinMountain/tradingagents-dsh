import React,{useMemo} from 'react'
import {markFigures,textBlocks} from './digest'

/** What a sheet is made of: a cover, titled sections and tinted slabs. The digests and the reports are both sheets. */

/** Text with its figures set apart; a rise and a fall in the colours prices have. */
export function Figured({text}:{text:string}){
  const pieces=useMemo(()=>markFigures(text),[text])
  return <>{pieces.map((piece,i)=>piece.mark?
    <b className="fig" key={i} data-tone={piece.mark==='figure'?undefined:piece.mark}>{piece.text}</b>:<React.Fragment key={i}>{piece.text}</React.Fragment>)}</>
}

/** Published words by their own marks: titles, items and lines, in the order they were written. */
export function Prose({text}:{text:string}){
  return <div className="prose">{textBlocks(text).map((block,i)=><React.Fragment key={i}>
    {block.title&&<h4>{block.title}</h4>}
    {block.parts.map((part,j)=>part.kind==='line'?<p key={j}><Figured text={part.text}/></p>:
      <ul className="dots" key={j}>{part.items.map((item,k)=><li key={k}><Figured text={item}/></li>)}</ul>)}
  </React.Fragment>)}</div>
}

/** A titled part of a sheet. The caption repeats the title for the look of it, so it is not read out. */
export function SheetSection({title,caption,note,mark,anchor,children}:{title:string;caption?:string;note?:string;mark?:React.ReactNode;anchor?:string;children:React.ReactNode}){
  return <section className="sheet-section" data-anchor={anchor}>
    <header><h3>{title}</h3>{caption&&<small lang="en" aria-hidden="true">{caption}</small>}{mark}{note&&<p>{note}</p>}</header>
    {children}
  </section>
}
