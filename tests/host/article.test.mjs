import assert from 'node:assert/strict'
import test from 'node:test'
import { articleText, linkOf, maxArticle, openArticle, withLink } from '../../src/host/article.mjs'

test('only a link to a named public site, written at the end of an item, is a page to open',()=>{
  const at=url=>linkOf(withLink('新闻（2026-12-21）：标题。正文。',url))
  assert.equal(at('https://news.example.com/a/1?x=2'),'https://news.example.com/a/1?x=2')
  for(const wrong of ['http://127.0.0.1/a','http://[::1]/a','http://2130706433/','http://localhost/a','http://nas.local/a','http://box.lan/a','http://metadata.google.internal/a',
    'https://news.example.com:8443/a','https://user:pw@news.example.com/a','file:///etc/passwd'])assert.equal(at(wrong),undefined,wrong)
  // A link inside the text of an item is part of what was written, not where it was published.
  assert.equal(linkOf('新闻：详见 https://news.example.com/a/1 的说明。'),undefined)
  assert.equal(withLink('新闻：标题。'),'新闻：标题。')
})
test('the text of a page is its paragraphs, plain and bounded',()=>{
  const text=articleText('<header><p>首页 行情 数据 公告 研报 登录</p></header><p class="a">公司表示，&ldquo;新产线&rdquo;一期投资 <b>37.8</b>&nbsp;亿元&#12290;</p><p>短句。</p><p>方便，快捷手机查看财经快讯</p><p>公司表示，&ldquo;新产线&rdquo;一期投资 <b>37.8</b>&nbsp;亿元&#12290;</p>')
  assert.equal(text,'公司表示，“新产线”一期投资 37.8 亿元。')
  assert.equal(articleText('<p>'+'长'.repeat(9000)+'</p>').length,maxArticle)
  assert.equal(articleText('一行足够长的纯文本，应当保留下来。\n短\n','text'),'一行足够长的纯文本，应当保留下来。')
})
test('short news set in a block without paragraphs is read too, and only its sentences',()=>{
  const page='<head><title>某公司回答投资者提问，标题也是一句很长很长的话。</title></head><div class="menu"><a>首页</a><a>行情</a></div><p>责任编辑</p>'
    +'<div class="article" id="artibody">\n有投资者向某公司提问。公司回答表示，三季度已进入多家客户的<b>产品验证</b>阶段。\n</div><div>本站声明：文章内容仅供参考，不构成任何建议，读者据此操作所产生的风险由其自行承担。</div>'
  assert.equal(articleText(page),'有投资者向某公司提问。公司回答表示，三季度已进入多家客户的产品验证阶段。')
  // Where the paragraphs are marked, the blocks around them are not read.
  assert.equal(articleText('<div>页面自己的说明文字，写成一句完整的话，与正文没有关系。</div><p>公司公告称，中标金额为十二亿三千万元，工期两年，由全资子公司负责承接并组织实施。</p>'),
    '公司公告称，中标金额为十二亿三千万元，工期两年，由全资子公司负责承接并组织实施。')
})
test('of a page given as Markdown the sentences are kept, not its menus, headings and lists of links',()=>{
  const menu=Array.from({length:60},(_,i)=>'- [栏目'+i+'](https://www.example.com/channel/'+i+'.html)').join('\n')
  const page='# 公司公告全文，今日发布。\n\n'+menu+'\n\n[首页](/) | [行情](/q)\n![图片说明，很长的一段文字。](https://img.example.com/a.png)\n2026-12-25 [另一家公司的新闻标题，很长很长。](https://www.example.com/b.html)\n\n'
    +'公司公告称，[某某股份](https://www.example.com/s_(1).html)全年营收同比增长 12%。详见https://www.example.com/c.html，净利润增长 30%。'
  assert.equal(articleText(page,'text'),'公司公告称，某某股份全年营收同比增长 12%。详见，净利润增长 30%。')
})
test('a page that adds nothing, fails or cannot be reached leaves the item to work from',async()=>{
  const item=withLink('新闻（2026-12-21）：公司中标大单。公司公告称，中标金额为 12.3 亿元，工期两年，由子公司承接。','https://news.example.com/a/1')
  const web=(content,statusCode=200)=>({fetch:async()=>({statusCode,body:{kind:'html',content}})})
  assert.match((await openArticle(web('<p>公司公告称，中标金额为 12.3 亿元，工期两年，由子公司承接。</p>'),item)).note,/no more than the item/)
  assert.match((await openArticle(web('<p>not found, but long enough to be a line</p>',404),item)).note,/could not be opened/)
  assert.match((await openArticle(undefined,item)).note,/cannot be opened here/)
  const halt=AbortSignal.abort(Error('stopped'))
  await assert.rejects(openArticle({fetch:async(_,signal)=>signal.throwIfAborted()},item,halt),/stopped/)
})
