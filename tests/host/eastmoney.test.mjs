import assert from 'node:assert/strict'
import test from 'node:test'
import { eastMoneyProvider, parseKline, parseQuote } from '../../src/host/eastmoney.mjs'

const reply=value=>({ok:true,status:200,json:async()=>value})

test('daily history: unadjusted request, lots become shares, odd rows are refused',async()=>{
  const seen=[]
  const provider=eastMoneyProvider({minGapMs:0,fetch:async url=>{
    seen.push(new URL(url))
    return reply({data:{code:'600519',market:1,klines:[
      '2026-01-05,1500.00,1510.50,1520.00,1490.00,23456,3.5e9',
      '2026-01-06,1510.50,1505.00,1515.00,1500.00,20000,3.0e9',
    ]}})
  }})
  assert.equal(provider.source,'Eastmoney')
  assert.equal(provider.sameDay,true)
  assert.equal(provider.supports('600519.SH'),true)
  assert.equal(provider.supports('830799.BJ'),false)
  const bars=await provider.fetch({symbol:'600519.SH',start:'2026-01-01',end:'2026-01-06'})
  assert.deepEqual(bars[0],{date:'2026-01-05',open:1500,high:1520,low:1490,close:1510.5,volume:2_345_600})
  const params=seen[0].searchParams
  assert.equal(params.get('secid'),'1.600519')
  assert.equal(params.get('fqt'),'0')
  assert.equal(params.get('klt'),'101')
  assert.equal(params.get('beg'),'20260101')
  assert.equal(params.get('end'),'20260106')

  const empty=eastMoneyProvider({minGapMs:0,fetch:async()=>reply({data:null})})
  assert.equal(await empty.fetch({symbol:'000001.SZ',start:'2026-01-01',end:'2026-01-06'}),null)
  const wrong=eastMoneyProvider({minGapMs:0,fetch:async()=>reply({data:{code:'000002',klines:['2026-01-05,1,1,1,1,1']}})})
  await assert.rejects(wrong.fetch({symbol:'000001.SZ',start:'2026-01-01',end:'2026-01-06'}))
  const broken=eastMoneyProvider({minGapMs:0,fetch:async()=>reply({data:{code:'000001',klines:['2026-01-05,-,1,1,1,1']}})})
  await assert.rejects(broken.fetch({symbol:'000001.SZ',start:'2026-01-01',end:'2026-01-06'}))
  const down=eastMoneyProvider({minGapMs:0,fetch:async()=>({ok:false,status:429})})
  await assert.rejects(down.fetch({symbol:'000001.SZ',start:'2026-01-01',end:'2026-01-06'}))
  assert.equal(parseKline('2026-01-05,1,2,3'),null)
})

test('market snapshot: pages through the list once and keeps traded SH/SZ stocks only',async()=>{
  // 2026-03-09 15:00 Shanghai
  const stamp=Date.parse('2026-03-09T07:00:00Z')/1000
  const rows=[
    {f12:'600000',f13:1,f17:10,f15:11,f16:9.5,f2:10.5,f5:1234,f124:stamp},
    {f12:'000001',f13:0,f17:8,f15:8.2,f16:7.9,f2:8.1,f5:500,f124:stamp},
    {f12:'000002',f13:0,f17:'-',f15:'-',f16:'-',f2:'-',f5:'-',f124:stamp-86400},
    {f12:'900901',f13:1,f17:1,f15:1,f16:1,f2:1,f5:1,f124:stamp},
  ]
  const pages=[]
  const provider=eastMoneyProvider({minGapMs:0,fetch:async url=>{
    const pn=Number(new URL(url).searchParams.get('pn'))
    pages.push(pn)
    return reply({data:{total:rows.length,diff:rows.slice((pn-1)*2,pn*2)}})
  }})
  const snap=await provider.snapshot()
  assert.equal(snap.date,'2026-03-09')
  assert.equal(snap.listed,4)
  assert.deepEqual(snap.items.map(i=>i.symbol),['600000.SH','000001.SZ'])
  assert.deepEqual(snap.items[0].bar,{date:'2026-03-09',open:10,high:11,low:9.5,close:10.5,volume:123_400})
  assert.deepEqual(pages,[1,2])
  assert.equal(parseQuote({f12:'600000',f13:1,f17:1,f15:1,f16:1,f2:1,f5:0},'2026-03-09'),null)
  const bad=eastMoneyProvider({minGapMs:0,fetch:async()=>reply({data:{diff:[]}})})
  await assert.rejects(bad.snapshot())
})

test('results, announcements and news are parsed defensively and cut at the research date',async()=>{
  const {eastMoneyEvidence,parseResults,parseNotices,parseNews}=await import('../../src/host/eastmoney.mjs')
  const results=parseResults({result:{data:[
    {REPORTDATE:'2025-09-30 00:00:00',NOTICE_DATE:'2025-10-30 00:00:00',SECURITY_NAME_ABBR:'浦发银行',PUBLISHNAME:'银行',
      TOTAL_OPERATE_INCOME:5e9,YSTZ:12.5,PARENT_NETPROFIT:8e8,SJLTZ:-3.2,BASIC_EPS:0.42,WEIGHTAVG_ROE:6.1,XSMLL:null},
    {REPORTDATE:'2025-12-31 00:00:00',NOTICE_DATE:'2026-04-20 00:00:00',TOTAL_OPERATE_INCOME:1},
    {REPORTDATE:'bad'},
  ]}},'2026-03-09')
  assert.equal(results.length,1)
  assert.deepEqual({...results[0]},{period:'2025-09-30',published:'2025-10-30',name:'浦发银行',industry:'银行',revenue:5e9,revenueYoY:12.5,
    profit:8e8,profitYoY:-3.2,eps:0.42,roe:6.1,grossMargin:undefined,bps:undefined,cashPerShare:undefined})
  assert.deepEqual(parseResults({result:null},'2026-03-09'),[])
  assert.throws(()=>parseResults({},'2026-03-09'))

  const notices=parseNotices({data:{list:[
    {art_code:'AN2',notice_date:'2026-03-02 00:00:00',title:'关于<em>回购</em>的公告',columns:[{column_name:'重大事项'}]},
    {art_code:'AN3',notice_date:'2026-03-12 00:00:00',title:'晚于研究日期'},
  ]}},'2026-03-09')
  assert.deepEqual(notices,[{id:'AN2',date:'2026-03-02',title:'关于回购的公告',kind:'重大事项'}])

  const news=parseNews('jQuery_ta({"result":{"cmsArticleWebOld":[{"code":"202603081","date":"2026-03-08 10:00:00","title":"<em>600000</em>获大单","mediaName":"某报","content":"正文"},{"code":"x","date":"2026-03-11 10:00:00","title":"未来"}]}})','2026-03-09')
  assert.deepEqual(news,[{id:'202603081',date:'2026-03-08',title:'600000获大单',source:'某报',text:'正文'}])
  assert.throws(()=>parseNews('not jsonp','2026-03-09'))

  const urls=[]
  const source=eastMoneyEvidence({minGapMs:0,fetch:async url=>{
    urls.push(new URL(url))
    const host=urls.at(-1).hostname
    if(host.startsWith('search-api'))return {ok:true,text:async()=>'cb({"result":{"cmsArticleWebOld":[]}})'}
    if(host.startsWith('np-anotice'))return reply({data:{list:[]}})
    if(host.startsWith('push2'))return reply({data:{total:2,diff:[{f12:'600519',f13:1,f14:'贵州茅台'},{f12:'000001',f13:0,f14:'平安银行'}]}})
    return reply({result:{data:[]}})
  }})
  assert.deepEqual(await source.results({symbol:'600519.SH',asOf:'2026-03-09'}),[])
  assert.equal(urls[0].searchParams.get('filter'),'(SECURITY_CODE="600519")')
  assert.deepEqual(await source.notices({symbol:'600519.SH',asOf:'2026-03-09'}),[])
  assert.equal(urls[1].searchParams.get('stock_list'),'600519')
  assert.equal(urls[1].searchParams.get('end_time'),'2026-03-09')
  assert.deepEqual(await source.news({symbol:'600519.SH',asOf:'2026-03-09'}),[])
  assert.equal(JSON.parse(urls[2].searchParams.get('param')).keyword,'600519')
  assert.deepEqual(await source.stocks(),[{symbol:'600519.SH',name:'贵州茅台'},{symbol:'000001.SZ',name:'平安银行'}])
})
