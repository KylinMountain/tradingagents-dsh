// What the assistant did about a message, one line for each tool it called: what it read or ran, and what came of it.
// For the owner to follow while they wait. Kept in memory only: the answer and its cards say it afterwards.
const most=40, messages=50
const short=value=>typeof value==='string'?value.replace(/\s+/g,' ').trim().slice(0,30):''
const of=value=>value?'：'+value:''
const doing={
  ta_read_research:()=>'读研究报告',
  ta_read_market:()=>'读大盘数据',
  ta_read_boards:({board})=>short(board)?'读板块'+of(short(board)):'读板块排名',
  ta_read_news:()=>'读今日资讯',
  ta_read_intraday:()=>'读盘中行情',
  ta_read_stock:({symbol})=>'读个股数据'+of(short(symbol).slice(0,6)),
  ta_read_watchlist:()=>'读自选股',
  ta_screen_fields:()=>'查看可用的条件',
  ta_screen_stocks:({name,where})=>(Array.isArray(where)&&where.length?'按 '+where.length+' 个条件筛选':'按范围筛选')+of(short(name)),
  ta_enqueue_research:()=>'发起研究',
  ta_read_book:()=>'读模拟持仓',
  ta_read_trades:()=>'读交易记录',
  ta_add_trade:()=>'记一笔交易',
}
const found={
  ta_read_trades:({count})=>count+' 笔',
  ta_add_trade:({state})=>state==='saved'?'已保存':state==='asked'?'等你确认':undefined,
  ta_read_book:({count})=>count===undefined?undefined:count+' 个',
  ta_read_watchlist:({count})=>count+' 只',
  ta_screen_fields:({fields})=>fields.length+' 项',
  ta_screen_stocks:({total,saved,runsDaily})=>'选出 '+total+' 只'+(saved?'，已保存':'')+(runsDaily?.startsWith('On:')?'，每天自动筛选':''),
}
/** What came of a call: `undefined` where there is nothing to add. */
function outcome(name,value){
  if(value?.problems)return {state:'failed',found:'条件没写对，重新整理'}
  if(value?.state==='refused')return {state:'failed',found:'没有记下'}
  if(value?.available===false||value?.queued===false)return {state:'failed',found:value.code==='TOO_MANY_STOCKS'?'一次最多读这么多只':'没有取到'}
  try{return {state:'done',found:found[name]?.(value)}}catch{return {state:'done'}}
}
export function agentSteps(){
  const kept=new Map()
  return {
    /** Notes a call under way; the function it returns notes its end, with no value when it failed. */
    start(requestId,name,args){
      if(!doing[name])return ()=>{}
      if(!kept.has(requestId)&&kept.size>=messages)kept.delete(kept.keys().next().value)
      const steps=kept.get(requestId)??[], step={text:doing[name](args),state:'doing'}
      kept.set(requestId,steps)
      if(steps.length<most)steps.push(step)
      return value=>{
        const {state,found}=value===undefined?{state:'failed',found:'没有取到'}:outcome(name,value)
        step.state=state
        if(found)step.found=found
      }
    },
    of:requestId=>kept.get(requestId)?.map(step=>({...step})),
  }
}
