import test from 'node:test'
import assert from 'node:assert/strict'
import {createMarketClient,marketLine,parseMarket,quoteChange,quoteTone,shortIndexName} from '../../src/ui/market-api.ts'
import {DataRefusal} from '../../src/ui/data-api.ts'

const market={date:'2026-12-18',indices:[{name:'上证指数',date:'2026-12-18',close:3533.79,pct:-1.23},{name:'创业板指',date:'2026-12-17',close:2212.13}],
  figures:{upPct:5.69,medianPct:-5.11,amount:14220.4,limitUp:30,limitDown:68},facts:['上涨 5.69%，涨跌中位数 -5.11%','两市成交额 14220 亿元']}

test('the market is read as the Host sends it, and what says nothing is no market',()=>{
  assert.deepEqual(parseMarket({ok:true,market}),market)
  // A service from before the market's own row: the indices alone, with no figures and no facts.
  assert.deepEqual(parseMarket({market:{date:'2026-12-18',indices:market.indices}}),{date:'2026-12-18',indices:market.indices,facts:[]})
  // Rows that are not an index at a session with a close are left out; unknown figures and empty facts too.
  assert.deepEqual(parseMarket({market:{date:'2026-12-18',indices:[{name:'',date:'2026-12-18',close:1},{name:'甲',date:'12-18',close:1},{name:'乙',date:'2026-12-18'},
    market.indices[1]],figures:{upPct:'5',other:1},facts:['',7,'成交']}}),{date:'2026-12-18',indices:[market.indices[1]],facts:['成交']})
  for(const raw of [null,{},{market:null},{market:{date:'20261218',indices:market.indices}},{market:{date:'2026-12-18',indices:[],facts:[]}}])
    assert.equal(parseMarket(raw),null)
})

test('an index and the day are worded as figures with their sign',()=>{
  assert.deepEqual(market.indices.map(q=>[shortIndexName(q.name),quoteChange(q),quoteTone(q)]),[['上证','-1.23%','down'],['创业板指',undefined,undefined]])
  assert.deepEqual([shortIndexName('深证成指'),shortIndexName('沪深300'),quoteChange({name:'x',date:'2026-12-18',close:1,pct:0.5}),
    quoteTone({name:'x',date:'2026-12-18',close:1,pct:0})],['深证','沪深300','+0.50%',undefined])
  assert.deepEqual(marketLine(market.figures),[{label:'上涨家数占比',value:'5.7%'},{label:'涨跌中位数',value:'-5.11%',tone:'down'},
    {label:'成交额',value:'14,220 亿'},{label:'涨停',value:'30',tone:'up'},{label:'跌停',value:'68',tone:'down'}])
  // Only what the service sent is stated.
  assert.deepEqual(marketLine({amount:9800}),[{label:'成交额',value:'9,800 亿'}])
  assert.deepEqual(marketLine(undefined),[])
})

test('the market client asks the data route once and tells a refusal from a failure',async()=>{
  const asked:string[]=[]
  const reply=(status:number,body:unknown)=>async(url:RequestInfo|URL)=>{asked.push(String(url));return new Response(JSON.stringify(body),{status})}
  assert.deepEqual(await createMarketClient(reply(200,{ok:true,market}) as typeof fetch).market(),market)
  assert.deepEqual(asked,['/api/tradingagents/data?market=1'])
  assert.equal(await createMarketClient(reply(200,{ok:true,market:null}) as typeof fetch).market(),null)
  await assert.rejects(createMarketClient(reply(403,{ok:false}) as typeof fetch).market(),DataRefusal)
  await assert.rejects(createMarketClient(reply(503,{ok:false,code:'CLOUD_UNAVAILABLE'}) as typeof fetch).market(),/暂时读不到市场数据/)
})
