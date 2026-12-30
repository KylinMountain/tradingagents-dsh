import React,{useEffect,useState} from 'react'
import {createDataClient,DataRefusal,type Brief} from './data-api'
import {coverDay,dayName,editionOf,headline,sectionLook,textBlocks,type TextBlock} from './digest'
import {Loading} from './Loading'
import {Figured,SheetSection} from './Sheet'
import {ShareDialog} from './Share'
import {drawBrief,sharePicture,type SharedPicture} from './share-image'
import {briefFile} from './share-layout'
import {shanghaiDay} from './useSpot'

const itemsIn=(block:TextBlock)=>block.parts.flatMap(part=>part.kind==='items'?part.items:[part.text])

/** One item: its opening clause as the headline and the rest of the sentence under it, both as written. */
function Item({text}:{text:string}){
  const {head,rest}=headline(text)
  return <><strong><Figured text={head}/></strong>{rest&&<p><Figured text={rest}/></p>}</>
}

/** The stories that matter most are numbered on one slab; the other sections are a card to an item. */
function DigestSection({block}:{block:TextBlock}){
  const {tint,caption}=sectionLook(block.title), items=itemsIn(block)
  const body=tint==='gold'?<div className="slab" data-tint="gold"><ol className="points">{items.map((text,i)=><li key={i}><Item text={text}/></li>)}</ol></div>:
    <ul className="cards">{items.map((text,i)=><li className="slab" data-tint={tint} key={i}><Item text={text}/></li>)}</ul>
  return block.title?<SheetSection title={block.title} caption={caption}>{body}</SheetSection>:<div className="sheet-section">{body}</div>
}

/**
 * The cloud's shared digests, written four times a day and the same for
 * everyone. The cover's sky is that of the hour the digest was written at.
 */
export function Briefs(){
  const [client]=useState(createDataClient)
  const [items,setItems]=useState<readonly Brief[]>()
  const [failed,setFailed]=useState(''),[epoch,setEpoch]=useState(0),[chosen,setChosen]=useState('')
  const [shared,setShared]=useState<SharedPicture>()
  useEffect(()=>{
    const stop=new AbortController()
    void client.briefs(stop.signal).then(value=>{setItems(value);setFailed('')})
      .catch(error=>{if(!stop.signal.aborted){setItems(undefined);setFailed(error instanceof DataRefusal?error.message:'暂时读不到资讯，请稍后重试。')}})
    return ()=>stop.abort()
  },[client,epoch])
  const brief=items?.find(item=>item.slot===chosen)??items?.[0]
  const blocks=brief?textBlocks(brief.content):[], today=shanghaiDay()
  return <article className="sheet" data-digest={brief?.slot??''}>
    <header className="cover" data-sky={brief?editionOf(brief.slot):'noon'}>
      <div className="cover-line"><i aria-hidden="true"/><span>今日资讯</span>
        <time dateTime={brief?.slot.replace(' ','T')??today}>{coverDay(brief?.slot.slice(0,10)??today)}</time>
        <span className="cover-actions">{brief&&<button type="button" onClick={()=>setShared(sharePicture(briefFile(brief),drawBrief(brief)))}>分享</button>}
          <button type="button" onClick={()=>setEpoch(x=>x+1)}>刷新</button></span></div>
      <h2>{brief?<>{brief.kind} <time dateTime={brief.slot.slice(11)}>{brief.slot.slice(11)}</time></>:'今日资讯'}</h2>
      {brief&&<p className="cover-sub">{blocks.filter(block=>block.title).map(block=><span key={block.title}>{block.title} {itemsIn(block).length} 条</span>)}</p>}
      {items&&items.length>1&&<div className="editions" role="group" aria-label="选一份资讯">{[...new Set(items.map(item=>item.slot.slice(0,10)))].map(day=><div key={day}>
        <small>{dayName(day,today)}</small>
        {items.filter(item=>item.slot.startsWith(day)).map(item=><button type="button" key={item.slot} aria-pressed={item===brief}
          onClick={()=>setChosen(item.slot)}><b>{item.slot.slice(11)}</b> {item.kind}</button>)}
      </div>)}</div>}
    </header>
    {shared&&<ShareDialog picture={shared} close={()=>setShared(undefined)}/>}
    <div className="sheet-body">
      {failed?<p role="status">{failed}</p>:!items?<Loading label="正在读取资讯…" rows={8}/>:
        !brief?<p className="muted">还没有资讯。</p>:
        <div className="digest" key={brief.slot}>{blocks.map((block,i)=><DigestSection key={i} block={block}/>)}</div>}
      <p className="sheet-foot">每天 08:30、11:40、15:30、21:30 更新。</p>
    </div>
  </article>
}
