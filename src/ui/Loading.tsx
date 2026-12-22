import React from 'react'

/** A wait that moves: rows where the content will be, with what is being read said for a screen reader. */
export function Loading({label,rows=4}:{label:string;rows?:number}){
  return <div className="skeleton" role="status" aria-label={label} data-rows={rows}>
    {Array.from({length:rows},(_,i)=><i key={i}/>)}
    <span className="sr-only">{label}</span>
  </div>
}
