import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import test from 'node:test'
import {disclaimer} from '../../src/ui/research-activity.ts'
import {drawBrief,drawReport,savePicture,sharePicture,type Saved} from '../../src/ui/share-image.ts'
import {briefContent,briefContinued,briefFile,continued,madeWith,maxHeight,mixed,pitch,scanHint,shareContent,shareLayout,shareWidth,summaryContinued,website,type ShareLayout,type ShareMark} from '../../src/ui/share-layout.ts'
import {wrapText} from '../../src/ui/share-text.ts'
import {quietZone,siteCode} from '../../src/ui/site-code.ts'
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

test('no line opens with a closing mark, cut words and figures included',()=>{
  const tokens=['https://example.com/a/very/long/address/that/no/line/holds?id=1234567890','ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789','+123456789012345678901234567890元']
  for(const token of tokens)for(const mark of ['，','。','、','；','）。','”，'])for(let width=30;width<=130;width+=7){
    const text='公告见'+token+mark+'随后收跌', lines=wrap(text,width)
    assert.equal(lines.map(said).join(''),text)
    for(const [i,line] of lines.entries()){
      assert.ok(line.width<=width+1e-9,said(line))
      if(i)assert.doesNotMatch(said(line),/^[，。、；）”]/,width+' '+lines.map(said).join('|'))
    }
  }
})

test('figures are marked as on the page, and only where they are asked for',()=>{
  assert.deepEqual(wrap('收-0.77%，额3万元',500)[0].runs.map(({text,mark})=>[text,mark]),[['收',undefined],['-0.77%','down'],['，额',undefined],['3万元','figure']])
  assert.deepEqual(wrapText('收-0.77%',{font:'400 10px x',width:500,measure})[0].runs,[{text:'收-0.77%',mark:undefined,x:0}])
})

test('the picture says what the report says, with the product and the page\'s one disclaimer',()=>{
  const layout=lay(run(proposal(viewsOf('short')))), all=words(layout)
  tidy(layout)
  for(const text of ['TradingAgents-AShare','宁德时代','300750.SZ','只看短期','复核通过','截至 2026.12.28 / 周一','12-28 收盘','208.88 元','+0.04%','-28.46%','11.02','9665.40 亿元','近 60 个交易日收盘价',
    '研究小结','短期','有利的论据','不利的论据和风险',website,pitch,madeWith,disclaimer])assert.ok(all.includes(text),text)
  assert.equal(all.split(disclaimer).length,2)
  assert.equal(layout.truncated,false)
  assert.doesNotMatch(all,/中长期|资料显示|TradingAgents-AShare Cloud/)
  assert.ok(layout.marks.some(mark=>mark.kind==='spark'))
  // The panels of the two sides are as wide as the picture allows, what is for the stock above what is against it.
  const panels=layout.marks.filter(mark=>mark.kind==='box'&&mark.edge).slice(1) as Extract<ShareMark,{kind:'box'}>[]
  assert.equal(panels.length,2)
  assert.deepEqual(panels.map(({x,w})=>[x,w]),Array(2).fill([48,shareWidth-96]))
  assert.ok(panels[0].y+panels[0].h<panels[1].y)
  assert.ok(texts(layout).filter(t=>t.text.includes('主力净流入')).every(t=>t.size>=32))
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

test('the picture opens with four points of the summary and says where the rest is',()=>{
  const five='第一点收跌1.10%。第二点。第三点。第四点。第五点额2.20亿元。'
  const all=words(lay(run(proposal(viewsOf('short'),{text:five}))))
  assert.match(all,/第四点。[^]*完整小结见插件/)
  assert.doesNotMatch(all,/第五点/)
  assert.ok(!words(lay(run(proposal(viewsOf('short'),{text:five.slice(0,five.indexOf('第五点'))})))).includes(summaryContinued))
  // A warning about a figure goes where the figure goes.
  const warned=(figure:string)=>words(lay(run(proposal(viewsOf('short'),{text:five,audit:{figures:2,unverified:[{part:'text',figure}]}}))))
  assert.match(warned('1.10%'),/未在引用证据中找到：1\.10%/)
  assert.doesNotMatch(warned('2.20亿'),/未在引用证据中找到/)
})

/** The points of each side that are in the picture, horizon by horizon. */
function counts(layout:ShareLayout){
  const all=words(layout).replaceAll('\n','')
  return (['intraday','short','long'] as const).map(id=>['甲','乙'].map(kind=>all.split(new RegExp(id+'\\d'+kind)).length-1))
}
const tall=(basis:number,risks:number,ids:readonly ('intraday'|'short'|'long')[],length=20)=>{
  const long='主力净流出18.93亿元，各概念成员中位数同步走弱。'.repeat(length)
  return {long,run:run(proposal(ids.map(horizon=>({horizon,basis:Array.from({length:basis},(_,i)=>horizon+i+'甲'+long),risks:Array.from({length:risks},(_,i)=>horizon+i+'乙'+long)}))))}
}
test('a report too tall for a canvas ends at a whole point and says where the rest is',()=>{
  const {long,run:study}=tall(6,6,['intraday','short','long']), layout=lay(study)
  tidy(layout)
  assert.ok(layout.truncated&&layout.height<=maxHeight&&layout.height>maxHeight*.6,String(layout.height))
  const all=words(layout).replaceAll('\n','')
  assert.ok(all.includes(continued)&&all.includes(website)&&all.includes(disclaimer))
  // Every point that is there is there to its last word.
  assert.equal(all.split(/甲|乙/).length-1,all.split(long).length-1)
  // With no points left to drop, the summary's last sentences go.
  const wordy=shareLayout(shareContent(run(proposal(viewsOf('short'),{text:('主力净流出，'.repeat(60)+'。').repeat(4)})))!,measure,2400)
  assert.ok(wordy.truncated&&wordy.height<=2400&&words(wordy).includes(summaryContinued))
})
test('a shortened report leans no more to one side than the whole one',()=>{
  for(const [basis,risks] of [[5,5],[6,6],[4,2],[2,5],[1,4],[3,3]]){
    const study=tall(basis,risks,['short','long'],6).run, whole=shareContent(study)!, full=shareLayout(whole,measure,1e6).height
    let cut=0
    for(let limit=full-1;limit>1800;limit-=250){
      const layout=shareLayout(whole,measure,limit)
      for(const [good,bad] of counts(layout).slice(1)){
        assert.ok(good+bad===0||good>0&&bad>0&&good-bad===basis-risks,[basis,risks,limit,good,bad].join(' '))
        if(good&&good<basis)cut++
      }
    }
    assert.ok(cut||Math.min(basis,risks)===1)
  }
  // A side the report itself has nothing on stays empty, and says so to the end.
  const lone=tall(0,6,['short'],12).run, layout=shareLayout(shareContent(lone)!,measure,5000)
  assert.ok(layout.truncated&&counts(layout)[1][1]>0)
  assert.match(words(layout),/没有明显有利的论据/)
})

test('the code in the footer is the one that was made and read back, on whole pixels with its quiet zone',()=>{
  // The hash of the matrix segno made for https://ta.xiruistar.cn, which two readers decoded from a finished picture.
  assert.equal(siteCode.length,25)
  assert.ok(siteCode.every(row=>/^[#.]{25}$/.test(row)))
  assert.equal(createHash('sha256').update(siteCode.join('\n')).digest('hex'),'964d853242b9c554203a33af9cdd3461f613593ff49851c69cf9248778c3f63b')
  const layout=lay(run(proposal(viewsOf('short')))), code=layout.marks.find(mark=>mark.kind==='code')!
  assert.ok(code.kind==='code'&&code.rows===siteCode&&[code.x,code.y,code.module].every(Number.isInteger))
  const size=code.module*siteCode.length, margin=code.module*quietZone
  assert.ok(layout.marks.some(mark=>mark.kind==='box'&&mark.x===code.x-margin&&mark.y===code.y-margin&&mark.w===size+margin*2&&mark.h===mark.w))
})

test('colours mix as the page mixes them',()=>{
  assert.equal(mixed('#ffffff','#000000',.5),'#808080')
  assert.equal(mixed('#ff5c6b','#212429',0),'#212429')
})

const digest=(content:string,slot='2026-12-30 11:40',kind='午间快报')=>({slot,kind,title:kind,content})
const noon=digest('一、要闻\n· 央行开展3000亿元逆回购操作，利率维持不变，市场资金面保持平稳，机构预计月末仍有投放。\n· 沪指收涨0.52%。\n二、公司与行业\n· 甲公司预计全年净利润同比增长20%至30%，主要受益于订单增加和原材料价格回落。\n三、宏观与市场\n· 隔夜美股三大指数收跌，纳指跌1.20%，大型科技股普遍走弱，中概股表现分化。')
test('a digest\'s picture says what the digest says, with its edition, its time and the code to scan',()=>{
  const layout=shareLayout(briefContent(noon)!,measure), all=words(layout).replaceAll('\n','')
  tidy(layout)
  for(const text of ['午间快报','11:40','2026.12.30 / 周三','要闻 2 条','公司与行业 1 条','宏观与市场 1 条','机构预计月末仍有投放','沪指收涨0.52%','订单增加和原材料价格回落','中概股表现分化',
    'TradingAgents-AShare',website,scanHint,pitch,madeWith,disclaimer])assert.ok(all.includes(text),text)
  assert.equal(layout.truncated,false)
  assert.ok(layout.marks.some(mark=>mark.kind==='code'&&mark.rows===siteCode))
  assert.equal(briefFile(noon),'午间快报-2026-12-30-1140.png')
})
test('each of the day\'s digests has a sky of its own, and text of another shape lays out too',()=>{
  const washes=['08:30','11:40','15:30','21:30'].map(time=>{
    const layout=shareLayout(briefContent(digest(noon.content,'2026-12-30 '+time,'一份名字特别特别长的资讯'))!,measure), cover=layout.marks[0]
    tidy(layout)
    assert.ok(cover.kind==='cover'&&cover.sky&&words(layout).includes(time))
    return cover.sky!.wash.join()
  })
  assert.equal(new Set(washes).size,4)
  const plain=shareLayout(briefContent(digest('今天没有分节的一段话。'))!,measure)
  tidy(plain)
  assert.match(words(plain),/今天没有分节的一段话/)
  assert.equal(briefContent(digest('一、要闻')),null)
})
test('a digest too tall for a canvas ends at a whole item and says where the rest is',()=>{
  const item='主力净流出18.93亿元，'+'各概念成员中位数同步走弱，'.repeat(12)+'尾', layout=shareLayout(briefContent(digest(['一、要闻','二、公司与行业'].map(title=>title+('\n· '+item).repeat(12)).join('\n')))!,measure)
  tidy(layout)
  const all=words(layout).replaceAll('\n','')
  assert.ok(layout.truncated&&layout.height<=maxHeight&&all.includes(briefContinued)&&all.includes(website))
  const shown=all.split('主力净流出').length-1
  assert.ok(shown>1&&shown<24&&all.split('同步走弱，尾').length-1===shown)
})

const study=run(proposal(viewsOf('short')))
const drawn=async()=>new Blob(['png'],{type:'image/png'})
test('sharing copies the picture and saves nothing until it is asked to',async t=>{
  page(t,{document:{createElement(){throw new Error('no file yet')}},window:{}})
  const copied:Blob[]=[], picture=sharePicture('甲.png',drawn(),{copy:async image=>{copied.push(await image)}})
  assert.equal(await picture.copied,true)
  assert.equal(copied[0],await picture.image)
  assert.equal(await sharePicture('甲.png',drawn(),{copy:async()=>{throw new Error('denied')}}).copied,false)
  const broken=sharePicture('甲.png',Promise.reject(new Error('NO_PICTURE')),{copy:async image=>{await image}})
  assert.equal(await broken.copied,false)
  await assert.rejects(broken.image,/NO_PICTURE/)
  assert.equal(await savePicture(broken),'没有保存')
})
test('saving claims no more than it knows',async()=>{
  const picture=sharePicture('甲.png',drawn(),{copy:async()=>{}}), names:string[]=[]
  const save=(outcome:Saved)=>async(_:Blob,name:string)=>{names.push(name);return outcome}
  assert.equal(await savePicture(picture,save('saved')),'已保存到“下载”')
  assert.equal(await savePicture(picture,save('unsaved')),'没有保存')
  assert.equal(await savePicture(picture,save('handed')),'正在保存')
  assert.equal(await savePicture(picture,async()=>{throw new Error('disk')}),'没有保存')
  assert.deepEqual(names,Array(3).fill('甲.png'))
})
test('a clipboard that never answers is given up on',{timeout:2000},async()=>{
  assert.equal(await sharePicture('甲.png',drawn(),{copyWithin:20,copy:()=>new Promise<void>(()=>{})}).copied,false)
})

/** Stands in for the parts of a page the picture touches, for the length of one test. */
function page(t:{after(done:()=>void):void},parts:Record<string,unknown>){
  for(const [name,value] of Object.entries(parts)){
    const before=Object.getOwnPropertyDescriptor(globalThis,name)
    Object.defineProperty(globalThis,name,{configurable:true,writable:true,value})
    t.after(()=>{if(before)Object.defineProperty(globalThis,name,before);else delete (globalThis as Record<string,unknown>)[name]})
  }
}
test('the desktop app saves the file itself, and only its own word counts as saved',async t=>{
  const live=new Set<string>(), asked:Record<string,unknown>[]=[], during:boolean[]=[]
  t.mock.method(URL,'createObjectURL',()=>{live.add('blob:x');return 'blob:x'})
  t.mock.method(URL,'revokeObjectURL',(url:string)=>{live.delete(url)})
  let answer:()=>Promise<unknown>=async()=>({status:'saved',path:'/x.png'})
  page(t,{document:{createElement(){throw new Error('no anchor in the app')}},
    window:{dshDesktop:{protocolVersion:1,fileActions:{save(request:{url:string}){asked.push(request);during.push(live.has(request.url));return answer()}}}}})
  const picture=sharePicture('宁德时代-2026-12-28.png',drawn(),{copy:async()=>{}})
  assert.equal(await savePicture(picture),'已保存到“下载”')
  assert.deepEqual(asked,[{url:'blob:x',name:'宁德时代-2026-12-28.png',mediaType:'image/png',mode:'download'}])
  answer=async()=>({status:'cancelled'})
  assert.equal(await savePicture(picture),'没有保存')
  answer=async()=>{throw new Error('File download interrupted')}
  assert.equal(await savePicture(picture),'没有保存')
  assert.deepEqual([during,live.size],[[true,true,true],0])
})
test('a browser is handed the file and nothing is said of how that ended',async t=>{
  t.mock.timers.enable({apis:['setTimeout']})
  const clicked:string[]=[]
  // The app's shell pages and older apps carry the object without file actions.
  page(t,{window:{dshDesktop:{protocolVersion:1}},document:{body:{append(){}},createElement:()=>({href:'',download:'',click(){clicked.push(this.download)},remove(){}})}})
  assert.equal(await savePicture(sharePicture('宁德时代-2026-12-28.png',drawn(),{copy:async()=>{}})),'正在保存')
  assert.deepEqual(clicked,['宁德时代-2026-12-28.png'])
})

/** A canvas that writes down what is drawn on it. */
function canvasPage(){
  const drawn={words:[] as string[],modules:0,size:[0,0]}
  const target={font:'10px x',fillStyle:'',measureText:(text:string)=>({width:measure(text,target.font)}),
    fillText:(text:string)=>{drawn.words.push(text)},fillRect:(_x:number,_y:number,w:number,h:number)=>{if(w===8&&h===8)drawn.modules++},createLinearGradient:()=>({addColorStop(){}}),createRadialGradient:()=>({addColorStop(){}})}
  const ctx=new Proxy(target as Record<string,unknown>,{get:(on,name)=>name in on?on[name as string]:()=>{}})
  const canvas={width:0,height:0,getContext:()=>ctx,toBlob(done:(blob:Blob)=>void){drawn.size=[canvas.width,canvas.height];done(new Blob(['png'],{type:'image/png'}))}}
  return {drawn,parts:{document:{createElement:()=>canvas},Path2D:class{addPath(){}},DOMMatrix:class{}}}
}
test('a short report and one past the cap are drawn to the footer',async t=>{
  for(const report of [study,tall(6,6,['intraday','short','long']).run]){
    const {drawn,parts}=canvasPage()
    page(t,parts)
    assert.equal((await drawReport(report)).type,'image/png')
    for(const text of ['宁德时代',website,pitch,madeWith,disclaimer])assert.ok(drawn.words.includes(text),text)
    assert.equal(drawn.modules,siteCode.join('').split('#').length-1)
    assert.ok(drawn.size[0]===shareWidth*2&&drawn.size[1]>2000&&drawn.size[1]<=16384,drawn.size.join())
  }
  await assert.rejects(drawReport({...study,report:null}),/NO_PICTURE/)
  const {drawn,parts}=canvasPage()
  page(t,parts)
  assert.equal((await drawBrief(noon)).type,'image/png')
  for(const text of ['午间快报',website,scanHint])assert.ok(drawn.words.includes(text),text)
  await assert.rejects(drawBrief(digest('一、要闻')),/NO_PICTURE/)
})
