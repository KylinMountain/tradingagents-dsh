import React from 'react'
import {bullBox,bullShapes} from './bull-path'

/** The plugin's mark, a bull's head facing right, in the colour of the text around it. docs/images/icon.svg is the same drawing. */
export function Bull({size}:{size:number}){
  return <svg viewBox={[bullBox.x,bullBox.y,bullBox.size,bullBox.size].join(' ')} width={size} height={size} fill="currentColor" aria-hidden="true">
    {bullShapes.map(shape=><path key={shape} d={shape}/>)}
  </svg>
}
