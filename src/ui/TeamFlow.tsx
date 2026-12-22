import React,{useLayoutEffect,useRef,useState} from 'react'
import {RoleIcon} from './role-icons'
import type {FlowNode,TeamFlow as Flow} from './research-activity'

const stateNames:Record<FlowNode['state'],string>={done:'完成',live:'研究中',wait:'待命'}
const round=(value:number)=>Math.round(value*10)/10

/**
 * The team at work as a graph: a card for each seat with what it handed in,
 * and a line for each hand-off that runs while the seat it leads to is
 * working. The lines are drawn between the cards as laid out, so the graph
 * follows any width and any number of seats. A seat at work shows the end of
 * what it is writing when the live stream has it. Motion is CSS only.
 */
export function TeamFlow({flow,active,arrived=false,writing,open}:{
  flow:Flow;active?:string;arrived?:boolean;writing?:Readonly<Record<string,string>>;open:(node:FlowNode,trigger:HTMLButtonElement)=>void
}){
  const inner=useRef<HTMLDivElement>(null)
  const [paths,setPaths]=useState<Record<string,string>>({})
  const [size,setSize]=useState({width:0,height:0})
  const shape=flow.edges.map(edge=>edge.from+'>'+edge.to).join()
  useLayoutEffect(()=>{
    const root=inner.current
    if(!root)return
    function measure(){
      const box=root!.getBoundingClientRect()
      if(!box.width)return
      const seat=(role:string)=>root!.querySelector<HTMLElement>('[data-seat="'+role+'"]')?.getBoundingClientRect()
      const next:Record<string,string>={}
      for(const edge of flow.edges){
        const a=seat(edge.from), b=seat(edge.to)
        if(!a||!b)continue
        if(edge.kind==='debate'){
          // The two sides sit one above the other: their line runs between them.
          const x=round(a.left+a.width/2-box.left)
          next[edge.from+'>'+edge.to]='M'+x+' '+round(a.bottom-box.top)+'V'+round(b.top-box.top)
          continue
        }
        const x1=round(a.right-box.left), y1=round(a.top+a.height/2-box.top), x2=round(b.left-box.left), y2=round(b.top+b.height/2-box.top), mid=round((x1+x2)/2)
        next[edge.from+'>'+edge.to]='M'+x1+' '+y1+'C'+mid+' '+y1+' '+mid+' '+y2+' '+x2+' '+y2
      }
      setPaths(old=>JSON.stringify(old)===JSON.stringify(next)?old:next)
      setSize(old=>old.width===root!.scrollWidth&&old.height===root!.scrollHeight?old:{width:root!.scrollWidth,height:root!.scrollHeight})
    }
    const observer=new ResizeObserver(measure)
    observer.observe(root)
    for(const card of root.querySelectorAll('[data-seat]'))observer.observe(card)
    measure()
    return ()=>observer.disconnect()
  },[shape])
  if(!flow.columns.length)return null
  let order=0
  return <section className="flow" aria-label="研究团队协同" data-arrived={arrived||undefined}>
    <div className="flow-inner" ref={inner}>
      <svg className="flow-edges" width={size.width} height={size.height} aria-hidden="true">
        {flow.edges.map(edge=>{
          const d=paths[edge.from+'>'+edge.to]
          return d?<path key={edge.from+'>'+edge.to} d={d} data-kind={edge.kind} data-state={edge.state}/>:null
        })}
      </svg>
      {flow.columns.map(column=><div className="flow-col" key={column.id} data-column={column.id}>
        <small className="eyebrow">{column.title}</small>
        {column.nodes.map(node=><button type="button" className="flow-node" key={node.role} data-seat={node.role} data-state={node.state}
          aria-pressed={active===node.role} style={{'--i':order++} as React.CSSProperties} onClick={e=>open(node,e.currentTarget)}>
          <RoleIcon role={node.role}/>
          <strong>{node.label}</strong>
          <em title={stateNames[node.state]}><span className="sr-only">{stateNames[node.state]}</span></em>
          <small data-writing={node.state==='live'&&!!writing?.[node.role]||undefined}>{node.excerpt??
            (node.state==='live'?writing?.[node.role]||'正在读证据、写结论…':node.state==='wait'?'等上一环交出结论':'已提交')}</small>
        </button>)}
      </div>)}
    </div>
  </section>
}
