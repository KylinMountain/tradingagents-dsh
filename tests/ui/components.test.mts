import assert from 'node:assert/strict'
import {readFileSync,readdirSync} from 'node:fs'
import test from 'node:test'

// The bundler lets a component through that a file uses and never imports; the page then breaks when it is drawn.
test('every component a page file draws is imported or made in that file',()=>{
  const dir=new URL('../../src/ui/',import.meta.url), missing:string[]=[]
  for(const file of readdirSync(dir).filter(name=>name.endsWith('.tsx'))){
    const code=readFileSync(new URL(file,dir),'utf8').replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm,'')
    for(const [,name] of code.matchAll(/(?<![\w$.])<([A-Z]\w*)/g))
      if(!new RegExp('(?<![<\\w$.]|</)'+name+'\\b').test(code))missing.push(file+' '+name)
  }
  assert.deepEqual(missing,[])
})
