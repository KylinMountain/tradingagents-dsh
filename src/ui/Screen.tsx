import React,{useEffect,useMemo,useRef,useState} from 'react'
import {columnText} from '../host/screen-rule.mjs'
import {tone} from './board-api'
import {BookStart} from './Book'
import {createBookClient,onBooks,type Books} from './book-api'
import {isResearchSendKey} from './client-api'
import {Loading} from './Loading'
import {StockName,type OpenQuote} from './Quote'
import {useSeenHere,askToNotify} from './auto-store'
import {boundsOf,changeText,createScreenClient,exact,maxPlan,noticeText,noticeTimes,olderFigures,onScreens,orderText,parts,sameBound,scopeText,typed,withBounds,ScreenRefusal,
  type Bound,type Plan,type SavedScreen,type ScreenField,type ScreenRule,type Screened,type Screens as Saved,type ScreenResult,type Vocabulary} from './screen-api'
import {runText,type ScreenRun} from './screen-auto'
import {AllowNotices,markScreensSeen,useScreenAuto} from './ScreenAuto'
import {watchlistChanged} from './useMovers'
import {createWatchClient} from './watch-api'

const shownAtFirst=20
const said=(error:unknown)=>error instanceof Error?error.message:'DSH 未确认这次操作。'
const enter=(event:React.KeyboardEvent)=>isResearchSendKey(event.key,event.shiftKey,event.nativeEvent.isComposing,event.nativeEvent.keyCode)
const moves=(key:string)=>/^(?:pct_chg|ret_\d+|main_net_\d+)$/.test(key)

function Rows({result,open,fresh}:{result:ScreenResult;open?:OpenQuote;/** The stocks that came in since the session before: they stand first, each marked. */fresh?:readonly string[]}){
  const [watch]=useState(createWatchClient)
  const [all,setAll]=useState(false), [watched,setWatched]=useState<Record<string,string>>({}), [failed,setFailed]=useState<Record<string,string>>({})
  async function add(symbol:string){
    setFailed(({[symbol]:_,...rest})=>rest);setWatched(w=>({...w,[symbol]:'正在加入…'}))
    try{await watch.act({action:'watch',symbol});watchlistChanged();setWatched(w=>({...w,[symbol]:'已加入'}))}
    catch(error){setWatched(({[symbol]:_,...rest})=>rest);setFailed(f=>({...f,[symbol]:said(error)}))}
  }
  if(!result.rows.length)return <p className="muted">没有股票同时满足这些条件。</p>
  const isNew=(symbol:string)=>!!fresh?.includes(symbol), rows=[...result.rows].sort((a,b)=>Number(isNew(b[0]))-Number(isNew(a[0])))
  return <>
    <div className="screen-table" tabIndex={0} role="region" aria-label="筛选结果"><table>
      <thead><tr><th scope="col">股票</th>{result.fields.map(f=><th scope="col" key={f.key} title={f.means}>{f.label}</th>)}<th><span className="sr-only">操作</span></th></tr></thead>
      <tbody>{(all?rows:rows.slice(0,shownAtFirst)).map(([symbol,name,industry,,...values])=><tr key={symbol} data-symbol={symbol}>
        <th scope="row"><StockName symbol={symbol} name={name} open={open}/>{isNew(symbol)&&<em className="screen-new">新进</em>}<small>{symbol.slice(0,6)}{industry&&' · '+industry}</small></th>
        {values.map((value,i)=><td key={result.fields[i].key} data-tone={value!==null&&moves(result.fields[i].key)?tone(value):undefined}>{columnText(value,result.fields[i])}</td>)}
        <td>{watched[symbol]?<small role="status">{watched[symbol]}</small>:<>{failed[symbol]&&<small role="alert">{failed[symbol]} </small>}<button type="button" aria-label={'把'+name+'加入自选'} onClick={()=>void add(symbol)}>加自选</button></>}</td>
      </tr>)}</tbody>
    </table></div>
    {!all&&result.rows.length>shownAtFirst&&<button type="button" className="subtle" onClick={()=>setAll(true)}>显示全部 {result.rows.length} 只</button>}
  </>
}

/**
 * A rule and what it found: each condition with the numbers it holds and how
 * many stocks are left after it. The numbers are the owner's to change; the
 * rule is run again as it then stands. The stocks are in the order of their
 * codes unless the owner named another: the page ranks nothing.
 */
export function ScreenRuleView({rule:given,result:first,fresh,words,open,changed,children}:{rule:ScreenRule;result?:ScreenResult;/** The stocks new in that result. */fresh?:readonly string[];/** What the figures are called when there is no result to say it. */words?:readonly ScreenField[];open?:OpenQuote
  /** Told of the rule now on the page, once it has been run. */changed?:(now:Screened)=>void;/** What may be done with the rule as it stands: not there while it holds numbers that have not been run. */children?:React.ReactNode}){
  const [client]=useState(createScreenClient)
  const [shown,setShown]=useState<{rule:ScreenRule;result?:ScreenResult;/** Run here, so no longer the result that was given. */ran?:true}>({rule:given,result:first})
  const [draft,setDraft]=useState<Record<number,{min:string;max:string}|null>>({})
  const [busy,setBusy]=useState(false), [note,setNote]=useState('')
  const stop=useRef<AbortController>()
  // By what they hold: the same rule read again is no reason to drop what the owner is typing.
  const mark=useMemo(()=>JSON.stringify(given),[given]), found=useMemo(()=>JSON.stringify([given,first]),[given,first])
  // A run still under way is of the rule before: its answer is not waited for.
  useEffect(()=>{
    const controller=new AbortController()
    stop.current=controller
    setShown({rule:given,result:first});setDraft({});setNote('');setBusy(false)
    return ()=>controller.abort()
  },[mark])
  // The same rule run elsewhere, as its daily run does: what it found is new, what is being typed or was run here stays.
  useEffect(()=>setShown(old=>old.ran?old:{rule:given,result:first}),[found])
  const {rule,result}=shown, came=shown.ran?undefined:fresh, older=result&&olderFigures(result)
  const fields=useMemo(()=>new Map<string,ScreenField>([...words??[],...result?.fields??[]].map(f=>[f.key,f])),[words,result])
  const bounds=boundsOf(rule), edited=Object.keys(draft).length>0
  const text=(bound:Bound)=>({min:bound.min===undefined?'':exact(bound.min),max:bound.max===undefined?'':exact(bound.max)})
  const edit=(i:number,bound:Bound,end:'min'|'max',value:string)=>setDraft(old=>({...old,[i]:{...(old[i]??text(bound)),[end]:value}}))
  async function run(){
    const next:(Bound|null)[]=[]
    for(const [i,{bound}] of bounds.entries()){
      const now=draft[i]
      if(now===undefined){next.push(bound);continue}
      if(now===null){next.push(null);continue}
      const min=typed(now.min), max=typed(now.max)
      if(min===null||max===null)return setNote('请填数字。')
      if(min===undefined&&max===undefined)return setNote('每个条件至少填一个数字，不要的条件可以去掉。')
      if(min!==undefined&&max!==undefined&&min>max)return setNote('下限不能大于上限。')
      const made={field:bound.field,...(min===undefined?{}:{min}),...(max===undefined?{}:{max})}
      next.push(sameBound(made,bound)?bound:made)
    }
    const signal=stop.current!.signal
    setBusy(true);setNote('')
    try{
      const now=await client.run(withBounds(rule,next),signal)
      if(signal.aborted)return
      setShown({...now,ran:true});setDraft({});changed?.(now)
    }catch(error){if(!signal.aborted)setNote(said(error))}
    finally{if(!signal.aborted)setBusy(false)}
  }
  return <form className="screen-rule" aria-busy={busy} onSubmit={event=>{event.preventDefault();void run()}}>
    <ol className="screen-steps">
      <li><span className="screen-what">{scopeText(rule.scope)}</span>{result&&<><i className="screen-bar" style={{'--part':1} as React.CSSProperties}/><b>{result.inScope} 只</b></>}</li>
      {bounds.map(({bound,at,nth},i)=>{
        const field=fields.get(bound.field), now=draft[i], step=result?.steps[at], values=now??text(bound)
        const last=nth===undefined||!bounds[i+1]||bounds[i+1].at!==at
        if(now===null)return <li key={i} data-gone><span className="screen-what">{field?.label??bound.field}</span><button type="button" className="subtle" onClick={()=>setDraft(({[i]:_,...rest})=>rest)}>恢复</button></li>
        return <li key={i} data-edited={!!now||undefined} data-or={!!nth||undefined}>
          <span className="screen-what" title={field?.means}>{!!nth&&<em>或</em>}{field?.label??bound.field}{bound.assumed&&!now&&<small className="screen-assumed">未指定，按此计算</small>}</span>
          <span className="screen-ends"><input inputMode="decimal" aria-label={(field?.label??bound.field)+'下限'} placeholder="不限" value={values.min} maxLength={12} disabled={busy} onChange={e=>edit(i,bound,'min',e.currentTarget.value)}/>
            到<input inputMode="decimal" aria-label={(field?.label??bound.field)+'上限'} placeholder="不限" value={values.max} maxLength={12} disabled={busy} onChange={e=>edit(i,bound,'max',e.currentTarget.value)}/>{field?.unit}</span>
          {step&&last?<><i className="screen-bar" style={{'--part':result!.inScope?step.left/result!.inScope:0} as React.CSSProperties}/><b title={step.unknown?step.unknown+' 只没有这项数据':undefined}>剩 {step.left} 只</b></>:<><i/><b/></>}
          <button type="button" className="screen-drop" aria-label={'去掉'+(field?.label??bound.field)} title="去掉" disabled={busy} onClick={()=>setDraft(old=>({...old,[i]:null}))}>×</button>
        </li>
      })}
    </ol>
    {(edited||busy)&&<div className="screen-acts"><button type="submit" data-primary disabled={busy}>{busy?'正在筛选…':'按新条件筛选'}</button>
      {!busy&&<button type="button" onClick={()=>{setDraft({});setNote('')}}>撤销</button>}</div>}
    {note&&<p role="alert" className="watch-note">{note}</p>}
    {result&&<>
      <p className="muted screen-caption">{result.date} 收盘 · 共 {result.total} 只{result.total>result.rows.length&&'，列出前 '+result.rows.length+' 只'} · {!!came?.length&&'新进的在前，'}{orderText(rule.order,fields)}
        {result.boardsAsOf&&' · 板块成分截至 '+result.boardsAsOf}{older&&' · '+older}</p>
      <Rows key={result.date+JSON.stringify(rule)} result={result} open={open} fresh={came}/>
    </>}
    {!edited&&!busy&&children}
  </form>
}

/** The rule an answer ran, beside it: to be read, changed and kept. */
export function ScreenCard({name,screened,saved,open}:{name:string;screened:Screened;/** The saved rule it is already. */saved?:string;open?:OpenQuote}){
  const [client]=useState(createScreenClient)
  const [now,setNow]=useState(screened), [title,setTitle]=useState(name), [id,setId]=useState(saved), [daily,setDaily]=useState(false)
  const [state,setState]=useState<'saving'|'saved'|undefined>(saved?'saved':undefined), [note,setNote]=useState('')
  // The rule on the page, and whether a save is under way: one that ends after the rule has changed says nothing of the new one.
  const shown=useRef(screened), saving=useRef(false)
  // The saved rule as the card last knew it: one changed elsewhere since is not written over, and a name not touched here is left as it is.
  const known=useRef({name,rule:screened.rule})
  const show=(next:Screened,kept?:string)=>{shown.current=next;setNow(next);setState(kept?'saved':undefined);setNote('')}
  // The assistant ran it again under the same name.
  const what=useMemo(()=>JSON.stringify(screened),[screened]), mark=what+'/'+(saved??''), first=useRef(mark)
  useEffect(()=>{if(first.current===mark)return;first.current=mark;if(saved){setId(saved);setTitle(name);known.current={name,rule:screened.rule}}show(screened,saved)},[mark])
  useEffect(()=>{
    if(!id)return
    const controller=new AbortController()
    // Deleted or renamed on the page of the saved rules.
    const told=({items}:Saved)=>{
      const kept=items.find(item=>item.id===id)
      setDaily(!!kept?.auto)
      if(!kept){setId(undefined);setState(old=>old==='saved'?undefined:old);return}
      const before=known.current.name
      known.current={...known.current,name:kept.name}
      setTitle(old=>old===before?kept.name:old)
    }
    void client.read(controller.signal).then(now=>{if(!controller.signal.aborted)told(now)}).catch(()=>{/* What the card says stays. */})
    const off=onScreens(told)
    return ()=>{controller.abort();off()}
  },[id])
  async function save(){
    if(saving.current||!title.trim())return
    const rule=now
    saving.current=true;setState('saving');setNote('')
    try{
      const wanted=title.trim()
      const made=await client.act(id?{action:'screen_save',id,rule:rule.rule,was:known.current.rule,...(wanted===known.current.name?{}:{name:wanted})}:{action:'screen_save',name:wanted,rule:rule.rule})
      const kept=made.saved
      known.current={name:made.items.find(item=>item.id===kept)?.name??wanted,rule:rule.rule}
      setId(kept);setState(shown.current===rule?'saved':undefined)
    }catch(error){
      // Removed or changed since: the next save keeps it as a new one.
      if(error instanceof ScreenRefusal&&['SCREEN_NOT_FOUND','SCREEN_CHANGED'].includes(error.code))setId(undefined)
      setState(undefined);setNote(said(error))
    }finally{saving.current=false}
  }
  return <section className="stream-card" data-kind="screen" data-family="val" aria-label={'选股：'+name}>
    <header><b>SCR</b><h3>{name}</h3><span>{now.result.total} 只</span></header>
    <div className="stream-body"><div className="stream-view">
      <ScreenRuleView key={what} rule={screened.rule} result={screened.result} open={open} changed={next=>show(next)}>
        <div className="screen-acts">{state==='saved'?<span role="status">已保存到「选股」</span>:<>
          <label><span className="sr-only">策略名字</span><input value={title} maxLength={30} onChange={e=>setTitle(e.currentTarget.value)} onKeyDown={e=>{if(e.key!=='Enter')return;if(enter(e))void save();e.preventDefault()}}/></label>
          <button type="button" disabled={state==='saving'||!title.trim()} onClick={()=>void save()}>{id?'保存修改':'保存策略'}</button></>}{id&&daily&&<AllowNotices/>}</div>
        {note&&<p role="alert" className="watch-note">{note}</p>}
      </ScreenRuleView>
    </div></div>
  </section>
}

/** The owner's own words beside a rule. A part is kept when it is left. */
function PlanFields({plan,save}:{plan?:Plan;save:(plan:Plan)=>void}){
  const [draft,setDraft]=useState<Plan>(plan??{})
  const mark=JSON.stringify(plan??{}), was=useRef(plan)
  // Only the parts that changed: another may be being typed.
  useEffect(()=>{
    const before=was.current
    was.current=plan
    setDraft(old=>({...old,...Object.fromEntries(parts.flatMap(([key])=>plan?.[key]===before?.[key]?[]:[[key,plan?.[key]]]))}))
  },[mark])
  const keep=()=>{const said=Object.fromEntries(parts.flatMap(([key])=>draft[key]?.trim()?[[key,draft[key]!.trim()]]:[]));if(JSON.stringify(said)!==JSON.stringify(Object.fromEntries(parts.flatMap(([key])=>plan?.[key]?[[key,plan[key]]]:[]))))save(said)}
  return <div className="screen-plan">{parts.map(([key,label])=><label key={key}><span>{label}</span>
    <textarea rows={1} maxLength={maxPlan} value={draft[key]??''} placeholder="未填" onChange={e=>setDraft({...draft,[key]:e.currentTarget.value})} onBlur={keep}/></label>)}</div>
}

function SavedRule({item,run:last,words,newest,open,act,book}:{item:SavedScreen;/** The books and the way to their page, for an installation that keeps them. */book?:{books:Books;go:()=>void;changed:(books:Books)=>void};/** Its last run by itself. */run?:ScreenRun;words?:readonly ScreenField[];/** Asks for the newest session there are figures of. */newest:()=>Promise<string|undefined>;open?:OpenQuote;act:(run:(client:ReturnType<typeof createScreenClient>)=>Promise<Saved>)=>Promise<string|undefined>}){
  const [shown,setShown]=useState(false), [opened,setOpened]=useState(false), [round,setRound]=useState(0), [busy,setBusy]=useState(false), [note,setNote]=useState('')
  const [now,setNow]=useState<Screened>(), [title,setTitle]=useState<string>(), [removing,setRemoving]=useState(false)
  const run=async(work:Parameters<typeof act>[0],then?:()=>void)=>{
    setBusy(true);setNote('')
    await writing.current
    const wrong=await act(work)
    setBusy(false)
    if(wrong)setNote(wrong);else then?.()
  }
  // Leaving a part of the plan writes it, and what was pressed to leave it comes after: nothing is held back meanwhile, or that press would be lost.
  const writing=useRef<Promise<void>>()
  const write=(plan:Plan)=>{writing.current=Promise.resolve(writing.current).then(()=>act(c=>c.act({action:'screen_plan',id:item.id,plan}))).then(wrong=>setNote(wrong??''))}
  const mark=useMemo(()=>JSON.stringify(item.rule),[item.rule])
  useEffect(()=>setNow(undefined),[mark])
  const show=(next:boolean)=>{setShown(next);if(next)setOpened(true)}
  const rerun=(then?:()=>void)=>void run(c=>c.act({action:'screen_rerun',id:item.id}),()=>{setNow(undefined);setRound(n=>n+1);then?.()})
  // Pressed, it shows its stocks as of the newest session: one that has not been run on it is run first. The page may have been open since before that
  // session's figures came in, so which it is is asked at the press. What is typed or run here meanwhile stays: only 重新筛选 begins the numbers anew.
  const latest=useRef({busy,now,item}), asking=useRef(false)
  latest.current={busy,now,item}
  const press=async()=>{
    show(!shown)
    if(shown||busy||now||asking.current)return
    asking.current=true
    const day=item.result&&await newest()
    asking.current=false
    const {result}=latest.current.item
    if(!latest.current.busy&&!latest.current.now&&(!result||day!==undefined&&result.date<day))void run(c=>c.act({action:'screen_rerun',id:item.id}))
  }
  const auto=item.auto, ran=auto&&runText(last), turn=(next:SavedScreen['auto']|null)=>void run(c=>c.act({action:'screen_auto',id:item.id,auto:next??null}))
  const rename=()=>{const name=title!.trim();if(name===item.name)setTitle(undefined);else if(name)void run(c=>c.act({action:'screen_rename',id:item.id,name}),()=>setTitle(undefined))}
  return <article className="screen-saved" data-screen={item.id} aria-busy={busy}>
    <header>
      {title===undefined?<button type="button" className="screen-name" aria-expanded={shown} onClick={()=>void press()}>{item.name}</button>
        :<label><span className="sr-only">策略名字</span><input autoFocus value={title} maxLength={30} onChange={e=>setTitle(e.currentTarget.value)}
          onKeyDown={e=>{if(e.nativeEvent.isComposing)return;if(e.key==='Enter'){e.preventDefault();if(enter(e)&&!busy)rename()}else if(e.key==='Escape'){e.preventDefault();e.stopPropagation();setTitle(undefined)}}}/></label>}
      {item.result&&<span className="muted">{item.result.date.slice(5)} 收盘 · {item.result.total} 只</span>}
      <span className="screen-tools">
        {title!==undefined?<><button type="button" disabled={busy||!title.trim()} onClick={rename}>确定</button><button type="button" onClick={()=>setTitle(undefined)}>取消</button></>
          :removing?<><button type="button" disabled={busy} onClick={()=>void run(c=>c.act({action:'screen_remove',id:item.id}))}>确定删除</button><button type="button" onClick={()=>setRemoving(false)}>取消</button></>
          :<><button type="button" data-primary disabled={busy} onClick={()=>rerun(()=>show(true))}>{busy?'正在筛选…':'重新筛选'}</button>
            <button type="button" disabled={busy} onClick={()=>setTitle(item.name)}>改名</button><button type="button" disabled={busy} onClick={()=>setRemoving(true)}>删除</button></>}
      </span>
    </header>
    <div className="screen-daily" data-on={!!auto||undefined}>
      <label><input type="checkbox" checked={!!auto} disabled={busy} onChange={e=>{const on=e.currentTarget.checked;if(on)askToNotify();turn(on?{time:'close'}:null)}}/>每天自动筛选</label>
      {auto&&<><select aria-label="通知时间" value={auto.time} disabled={busy} onChange={e=>turn({...auto,time:e.currentTarget.value})}>{noticeTimes(auto.time).map(time=><option key={time} value={time}>{noticeText(time)}</option>)}</select>
        <select aria-label="什么时候通知" value={auto.daily?'daily':'new'} disabled={busy} onChange={e=>turn({time:auto.time,...(e.currentTarget.value==='daily'?{daily:true}:{})})}><option value="new">有新进股票时通知</option><option value="daily">每天都通知</option></select></>}
      {auto&&<AllowNotices/>}
      {ran&&<small data-trouble={ran.trouble}>{ran.text}</small>}
    </div>
    {auto&&book&&<BookStart item={item} books={book.books} go={book.go} changed={book.changed}/>}
    {item.change&&<p className="muted">{changeText(item.change)}</p>}
    {note&&<p role="alert" className="watch-note">{note}</p>}
    {opened&&<div hidden={!shown}><PlanFields plan={item.plan} save={write}/>
      <ScreenRuleView key={round} rule={item.rule} result={item.result} fresh={item.change?.entered.map(stock=>stock.symbol)} words={words} open={open} changed={setNow}>
      {now&&<div className="screen-acts"><button type="button" disabled={busy} onClick={()=>void run(c=>c.act({action:'screen_save',id:item.id,name:item.name,rule:now.rule}),()=>setNow(undefined))}>保存修改</button></div>}
    </ScreenRuleView></div>}
  </article>
}

/** The owner's strategies: one pressed shows its stocks as of the newest session. A new one is said in the conversation. There is no rule here that the owner did not make. */
export function Screens({say,quote,book}:{say?:(text:string)=>void;quote?:OpenQuote;/** There only for an installation that keeps books: leads to their page. */book?:()=>void}){
  const [client]=useState(createScreenClient)
  const [saved,setSaved]=useState<Saved>(), [words,setWords]=useState<Vocabulary>(), [note,setNote]=useState(''), [off,setOff]=useState(false)
  const stop=useRef<AbortController>()
  useEffect(()=>{
    const controller=new AbortController()
    stop.current=controller
    void client.read(controller.signal).then(setSaved).catch(error=>{if(!controller.signal.aborted)setNote(said(error))})
    void client.vocabulary(controller.signal).then(setWords).catch(error=>{
      if(controller.signal.aborted)return
      if(error instanceof ScreenRefusal&&error.code==='CLOUD_NOT_OFFERED')setOff(true)
      else setNote(said(error))
    })
    return ()=>controller.abort()
  },[client])
  // The books, where they are kept: a strategy that runs every day may have one opened on it.
  const [bookClient]=useState(createBookClient), [books,setBooks]=useState<Books>(), kept=!!book
  useEffect(()=>{
    if(!kept){setBooks(undefined);return}
    const controller=new AbortController()
    void bookClient.read(controller.signal).then(setBooks).catch(()=>{/* Without them the strategies are as they are. */})
    const off=onBooks(setBooks)
    return ()=>{controller.abort();off()}
  },[bookClient,kept])
  // The news is on screen here, and the list is read again when a rule has been run by itself.
  const auto=useScreenAuto(), ranAt=auto?.runs.map(run=>run.at).sort().at(-1), first=useRef(true)
  useSeenHere(auto?.news?.at,markScreensSeen)
  useEffect(()=>{
    if(!auto)return
    if(first.current){first.current=false;return}
    void client.read(stop.current?.signal).then(setSaved).catch(()=>{/* What is on screen stays. */})
  },[!auto,ranAt])
  const act=async(run:(c:typeof client)=>Promise<Saved>)=>{try{setSaved(await run(client));return undefined}catch(error){return stop.current?.signal.aborted?undefined:said(error)}}
  // A read that could not be made leaves the session known before.
  const newest=()=>{const signal=stop.current?.signal;return client.vocabulary(signal).then(now=>{setWords(now);return now.date},()=>signal?.aborted?undefined:words?.date)}
  const groups=[...new Set(words?.fields.map(f=>f.group))]
  return <>
    {off?<p className="muted">数据服务还不支持选股。</p>:<div className="screen-top">
      {!!saved?.items.length&&<h3 className="screen-head">我的策略 <small>{saved.items.length} / {saved.max}</small></h3>}
      {saved&&say&&<button type="button" data-primary onClick={()=>say('选股：')}>新建策略</button>}</div>}
    {note&&<p role="status" className="watch-note">{note}</p>}
    {saved?.setAside&&<p role="status" className="watch-note">策略文件读不出来，原文件已另存为 {saved.setAside}。</p>}
    {!saved?!note&&<Loading label="正在读取选股策略…"/>:!saved.items.length?<p className="muted">还没有保存的策略。</p>:
      saved.items.map(item=><SavedRule key={item.id} item={item} run={auto?.runs.find(run=>run.id===item.id)} words={words?.fields} newest={newest} open={quote} act={act} book={book&&books&&{books,go:book,changed:setBooks}}/>)}
    {words&&<details className="screen-words"><summary>可用的条件 {words.fields.length} 项 · {words.date} 收盘</summary><dl>
      {groups.map(group=><div key={group}><dt>{group}</dt><dd>{words.fields.filter(f=>f.group===group).map(f=><span key={f.key} title={f.means}>{f.label}</span>)}</dd></div>)}</dl></details>}
  </>
}
