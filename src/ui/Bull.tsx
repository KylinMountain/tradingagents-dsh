import React from 'react'

/** The plugin's mark, a bull's head facing right, in the colour of the text around it. docs/images/icon.svg is the same drawing. */
export function Bull({size}:{size:number}){
  return <svg viewBox="22 26 269 269" width={size} height={size} fill="currentColor" aria-hidden="true">
    <path d="M106 27C70 34 44 58 44 89C44 120 70 144 106 148C68 156 37 192 35 244C88 238 142 262 190 294C183 272 180 262 180 253C180 238 188 230 205 230C222 230 234 234 246 234C258 234 262 225 267 213C270 206 268 203 263 198L200 131C188 117 176 110 152 110C140 109.5 130 108.5 120 107.5C96 104 79 92 79 69C79 52 90 39 106 27Z"/>
    <path d="M231 55C259 69 278 94 278 118C278 142 262 157 240 157L212 127C234 127 249 117 249 97C249 81 241 68 231 55Z"/>
  </svg>
}
