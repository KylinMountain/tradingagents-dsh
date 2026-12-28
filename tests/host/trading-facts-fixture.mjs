// What the service answers on who traded one stock (protocol 6.19): two days on the list of unusual trading, one of them for
// two reasons, block trades of two days, and 60 sessions of margin balances. The figures and the branches' names are made up.
export const tradingFields=['ts_code','kind','trade_date','of','start_date','sessions','is_margin','reason','close','pct_change','buy','sell','net','net_rate','inst_buy','inst_sell',
  'side','rank','seat','price','premium_pct','vol','amount','buyer','seller','fin_balance','fin_buy','fin_repay','sec_balance','total_balance','fin_change_5d','fin_change_pct_5d','fin_change_20d','fin_change_pct_20d']
const symbol='600519.SH'
const row=(kind,day,cells)=>tradingFields.map(name=>({ts_code:symbol,kind,trade_date:day,...cells})[name]??null)
export const window=(of,start,end,sessions,margin)=>row('window',end,{of,start_date:start,sessions,is_margin:margin})
/** A kind of which the service holds none of the sessions. */
export const unread=of=>window(of,null,null,0)
const rise='日涨幅偏离值达到7%的前5只证券', three='连续三个交易日内，涨幅偏离值累计达到20%的证券'
export const listed=(day,reason,by=1)=>row('list',day,{reason,close:1452.3,pct_change:8.12,buy:584900000*by,sell:319100000*by,net:265800000*by,net_rate:6.65,inst_buy:2,inst_sell:1})
const seat=(day,reason,by)=>([side,rank,name,buy,sell])=>row('seat',day,{reason,side,rank,seat:name,buy:buy*by,sell:sell*by,net:(buy-sell)*by})
const seats=[['buy',1,'机构专用',186000000,12000000],['buy',2,'中信证券上海分公司',124000000,3100000],['buy',3,'机构专用',98000000,0],['buy',4,'国信证券深圳甲营业部',61000000,57000000],['buy',5,'沪股通专用',52000000,40000000],
  ['sell',1,'华泰证券深圳乙营业部',2000000,91000000],['sell',2,'机构专用',0,83000000],['sell',3,'国信证券深圳甲营业部',61000000,57000000],['sell',4,'沪股通专用',52000000,40000000],['sell',5,'招商证券杭州丙营业部',900000,36000000]]
const appearance=(day,reason,by=1)=>[listed(day,reason,by),...seats.map(seat(day,reason,by))]
export const appearances=[...appearance('20261216',rise),...appearance('20261216',three,3),...appearance('20261208',rise)]
export const block=(day,price,close,premium,vol,buyer='机构专用',seller='中信证券上海分公司')=>row('block',day,{price,close,premium_pct:premium,vol,amount:Math.round(price*vol),buyer,seller})
export const blocks=[block('20261210',1361.05,1432.68,-5,20000),block('20261210',1361.05,1432.68,-5,20000),block('20261210',1432.68,1432.68,0,3500,'华泰证券深圳乙营业部','招商证券杭州丙营业部'),
  block('20261110',1401.2,1380.1,1.53,12000),block('20261110',1380,1380.1,-.01,8000)]
/** The weekdays back from a day, the newest first. */
const weekdays=(from,count)=>{
  const days=[]
  for(let at=Date.parse(from);days.length<count;at-=86_400_000)if(![0,6].includes(new Date(at).getUTCDay()))days.push(new Date(at).toISOString().slice(0,10).replaceAll('-',''))
  return days
}
const balance=i=>Math.round((160.2-i*.11+Math.sin(i/6)*2.4)*1e8)
export const balances=weekdays('2026-12-17',59).map((day,i)=>row('margin',day,{fin_balance:balance(i),fin_buy:612000000,fin_repay:587000000,sec_balance:54300000,total_balance:balance(i)+54300000,
  ...(i?{}:{fin_change_5d:balance(0)-balance(5),fin_change_pct_5d:Math.round((balance(0)/balance(5)-1)*1e4)/100,fin_change_20d:balance(0)-balance(20),fin_change_pct_20d:Math.round((balance(0)/balance(20)-1)*1e4)/100})}))
export const windows=[window('list','20261123','20261218',20),window('block','20260928','20261218',60),window('margin','20260928','20261217',59,1)]
export const tradingTable=[...windows,...appearances,...blocks,...balances]
/** A stock on the list alone: no block trades, and none that can be bought on margin. */
export const listOnly=[windows[0],windows[1],window('margin','20260928','20261217',59,0),...appearances.slice(-11)]
