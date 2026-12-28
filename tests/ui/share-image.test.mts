import assert from 'node:assert/strict'
import test from 'node:test'
import {disclaimer} from '../../src/ui/research-activity.ts'
import {shareReport} from '../../src/ui/share-image.ts'
import {continued,madeWith,maxHeight,mixed,shareContent,shareLayout,shareWidth,website,type ShareLayout,type ShareMark} from '../../src/ui/share-layout.ts'
import {wrapText} from '../../src/ui/share-text.ts'
import type {TerminalProduct,TerminalRun,TerminalView} from '../../src/ui/terminal-model.ts'

// A Chinese character is as wide as its size and any other a little over half, as in a real face.
const measure=(text:string,font:string)=>[...text].reduce((sum,c)=>sum+(/[\u2e80-\uffef]/.test(c)?1:.56),0)*Number(/ (\d+)px/.exec(font)![1])
const wrap=(text:string,width:number)=>wrapText(text,{font:'400 10px x',markFont:'600 10px x',width,measure})
const said=(line:{runs:readonly {text:string}[]})=>line.runs.map(run=>run.text).join('')

const bars=Array.from({length:80},(_,i)=>({date:'2026-01-01',open:10,high:11,low:9,close:10+Math.sin(i/5),volume:1}))
const sides:Record<string,[string[],string[]]>={
  short:[['收涨1.20%，站上20日均线。','近20日主力净流入6.62亿元。'],['近60日-28.46%，仍低于60日均线234.53元。','跌停60只多于涨停54只。']],
  long:[['营收同比+56.19%。'],['毛利率由24.82%降至22.72%。','市净率 2.47 高于板块中位数。']]}
const viewsOf=(...ids:('short'|'long')[]):TerminalView[]=>ids.map(horizon=>({horizon,basis:sides[horizon][0],risks:sides[horizon][1]}))
const proposal=(views:TerminalView[]|undefined,more:Partial<TerminalProduct>={}):TerminalProduct=>({stage:'research',role:'research_manager',title:'t',evidenceIds:['market-1'],
  text:'股价收208.88元，近5日+0.04%。资金仍有分歧。',basis:views?.flatMap(v=>v.basis)??sides.short[0],risks:views?.flatMap(v=>v.risks)??sides.short[1],...(views?{views}:{}),...more})
const run=(view:TerminalProduct,more:Partial<TerminalRun>={}):TerminalRun=>({runId:'ta-x',symbol:'300750.SZ',name:'宁德时代',asOf:'2026-12-28',status:'completed',stage:'complete',outcome:'approved_for_research',mode:'standard',
  horizons:view.views?.map(v=>v.horizon),chart:{symbol:'300750.SZ',asOf:'2026-12-28',source:'TradingAgents-AShare Cloud',adjustment:'unadjusted',bars},
  evidence:[{id:'market-1',summary:'日线（TradingAgents-AShare Cloud，不复权）；最新收盘 208.88（2026-12-28）；近 5 日 +0.04%，近 20 日 -4.53%，近 60 日 -28.46%。'},
    {id:'val-1',summary:'估值（2026-12-28，TradingAgents-AShare Cloud）：市盈率 TTM 11.02，市净率 2.50，总市值 9665.40 亿元。'}],
  report:{kind:'published',outcome:'approved_for_research',proposal:view},...more})
const lay=(value:TerminalRun)=>shareLayout(shareContent(value)!,measure)
type Text=Extract<ShareMark,{kind:'text'}>
const texts=(layout:ShareLayout)=>layout.marks.filter((mark):mark is Text=>mark.kind==='text')
const words=(layout:ShareLayout)=>texts(layout).map(mark=>mark.text).join('\n')
/** Nothing leaves the picture and no two texts share a place. */
function tidy(layout:ShareLayout){
  const boxes=texts(layout).map(t=>({t:t.text,x:t.x,right:t.x+t.w,top:t.y-t.size*.8,bottom:t.y+t.size*.12}))
  for(const box of boxes)assert.ok(box.x>=47.9&&box.right<=shareWidth-47.9&&box.top>0&&box.bottom<layout.height,JSON.stringify(box))
  for(const [i,a] of boxes.entries())for(const b of boxes.slice(i+1))
    assert.ok(a.right<=b.x+.5||b.right<=a.x+.5||a.bottom<=b.top||b.bottom<=a.top,a.t+' over '+b.t)
  for(const mark of layout.marks)if(mark.kind==='box')assert.ok(mark.h>0&&mark.x>=0&&mark.x+mark.w<=shareWidth&&mark.y+mark.h<=layout.height)
}

test('mixed text fills its lines and loses no word',()=>{
  const text='截至2026-12-28，近5日+0.04%、近60日-28.46%，TTM市盈率11.02低于（板块）中位数，Entech 签署备忘录。'
  for(const width of [70,83,120,200]){
    const lines=wrap(text,width)
    assert.ok(lines.length>1)
    for(const line of lines){
      assert.ok(line.width<=width,said(line)+' '+line.width)
      assert.doesNotMatch(said(line),/^[，。、）]|（$|^ | $/)
    }
    assert.equal(lines.map(said).join('').replaceAll(' ',''),text.replaceAll(' ',''))
  }
})

test('a word and a figure stay whole when a line can hold them, and are cut when it cannot',()=>{
  assert.deepEqual(wrap('主力净流入-14.81亿元。',80).map(said),['主力净流入','-14.81亿元。'])
  assert.deepEqual(wrap('与Entech合作',50).map(said),['与Entech','合作'])
  const long=wrap('见ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789',60)
  assert.ok(long.length>3&&long.every(line=>line.width<=60))
  assert.equal(long.map(said).join(''),'见ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789')
  const figure=wrap('+123456789012345678901234567890元',60)
  assert.ok(figure.every(line=>line.width<=60&&line.runs.every(r=>r.mark==='up')))
  assert.deepEqual(wrap(' \n',50),[])
})

test('figures are marked as on the page, and only where they are asked for',()=>{
  assert.deepEqual(wrap('收-0.77%，额3万元',500)[0].runs.map(({text,mark})=>[text,mark]),[['收',undefined],['-0.77%','down'],['，额',undefined],['3万元','figure']])
  assert.deepEqual(wrapText('收-0.77%',{font:'400 10px x',width:500,measure})[0].runs,[{text:'收-0.77%',mark:undefined,x:0}])
})

test('the picture says what the report says, with the product and the page\'s one disclaimer',()=>{
  const layout=lay(run(proposal(viewsOf('short')))), all=words(layout)
  tidy(layout)
  for(const text of ['TradingAgents-AShare','宁德时代','300750.SZ','只看短期','复核通过','截至 2026.12.28 / 周一','12-28 收盘','208.88 元','+0.04%','-28.46%','11.02','9665.40 亿元','近 60 个交易日收盘价',
    '研究小结','短期','有利的论据','不利的论据和风险',website,madeWith,disclaimer])assert.ok(all.includes(text),text)
  assert.equal(all.split(disclaimer).length,2)
  assert.equal(layout.truncated,false)
  assert.doesNotMatch(all,/中长期|资料显示|TradingAgents-AShare Cloud/)
  assert.ok(layout.marks.some(mark=>mark.kind==='spark'))
  // The panels of the two sides stand side by side, as tall as each other.
  const panels=layout.marks.filter(mark=>mark.kind==='box'&&mark.edge).slice(1) as Extract<ShareMark,{kind:'box'}>[]
  assert.equal(panels.length,2)
  assert.deepEqual([panels[0].y,panels[0].h],[panels[1].y,panels[1].h])
  assert.ok(panels[0].x+panels[0].w<panels[1].x)
})

test('two horizons, none, no chart and no name all lay out',()=>{
  const both=lay(run(proposal(viewsOf('short','long'))))
  tidy(both)
  assert.match(words(both),/短期[^]*中长期[^]*营收同比/)
  const old=lay(run(proposal(undefined),{name:undefined,chart:null,evidence:[],horizons:undefined}))
  tidy(old)
  assert.match(words(old),/论据和风险/)
  assert.ok(!old.marks.some(mark=>mark.kind==='spark'))
  tidy(lay(run(proposal(viewsOf('short')),{name:'一家名字特别特别长的股份有限公司ABCDEFGHIJKLMN',spot:{at:'2026-12-28T10:02:00',price:208.1,pct:-1.2}})))
})

test('a direction is stated only when the report states one',()=>{
  assert.doesNotMatch(words(lay(run(proposal(viewsOf('short','long'))))),/偏多|偏空|中性|研究结论|主要依据/)
  const stated=words(lay(run(proposal(viewsOf('short'),{stance:'bearish'}))))
  for(const text of ['研究结论','偏空','主要依据','风险点'])assert.ok(stated.includes(text),text)
})

test('a figure the check did not find keeps its warning, and an empty side says so',()=>{
  const views:TerminalView[]=[{horizon:'short',basis:[],risks:sides.short[1]}]
  const layout=lay(run(proposal(views,{audit:{figures:3,unverified:[{part:'risk',index:1,figure:'60只'},{part:'text',figure:'208.88元',elsewhere:['bars-1']}]}})))
  tidy(layout)
  assert.match(words(layout),/未在引用证据中找到：60只/)
  assert.doesNotMatch(words(layout),/bars-1/)
  assert.match(words(layout).replaceAll('\n',''),/这个维度上，资料里没有明显有利的论据。/)
})

test('a study without a report has no picture',()=>{
  const done=run(proposal(viewsOf('short')))
  assert.equal(shareContent({...done,report:null}),null)
  assert.equal(shareContent({...done,status:'failed'}),null)
  assert.equal(shareContent({...done,stage:'risk'}),null)
})

test('a report too tall for a canvas ends at a whole point and says where the rest is',()=>{
  const long='主力净流出18.93亿元，各概念成员中位数同步走弱。'.repeat(20)
  const views=(['intraday','short','long'] as const).map(horizon=>({horizon,basis:Array.from({length:6},(_,i)=>horizon+i+'甲'+long),risks:Array.from({length:6},(_,i)=>horizon+i+'乙'+long)}))
  const layout=lay(run(proposal(views)))
  tidy(layout)
  assert.ok(layout.truncated&&layout.height<=maxHeight&&layout.height>maxHeight*.6,String(layout.height))
  const all=words(layout).replaceAll('\n','')
  assert.ok(all.includes(continued)&&all.includes(website)&&all.includes(disclaimer))
  // Every point that is there is there to its last word, and no horizon has one side alone.
  assert.equal(all.split(/甲|乙/).length-1,all.split(long).length-1)
  for(const id of ['intraday','short','long'])assert.equal(all.includes(id+'0甲'),all.includes(id+'0乙'))
  // With no points left to drop, the summary's last sentences go.
  const wordy=lay(run(proposal(viewsOf('short'),{text:('主力净流出，'.repeat(60)+'。').repeat(30)})))
  assert.ok(wordy.truncated&&wordy.height<=maxHeight)
})

test('colours mix as the page mixes them',()=>{
  assert.equal(mixed('#ffffff','#000000',.5),'#808080')
  assert.equal(mixed('#ff5c6b','#212429',0),'#212429')
})

test('one press copies and saves, and says which it could do',async()=>{
  const study=run(proposal(viewsOf('short'))), saved:string[]=[], order:string[]=[]
  const draw=async()=>new Blob(['png'],{type:'image/png'}), save=(_:Blob,name:string)=>{order.push('save');saved.push(name)}
  assert.equal(await shareReport(study,{draw,save,copy:async image=>{await image;order.push('copy')}}),'图片已复制，已保存')
  assert.deepEqual(order,['copy','save'])
  assert.equal(await shareReport(study,{draw,save,copy:async()=>{throw new Error('denied')}}),'这里不能复制图片，已保存')
  assert.deepEqual(saved,Array(2).fill('宁德时代-2026-12-28.png'))
  const broken=async()=>{throw new Error('NO_PICTURE')}
  assert.equal(await shareReport(study,{draw:broken,save,copy:async image=>{await image}}),'图片没有生成')
  assert.equal(saved.length,2)
})
