import React,{useEffect,useMemo,useRef,useState} from 'react'
import {columnText,figure} from '../host/screen-rule.mjs'
import {tone} from './board-api'
import {Loading} from './Loading'
import {StockName,type OpenQuote} from './Quote'
import {boundsOf,changeText,createScreenClient,orderText,sameBound,scopeText,typed,withBounds,ScreenRefusal,
  type Bound,type SavedScreen,type ScreenField,type ScreenRule,type Screened,type Screens as Saved,type ScreenResult,type Vocabulary} from './screen-api'
import {watchlistChanged} from './useMovers'
import {createWatchClient} from './watch-api'

const shownAtFirst=20
const said=(error:unknown)=>error instanceof Error?error.message:'DSH 未确认这次操作。'
const moves=(key:string)=>/^(?:pct_chg|ret_\d+|main_net_\d+)$/.test(key)

function Rows({result,open}:{result:ScreenResult;open?:OpenQuote}){
  const [watch]=useState(createWatchClient)
  const [all,setAll]=useState(false), [watched,setWatched]=useState<Record<string,string>>({})
  async function add(symbol:string){
    setWatched(w=>({...w,[symbol]:'正在加入…'}))
    try{await watch.act({action:'watch',symbol});watchlistChanged();setWatched(w=>({...w,[symbol]:'已加入'}))}
    catch(error){setWatched(w=>({...w,[symbol]:said(error)}))}
  }
  if(!result.rows.length)return <p className="muted">没有股票同时满足这些条件。</p>
  return <>
    <div className="screen-table" tabIndex={0} role="region" aria-label="筛选结果"><table>
      <thead><tr><th scope="col">股票</th>{result.fields.map(f=><th scope="col" key={f.key} title={f.means}>{f.label}</th>)}<th><span className="sr-only">操作</span></th></tr></thead>
      <tbody>{(all?result.rows:result.rows.slice(0,shownAtFirst)).map(([symbol,name,industry,,...values])=><tr key={symbol} data-symbol={symbol}>
        <th scope="row"><StockName symbol={symbol} name={name} open={open}/><small>{symbol.slice(0,6)}{industry&&' · '+industry}</small></th>
        {values.map((value,i)=><td key={result.fields[i].key} data-tone={value!==null&&moves(result.fields[i].key)?tone(value):undefined}>{columnText(value,result.fields[i])}</td>)}
        <td>{watched[symbol]?<small role="status">{watched[symbol]}</small>:<button type="button" onClick={()=>void add(symbol)}>加自选</button>}</td>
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
export function ScreenRuleView({rule:given,result:first,open,changed,children}:{rule:ScreenRule;result?:ScreenResult;open?:OpenQuote
  /** Told of the rule now on the page, once it has been run. */changed?:(now:Screened)=>void;children?:React.ReactNode}){
  const [client]=useState(createScreenClient)
  const [shown,setShown]=useState<{rule:ScreenRule;result?:ScreenResult}>({rule:given,result:first})
  const [draft,setDraft]=useState<Record<number,{min:string;max:string}|null>>({})
  const [busy,setBusy]=useState(false), [note,setNote]=useState('')
  const stop=useRef<AbortController>()
  useEffect(()=>{stop.current=new AbortController();return ()=>stop.current?.abort()},[])
  useEffect(()=>{setShown({rule:given,result:first});setDraft({});setNote('')},[given,first])
  const {rule,result}=shown
  const fields=useMemo(()=>new Map<string,ScreenField>((result?.fields??[]).map(f=>[f.key,f])),[result])
  const bounds=boundsOf(rule), edited=Object.keys(draft).length>0
  const text=(bound:Bound)=>({min:bound.min===undefined?'':figure(bound.min),max:bound.max===undefined?'':figure(bound.max)})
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
    setBusy(true);setNote('')
    try{
      const now=await client.run(withBounds(rule,next),stop.current?.signal)
      setShown(now);setDraft({});changed?.(now)
    }catch(error){if(!stop.current?.signal.aborted)setNote(said(error))}
    finally{setBusy(false)}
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
      <p className="muted screen-caption">{result.date} 收盘 · 共 {result.total} 只{result.total>result.rows.length&&'，列出前 '+result.rows.length+' 只'} · {orderText(rule.order,fields)}
        {result.boardsAsOf&&' · 板块成分截至 '+result.boardsAsOf}</p>
      <Rows key={result.date+JSON.stringify(rule)} result={result} open={open}/>
    </>}
    {children}
  </form>
}

/** The rule an answer ran, beside it: to be read, changed and kept. */
export function ScreenCard({name,screened,open}:{name:string;screened:Screened;open?:OpenQuote}){
  const [client]=useState(createScreenClient)
  const [now,setNow]=useState(screened), [title,setTitle]=useState(name)
  const [state,setState]=useState<'saving'|'saved'>(), [note,setNote]=useState('')
  async function save(){
    setState('saving');setNote('')
    try{await client.act({action:'screen_save',name:title.trim(),rule:now.rule});setState('saved')}
    catch(error){setState(undefined);setNote(said(error))}
  }
  return <section className="stream-card" data-kind="screen" data-family="val" aria-label={'选股：'+name}>
    <header><b>SCR</b><h3>{name}</h3><span>{now.result.total} 只</span></header>
    <div className="stream-body"><div className="stream-view">
      <ScreenRuleView rule={screened.rule} result={screened.result} open={open} changed={next=>{setNow(next);setState(undefined)}}>
        <div className="screen-acts">{state==='saved'?<span role="status">已保存到「选股」</span>:<>
          <label><span className="sr-only">规则名字</span><input value={title} maxLength={30} onChange={e=>setTitle(e.currentTarget.value)} onKeyDown={e=>{if(e.key==='Enter'&&!e.nativeEvent.isComposing){e.preventDefault();if(title.trim())void save()}}}/></label>
          <button type="button" disabled={state==='saving'||!title.trim()} onClick={()=>void save()}>保存规则</button></>}</div>
        {note&&<p role="alert" className="watch-note">{note}</p>}
      </ScreenRuleView>
    </div></div>
  </section>
}

function SavedRule({item,open,act}:{item:SavedScreen;open?:OpenQuote;act:(run:(client:ReturnType<typeof createScreenClient>)=>Promise<Saved>)=>Promise<string|undefined>}){
  const [shown,setShown]=useState(false), [busy,setBusy]=useState(false), [note,setNote]=useState('')
  const [now,setNow]=useState<Screened>(), [title,setTitle]=useState<string>(), [removing,setRemoving]=useState(false)
  const run=async(work:Parameters<typeof act>[0],then?:()=>void)=>{
    setBusy(true);setNote('')
    const wrong=await act(work)
    setBusy(false)
    if(wrong)setNote(wrong);else then?.()
  }
  useEffect(()=>setNow(undefined),[item.rule])
  const rename=()=>{const name=title!.trim();if(name===item.name)setTitle(undefined);else if(name)void run(c=>c.act({action:'screen_rename',id:item.id,name}),()=>setTitle(undefined))}
  return <article className="screen-saved" data-screen={item.id} aria-busy={busy}>
    <header>
      {title===undefined?<button type="button" className="screen-name" aria-expanded={shown} onClick={()=>setShown(!shown)}>{item.name}</button>
        :<label><span className="sr-only">规则名字</span><input autoFocus value={title} maxLength={30} onChange={e=>setTitle(e.currentTarget.value)}
          onKeyDown={e=>{if(e.nativeEvent.isComposing)return;if(e.key==='Enter'){e.preventDefault();rename()}else if(e.key==='Escape'){e.preventDefault();e.stopPropagation();setTitle(undefined)}}}/></label>}
      {item.result&&<span className="muted">{item.result.date.slice(5)} 收盘 · {item.result.total} 只</span>}
      <span className="screen-tools">
        {title!==undefined?<><button type="button" disabled={busy||!title.trim()} onClick={rename}>确定</button><button type="button" onClick={()=>setTitle(undefined)}>取消</button></>
          :removing?<><button type="button" disabled={busy} onClick={()=>void run(c=>c.act({action:'screen_remove',id:item.id}))}>确定删除</button><button type="button" onClick={()=>setRemoving(false)}>取消</button></>
          :<><button type="button" data-primary disabled={busy} onClick={()=>void run(c=>c.act({action:'screen_rerun',id:item.id}),()=>setShown(true))}>{busy?'正在筛选…':'重新筛选'}</button>
            <button type="button" disabled={busy} onClick={()=>setTitle(item.name)}>改名</button><button type="button" disabled={busy} onClick={()=>setRemoving(true)}>删除</button></>}
      </span>
    </header>
    {item.change&&<p className="muted">{changeText(item.change)}</p>}
    {note&&<p role="alert" className="watch-note">{note}</p>}
    {shown&&<ScreenRuleView rule={item.rule} result={item.result} open={open} changed={setNow}>
      {now&&<div className="screen-acts"><button type="button" disabled={busy} onClick={()=>void run(c=>c.act({action:'screen_save',id:item.id,name:item.name,rule:now.rule}))}>保存修改</button></div>}
    </ScreenRuleView>}
  </article>
}

/** The owner's saved rules, and where to say a new one. There is no rule here that the owner did not make. */
export function Screens({ask,quote}:{ask?:(text:string)=>void;quote?:OpenQuote}){
  const [client]=useState(createScreenClient)
  const [saved,setSaved]=useState<Saved>(), [words,setWords]=useState<Vocabulary>(), [note,setNote]=useState(''), [text,setText]=useState(''), [off,setOff]=useState(false)
  const stop=useRef<AbortController>()
  useEffect(()=>{
    const controller=new AbortController()
    stop.current=controller
    void client.read(controller.signal).then(setSaved).catch(error=>{if(!controller.signal.aborted)setNote(said(error))})
    void client.vocabulary(controller.signal).then(setWords).catch(error=>{
      if(!controller.signal.aborted&&error instanceof ScreenRefusal&&error.code==='CLOUD_NOT_OFFERED')setOff(true)
    })
    return ()=>controller.abort()
  },[client])
  const act=async(run:(c:typeof client)=>Promise<Saved>)=>{try{setSaved(await run(client));return undefined}catch(error){return stop.current?.signal.aborted?undefined:said(error)}}
  const groups=[...new Set(words?.fields.map(f=>f.group))]
  return <>
    {off?<p className="muted">数据服务还不支持选股。</p>:ask&&<form className="screen-ask" onSubmit={event=>{event.preventDefault();const said=text.trim();if(said)ask('选股：'+said)}}>
      <label><span className="sr-only">选股条件</span><textarea rows={2} maxLength={900} value={text} placeholder="说出你的条件，例如：市值不超过 200 亿，换手率 3% 到 8%"
        onChange={e=>setText(e.currentTarget.value)} onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing){e.preventDefault();e.currentTarget.form?.requestSubmit()}}}/></label>
      <button data-primary disabled={!text.trim()}>筛选</button>
    </form>}
    {words&&<details className="screen-words"><summary>可用的条件 {words.fields.length} 项 · {words.date} 收盘</summary><dl>
      {groups.map(group=><div key={group}><dt>{group}</dt><dd>{words.fields.filter(f=>f.group===group).map(f=><span key={f.key} title={f.means}>{f.label}</span>)}</dd></div>)}</dl></details>}
    {note&&<p role="status" className="watch-note">{note}</p>}
    {!saved?!note&&<Loading label="正在读取选股规则…"/>:!saved.items.length?<p className="muted">还没有保存的规则。</p>:<>
      <h3 className="screen-head">我的规则 <small>{saved.items.length} / {saved.max}</small></h3>
      {saved.items.map(item=><SavedRule key={item.id} item={item} open={quote} act={act}/>)}</>}
  </>
}
