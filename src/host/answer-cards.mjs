/**
 * What the page draws beside an answer: the figures the conversation's tools
 * read for that message, kept with it. The Host records what it handed the
 * model, so a card never shows a figure the answer was not given, and the
 * model neither chooses nor writes a card.
 *
 * {evidence:[{id,summary}], stocks:[{symbol,asOf,chart,evidence}], lists:[{id,title,when,groups:[{name,lead,trail}]}], screens?:[{name,rule,result,saved?}]}
 * A row of a list is {name,text,value,note?}: value is what its bar is drawn from, text what it says.
 */
const pct=value=>(value>=0?'+':'')+value.toFixed(2)+'%'
const yi=value=>(value>=0?'+':'')+(value/1e4).toFixed(2)+' 亿元'
const finite=Number.isFinite
const clock5=stamp=>typeof stamp==='string'?stamp.slice(11,16):''

/** The rows that lead by a figure and those that trail, or nothing when no row has it. */
function group(name,rows,key,{lead=8,trail=5,say=pct,called=row=>row.name,note}={}){
  const ranked=rows.filter(row=>finite(row?.[key])).sort((a,b)=>b[key]-a[key])
  if(!ranked.length)return []
  const row=r=>{const more=note?.(r);return {name:called(r),text:say(r[key]),value:r[key],...(more?{note:more}:{})}}
  return [{name,lead:ranked.slice(0,lead).map(row),trail:trail?ranked.slice(lead).slice(-trail).reverse().map(row):[]}]
}
const list=(id,title,when,groups)=>groups.length?{lists:[{id,title,when:when.filter(Boolean).join('，'),groups}]}:undefined
// A question about today is answered by today's ranking first; the others stay a press away.
const todayFirst=(groups,text)=>/今天|今日|当日|当天/.test(text??'')?[...groups].sort((a,b)=>Number(b.name==='当日')-Number(a.name==='当日')):groups

export function marketCards(view){
  const evidence=[...(view?.facts?.length?[{id:'mkt-'+view.date,summary:'大盘（'+view.date+'）：'+view.facts.join('；')+'。'}]:[]),
    ...(view?.indices?[{id:'mkt-idx-'+view.date,summary:view.indices}]:[])]
  return evidence.length?{evidence}:undefined
}
export function boardsCards(view,text){
  const rows=Array.isArray(view?.boards)?view.boards:[], span=finite(view?.sessions)?view.sessions:20
  return list('boards-'+(view?.kind??''),(view?.kind==='concept'?'概念':'行业')+'涨跌',[view?.date,'共 '+rows.length+' 个','成员涨跌的中位数'],todayFirst([
    ...group('近 '+span+' 日',rows,'median20'),...group('近 5 日',rows,'median5'),
    ...group('当日',rows,'medianPct',{note:b=>finite(b.upPct)?'上涨 '+b.upPct.toFixed(0)+'%':undefined}),
    ...group('主力 5 日净额',rows,'mainNet5',{say:yi,trail:0})],text))
}
export function membersCards(view,text){
  const rows=Array.isArray(view?.members)?view.members:[], span=finite(view?.sessions)?view.sessions:20
  return view?.board?.name?list('members-'+view.board.name,view.board.name+'成员',[view.date,'共 '+rows.length+' 只'],todayFirst([
    ...group('近 '+span+' 日',rows,'ret20'),...group('近 5 日',rows,'ret5'),...group('当日',rows,'pct')],text)):undefined
}
/** Snapshots of a session under way. */
export function spotCards(id,title,rows,key){
  const at=rows.map(row=>row.trade_time).filter(stamp=>typeof stamp==='string').sort().at(-1)
  return list(id,title,[at&&at.slice(0,10)+' '+clock5(at)],group('当日',rows,key,key==='median_pct'?{called:row=>row.board}:{note:row=>finite(row.price)?String(row.price):undefined}))
}
export const stockCards=(symbol,got,evidence)=>({stocks:[{symbol,asOf:got.asOf,chart:got.chart??null,evidence:evidence.map(({id,text})=>({id,summary:text}))}]})

/** A screening rule and what it found. The page may change its numbers and run it again; the card kept is what the answer was given. saved: the id it was kept under, when it was. */
export const screenCards=(name,rule,result,saved)=>({screens:[{name,rule,result,...(saved?{saved}:{})}]})
// A rule run again under its name is the same rule put right; an answer shows the last few of several.
const screensShown=3

/** What one more read adds, each list under what it is of, so that two boards read for one answer both stay: the same item, stock or list read again takes the place of the first. */
export function withCards(kept,added){
  const merge=(name,key)=>{
    const rows=new Map((kept?.[name]??[]).map(item=>[item[key],item]))
    for(const item of added[name]??[])rows.set(item[key],item)
    return [...rows.values()]
  }
  return {evidence:merge('evidence','id'),stocks:merge('stocks','symbol'),lists:merge('lists','id'),...(kept?.screens||added.screens?{screens:merge('screens','name').slice(-screensShown)}:{})}
}
