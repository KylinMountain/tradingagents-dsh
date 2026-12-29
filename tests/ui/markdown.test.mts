import assert from 'node:assert/strict'
import test from 'node:test'
import {inlines,markdownBlocks} from '../../src/ui/markdown.ts'

test('an answer\'s Markdown is read as blocks',()=>{
  const blocks=markdownBlocks('## 大盘：12 月 29 日\n\n当天收涨。\n第二行\n\n**积极面**\n- 上证 **+0.25%**\n- 深证\n  续行\n  - 细项\n\n1. 一\n2) 二\n\n| 概念 | 当日 |\n|---|---:|\n| 电子身份证 | **+4.08%** |\n| 缺一格 |\n\n> 引用\n\n---\n```\n**原样**\n```')
  assert.deepEqual(blocks,[
    {kind:'heading',level:2,text:'大盘：12 月 29 日'},{kind:'text',text:'当天收涨。\n第二行'},{kind:'heading',level:4,text:'积极面'},
    {kind:'list',ordered:false,items:[{text:'上证 **+0.25%**',depth:0},{text:'深证\n续行',depth:0},{text:'细项',depth:1}]},
    {kind:'list',ordered:true,items:[{text:'一',depth:0,mark:'1.'},{text:'二',depth:0,mark:'2.'}]},
    {kind:'table',head:['概念','当日'],rows:[['电子身份证','**+4.08%**'],['缺一格','']],right:[false,true]},
    {kind:'quote',text:'引用'},{kind:'rule'},{kind:'code',text:'**原样**'}])
  // A sentence in bold is a sentence.
  assert.deepEqual(markdownBlocks('**今天多数个股收涨。**'),[{kind:'text',text:'**今天多数个股收涨。**'}])
  // A minus or a number at the head of a line is no list, and a plain answer is itself.
  assert.deepEqual(markdownBlocks('-0.51% 是中位数\n3562.50 点'),[{kind:'text',text:'-0.51% 是中位数\n3562.50 点'}])
  assert.deepEqual(markdownBlocks(''),[])
})

test('words within a line keep their marks out of sight; only a web address is a link',()=>{
  assert.deepEqual(inlines('收 **3562.50点，+0.25%**；`x*y` *斜体* [原文](https://a.cn/b)'),[
    {text:'收 '},{text:'3562.50点，+0.25%',bold:true},{text:'；'},{text:'x*y',code:true},{text:' '},{text:'斜体',italic:true},{text:' '},{text:'原文',href:'https://a.cn/b'}])
  assert.deepEqual(inlines('[点我](javascript:alert(1)) <b>x</b>').some(part=>part.href),false)
  assert.deepEqual(inlines('见 https://a.cn/b。'),[{text:'见 '},{text:'https://a.cn/b',href:'https://a.cn/b'},{text:'。'}])
  assert.deepEqual(inlines('*ST 某某 2*3*4'),[{text:'*ST 某某 2*3*4'}])
})

test('what is only half written is not shown as its marks',()=>{
  assert.deepEqual(inlines('上涨 **3312',true),[{text:'上涨 '},{text:'3312',bold:true}])
  assert.deepEqual(inlines('上涨 **',true),[{text:'上涨 '}])
  assert.deepEqual(markdownBlocks('排名：\n\n| 概念 | 当',true),[{kind:'text',text:'排名：'}])
  assert.equal(markdownBlocks('| 概念 | 当日 |\n|---|---|\n| 电',true)[0].kind,'table')
})
