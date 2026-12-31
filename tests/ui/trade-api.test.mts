import assert from 'node:assert/strict'
import {mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import test,{type TestContext} from 'node:test'
import {createTrades} from '../../src/host/trades.mjs'
import {createTradeClient,dayText,draftOf,emptyDraft,gainText,parseTrades,price,problemText,todayField,tradeStats,typedTrade,TradeRefusal,type TradeDraft} from '../../src/ui/trade-api.ts'

/** A record as the Host itself keeps and answers it. */
async function kept(t:TestContext){
  const dir=await mkdtemp(join(tmpdir(),'trade-ui-'))
  const trades=createTrades({directory:dir,resolve:async(query:string)=>query.includes('300750')?[{symbol:'300750.SZ',name:'宁德时代'}]:query.includes('601318')?[{symbol:'601318.SH',name:'中国平安'}]:[],
    review:async()=>({ok:true,open:false}),clock:()=>Date.parse('2026-12-31T04:00:00Z')})
  t.after(async()=>{trades.close();await rm(dir,{recursive:true,force:true})})
  const T=(date:string,stock:string,side:string,price:number,shares:number,rest={})=>({date,stock,side,price,shares,...rest})
  for(const trade of [T('20261009','300750','buy',352.4,300,{fees:26.4,note:'三季报预增'}),T('20261118','300750','sell',341.2,200,{fees:60}),T('20261216','300750','sell',355,300),
    T('20261110','601318','buy',58.32,1000),T('20261110','601318','buy',58.32,1000)])await trades.change({action:'trade_add',trade,again:true})
  // Through JSON, as the route sends it.
  return {trades,view:JSON.parse(JSON.stringify(await trades.view()))}
}

test('what the Host answers for the trades is read whole, and what is no record is none',async t=>{
  const {view}=await kept(t)
  const record=parseTrades(view)!
  assert.deepEqual(record.rows,view.trades.rows)
  assert.deepEqual(record.held,view.trades.held)
  assert.deepEqual(record.closed,view.trades.closed)
  assert.deepEqual(record.figures,view.trades.figures)
  for(const not of [null,{},{ok:true},{trades:{rows:[]}},{trades:{rows:{},figures:view.trades.figures}},{trades:{...view.trades,figures:{...view.trades.figures,gain:'0'}}}])assert.equal(parseTrades(not),undefined)
  // A row that is not one is left out; the rest stands.
  assert.deepEqual(parseTrades({trades:{...view.trades,rows:[{id:'1'},view.trades.rows[0],{...view.trades.rows[1],date:'2026-11-18'}]}})!.rows,[view.trades.rows[0]])
})

test('what is wrong is worded beside its row: entered twice, or a purchase missing for a stock between two days',async t=>{
  const {view}=await kept(t)
  const {rows}=parseTrades(view)!
  const said=rows.map(row=>[row.date,...(row.problems??[]).map(problem=>problemText(problem,row))])
  assert.deepEqual(said,[['20261009'],['20261110','同一笔记了 2 次'],['20261110','同一笔记了 2 次'],['20261118'],['20261216','宁德时代 多卖 200 股，11-18 到 12-16 之间少一笔买入']])
  assert.equal(problemText({kind:'SHORT',shares:300,before:'20261202'},{name:'五粮液'}),'五粮液 多卖 300 股，12-02 之前少一笔买入')
  assert.equal(problemText({kind:'DUPLICATE',same:[2,3]},{name:'甲'}),'同一笔记了 3 次')
  assert.deepEqual(['FUTURE','WEEKEND','LOT','PRICE','SHARES','SOMETHING_NEW'].map(kind=>problemText({kind},{name:'甲'})),['日期在今天之后','日期是周末','买入股数不是整手','价格要大于 0','股数是大于 0 的整数','SOMETHING_NEW'])
})

test('the figures say what they are of, and a gain is one in money and in percent of the entered prices',async t=>{
  const {view}=await kept(t)
  const record=parseTrades(view)!
  assert.deepEqual(tradeStats(record.figures),[{label:'持仓',value:'1 只',note:'成本 116,640.00'},{label:'已平仓',value:'2 笔'},
    {label:'已平仓盈亏',value:'-2,066.40',tone:'down',note:'按录入的价格和费用'},{label:'盈利笔数',value:'1 / 2'}])
  assert.deepEqual(record.closed.map(gainText),[{money:'-2,317.60',pct:'-3.29%',tone:'down'},{money:'+251.20',pct:'+0.71%',tone:'up'}])
  const none=tradeStats({rows:1,held:1,cost:76000,closed:0,gained:0,gain:0})
  assert.deepEqual([none[2].value,none[2].tone,none[3].value],['—',undefined,'—'])
  // Nothing in a figure's words advises or forecasts.
  assert.doesNotMatch(JSON.stringify([tradeStats(record.figures),none]),/胜率|建议|预测|仅供参考|跑赢/)
  assert.deepEqual([price(380),price(58.32),price(1.234),price(380.07)],['380.00','58.32','1.234','380.07'])
  assert.deepEqual([dayText('20261203',false),dayText('20261203',true)],['12-03','2026-12-03'])
})

test('what is typed is a trade, or what is wrong with it',()=>{
  const draft:TradeDraft={date:'2026-12-03',stock:' 宁德时代 ',side:'buy',price:'380',shares:'200',fees:'',note:''}
  assert.deepEqual(typedTrade(draft),{date:'20261203',stock:'宁德时代',side:'buy',price:380,shares:200})
  assert.deepEqual(typedTrade({...draft,side:'sell',price:'1,505.50',shares:'1 000',fees:'112.9',note:' 到了目标 '}),{date:'20261203',stock:'宁德时代',side:'sell',price:1505.5,shares:1000,fees:112.9,note:'到了目标'})
  assert.deepEqual(typedTrade({...draft,fees:'0'}),typedTrade(draft))
  for(const [change,said] of [[{date:''},/日期/],[{stock:'  '},/股票/],[{price:''},/价格/],[{price:'0'},/价格/],[{price:'三百'},/价格/],[{shares:''},/股数/],[{shares:'100.5'},/股数/],[{shares:'-100'},/股数/],
    [{fees:'免五'},/费用/],[{note:'x'.repeat(301)},/备注/]] as const)assert.match(typedTrade({...draft,...change}) as string,said)
  // The form opens on today in Beijing, and a row is changed with its stock meant by its code.
  assert.equal(todayField(Date.parse('2026-12-30T17:00:00Z')),'2026-12-31')
  assert.deepEqual(emptyDraft(Date.parse('2026-12-31T04:00:00Z')),{date:'2026-12-31',stock:'',side:'buy',price:'',shares:'',fees:'',note:''})
  assert.deepEqual(draftOf({id:1,date:'20261203',code:'300750.SZ',name:'宁德时代',side:'sell',price:380.5,shares:200,fees:5,note:'减仓',source:'said'}),
    {date:'2026-12-03',stock:'300750.SZ',side:'sell',price:'380.5',shares:'200',fees:'5',note:'减仓'})
})

test('the client reads and changes the record through the Host, and sends the trades for the review only when asked',async t=>{
  const {trades}=await kept(t)
  const calls:{url:string;body?:unknown}[]=[]
  const client=createTradeClient(async(url,options)=>{
    const body=options?.body?JSON.parse(String(options.body)):undefined
    calls.push({url:String(url),...(body?{body}:{})})
    const result=body?await trades.change(body):await trades.view()
    return new Response(JSON.stringify(result),{status:result.ok?200:422})
  })
  assert.equal((await client.read()).rows.length,5)
  const bought={date:'20261201',stock:'300750',side:'buy' as const,price:300,shares:100}
  assert.equal((await client.add(bought,false)).rows.length,6)
  await assert.rejects(client.add(bought,false),(error:TradeRefusal)=>error.code==='TRADE_DUPLICATE'&&error.same.length===1&&error.message==='记录里已有相同的一笔。')
  assert.equal((await client.add(bought,true)).rows.length,7)
  const last=(await client.read()).rows.find(row=>row.date==='20261201')!
  assert.equal((await client.edit(last.id,{...bought,shares:200})).rows.find(row=>row.id===last.id)!.shares,200)
  assert.equal((await client.remove(last.id)).rows.length,6)
  await assert.rejects(client.remove(last.id),{message:'这一笔已经不在了。'})
  await assert.rejects(client.add({...bought,shares:150,date:'20261205'},false),{message:'日期是周末；买入股数不是整手。'})
  await assert.rejects(client.add({...bought,stock:'没有这家'},false),{message:'没找到这只股票，请填 6 位代码。'})
  assert.deepEqual(calls.map(call=>[call.url,(call.body as {action?:string})?.action]).slice(0,4),[['/api/tradingagents/data?trades=1',undefined],['/api/tradingagents/data','trade_add'],['/api/tradingagents/data','trade_add'],['/api/tradingagents/data','trade_add']])
  assert.deepEqual(calls[3].body,{action:'trade_add',trade:bought,again:true})
  // Nothing so far asked for a review; asking sends the action and no trade from the page itself.
  assert.ok(calls.every(call=>(call.body as {action?:string})?.action!=='trade_review'))
  assert.deepEqual(await client.review(),{open:false})
  assert.deepEqual(calls.at(-1),{url:'/api/tradingagents/data',body:{action:'trade_review'}})
  const open=createTradeClient(async()=>new Response(JSON.stringify({ok:true,open:true,review:{closed:[]}})))
  assert.deepEqual(await open.review(),{open:true,review:{closed:[]}})
  // Several stocks fit: they come with the refusal. A Host that does not answer, or refuses the session, is said.
  const many=createTradeClient(async()=>new Response(JSON.stringify({ok:false,code:'TRADE_AMBIGUOUS',matches:[{symbol:'601318.SH',name:'中国平安'},{symbol:'000001.SZ',name:'平安银行'},{symbol:7}]}),{status:422}))
  await assert.rejects(many.add(bought,false),(error:TradeRefusal)=>error.matches.length===2&&error.message==='不止一只股票符合，请选一只。')
  await assert.rejects(createTradeClient(async()=>{throw Error('x')}).read(),{message:'DSH 没有响应，请稍后再试。'})
  await assert.rejects(createTradeClient(async()=>new Response('{}',{status:403})).read(),(error:TradeRefusal)=>error.code==='FORBIDDEN')
  await assert.rejects(createTradeClient(async()=>new Response(JSON.stringify({ok:true}))).read(),{message:'DSH 未确认这次操作。'})
  await assert.rejects(createTradeClient(async()=>new Response(JSON.stringify({ok:false,code:'REVIEW_UNAVAILABLE'}),{status:422})).review(),{message:'云端数据服务暂时连不上，请稍后再试。'})
})
