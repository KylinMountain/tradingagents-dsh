// What the service answers for one stock's holders (protocol 6.18): two periods of the float's ten largest, the largest
// of all shares, and the holder counts. The names are made up.
export const holderFields=['ts_code','list','end_date','ann_date','rank','holder_name','holder_type','hold_amount','hold_ratio','hold_float_ratio','hold_change','status',
  'top_ratio','top_ratio_change','share_factor','holder_num','holder_num_change','holder_num_change_pct']
const symbol='600519.SH'
const now=[['甲子控股集团有限公司',412000000,45.7778,0,'unchanged'],['香港中央结算有限公司',105600000,11.7333,3200000,'raised'],
  ['乙丑产业投资基金合伙企业（有限合伙）',46500000,5.1667,-2500000,'cut'],['中国证券金融股份有限公司',31000000,3.4444,0,'unchanged'],
  ['某银行股份有限公司－沪深300交易型开放式指数证券投资基金',26200000,2.9111,1400000,'raised'],['张三',15000000,1.6667,0,'unchanged'],
  ['全国社保基金一零三组合',11600000,1.2889,-300000,'cut'],['某银行股份有限公司－新能源混合型证券投资基金',10800000,1.2,null,'new'],['李四',9000000,1,0,'unchanged'],['王五',8600000,.9556,0,'unchanged']]
const before=[['甲子控股集团有限公司',412000000,45.7778],['香港中央结算有限公司',102400000,11.3778],['某保险股份有限公司－传统－普通保险产品',11000000,1.2222,null,'gone']]
const list=(name,end,ann,holders,top,change=null,factor=null)=>holders.map(([who,amount,ratio,moved=null,status=null],i)=>
  [symbol,name,end,ann,i+1,who,null,amount,Math.round(ratio*9000)/1e4,name==='float'?ratio:null,moved,status,top,change,factor,null,null,null])
const count=(end,ann,num,change,changePct)=>[symbol,'count',end,ann,...Array(11).fill(null),num,change,changePct]
export const counts=[count('20260930','20261028',166100,-6300,-3.65),count('20260630','20260828',172400,-6300,-3.53),count('20260331','20260425',178700,-6300,-3.41),count('20251231','20260424',185000,null,null)]
export const holderTable=[...list('float','20260930','20261028',now,75.14,.17),...list('float','20260630','20260828',before,74.97),
  ...list('all','20260930','20261028',now,67.63,.15),...counts]
/** The answer as of a day before the third quarter was announced. */
export const halfYearTable=[...list('float','20260630','20260828',before.map(row=>row.slice(0,3)),74.97),...counts.slice(1)]
export {list as holderList}
