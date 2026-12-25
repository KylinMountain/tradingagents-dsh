import React,{useEffect,useRef,useState} from 'react'
import {tiles,heatColor} from './heat'
import {signedPct,signedYi,type BoardSort} from './board-api'

export type Tile={id:string;name:string;weight:number;value?:number;note:string}
export function Heatmap({items,metric,area,open,stock,page,setPage,selected}:{
  items:Tile[];metric:BoardSort;area:string;stock:boolean;open:(id:string)=>void;page:number;setPage:(p:number)=>void;selected?:string
}){
  const ref=useRef<HTMLDivElement>(null)
  const [width,resize]=useState(0)
  const [hover,point]=useState('')
  useEffect(()=>{
    const observer=new ResizeObserver(([e])=>resize(Math.round(e.contentRect.width)))
    observer.observe(ref.current!)
    return ()=>observer.disconnect()
  },[])
  const per=width<560?24:width<900?40:72
  const pages=Math.max(1,Math.ceil(items.length/per)),index=Math.min(pages-1,page)
  const group=items.slice(index*per,(index+1)*per)
  const height=Math.round(Math.max(310,Math.min(720,width*(stock ? .39 : .48),group.length*56)+ (width<560?Math.min(360,group.length*14):0)))
  const cap=metric==='flow'?Math.max(1, ...items.map(t=>Math.abs(t.value??0))):({day:stock?10:4,ret5:stock?15:8,ret20:stock?30:20})[metric]
  const fmt=metric==='flow'?signedYi:signedPct
  const current=group.find(t=>t.id===hover)??group.find(t=>t.id===selected)
  return <>
    <div className="heat-caption"><span>面积 · {area}　颜色 · {metric==='flow'?'主力净额':stock?'涨跌幅':'涨跌幅中位数'}</span>
      <span className="heat-scale">{fmt(-cap)}<i/>{fmt(cap)}</span>
      {pages>1&&<span className="heat-pages"><button type="button" aria-label="上一页" disabled={!index} onClick={()=>setPage(index-1)}>‹</button>
        {index+1} / {pages}<button type="button" aria-label="下一页" disabled={index===pages-1} onClick={()=>setPage(index+1)}>›</button></span>}
    </div>
    <div className="heat-grid" ref={ref} style={{height}} onMouseLeave={()=>point('')} role="group" aria-label={stock?'个股热力图':'板块热力图'}>
      {width>0&&tiles(group,width,height).map(({item:t,x,y,w,h})=>{
        const size=Math.min(32,Math.max(11,Math.min(w/(Math.min(8,t.name.length)+1),h/3.3,Math.sqrt(w*h)/8)))
        const label=t.name+'　'+fmt(t.value)+'　'+t.note
        return <button type="button" key={t.id} title={label} aria-label={label} data-tile={t.id}
          aria-pressed={stock?selected===t.id:undefined} onFocus={()=>point(t.id)} onBlur={()=>point('')} onMouseEnter={()=>point(t.id)}
          onClick={()=>open(t.id)} style={{left:x,top:y,width:Math.max(1,w-2),height:Math.max(1,h-2),fontSize:size,background:heatColor(t.value,cap)}}>
          {h>=20&&w>=28&&<b>{t.name}</b>}{h>=37&&w>=46&&<strong>{fmt(t.value)}</strong>}
          {w>145&&h>116&&<small>{t.note}</small>}
        </button>
      })}
    </div>
    <div className="heat-tip">{current?<><b>{current.name}</b>　{fmt(current.value)}　{current.note}</>:stock?'灰色表示缺少数据，按名称或代码可筛选个股。':'点击板块查看个股热力图。概念之间可能包含相同的股票。'}</div>
  </>
}
