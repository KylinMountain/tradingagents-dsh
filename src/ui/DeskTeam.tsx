import React,{useEffect,useRef} from 'react'
import {families,uncitedFamilies,type Family,type Thread} from './desk-model'
import type {FlowNode,TeamFlow} from './research-activity'
import {KindIcon,RoleIcon} from './role-icons'
import {seatLine} from './seat-stream'

const stateNames:Record<FlowNode['state'],string>={done:'完成',live:'研究中',wait:'待命',stopped:'没能交稿'}
const strands=2
type Strand={thread:Thread;seed:number;x1:number;y1:number;x2:number;y2:number;/** The curves it is drawn as, end to end: one, or three where it goes round the seats between. */parts:readonly Curve[]}
type Curve=readonly [x1:number,y1:number,x2:number,y2:number]

/**
 * The team as the evidence passes through it: a bundle of threads for each
 * kind, from the kinds on the left to the seat that rules on the right. The
 * seats are buttons laid out by CSS; the threads are drawn on a canvas under
 * them, between the places they were given. It draws only while on screen,
 * and stands still for a reader who asked for less motion.
 */
export function DeskTeam({flow,threads,present,focus,writing,open}:{
  flow:TeamFlow;threads:readonly Thread[];present:readonly Family[];focus:readonly Family[]
  writing:Readonly<Record<string,string>>;open:(node:FlowNode,trigger:HTMLButtonElement)=>void
}){
  const root=useRef<HTMLDivElement>(null), canvas=useRef<HTMLCanvasElement>(null)
  const lit=useRef<ReadonlySet<Family>>(new Set()), redraw=useRef<()=>void>(()=>{})
  const order=flow.columns.map(column=>column.nodes.map(node=>node.role)), shape=JSON.stringify([threads,order])
  useEffect(()=>{lit.current=new Set(focus);redraw.current()},[focus.join()])
  useEffect(()=>{
    const node=root.current, sheet=canvas.current, ink=sheet?.getContext('2d')
    if(!node||!sheet||!ink)return
    let colours:Record<string,string>={}, spark='', blend:GlobalCompositeOperation='source-over'
    // The colours are the theme's. Threads add up to light on a dark ground; on a light one they lie over each other.
    function dye(){
      const style=getComputedStyle(node!), read=(name:string)=>style.getPropertyValue('--'+name).trim()
      colours=Object.fromEntries(families.map(f=>[f.id,read(f.id)]))
      spark=read('spark');blend=read('blend') as GlobalCompositeOperation
    }
    dye()
    const rank=(family:Family)=>families.findIndex(f=>f.id===family)
    const still=window.matchMedia('(prefers-reduced-motion:reduce)')
    let lines:Strand[]=[],width=0,height=0,frame=0,seen=true,drawn=0
    function measure(){
      const box=node!.getBoundingClientRect(), scale=Math.min(2,window.devicePixelRatio||1)
      width=box.width;height=box.height
      if(!width)return
      sheet!.width=width*scale;sheet!.height=height*scale
      ink!.setTransform(scale,0,0,scale,0,0)
      const places=new Map([...node!.querySelectorAll<HTMLElement>('[data-place]')].map(el=>[el.dataset.place!,el.getBoundingClientRect()]))
      lines=threads.flatMap((thread,t)=>places.has(thread.from)&&places.has(thread.to)?
        Array.from({length:strands},(_,i)=>({thread,seed:t*1.7+i*.61,x1:0,y1:0,x2:0,y2:0,parts:[]})):[])
      // Threads share a seat's edge evenly, one kind beside the next.
      for(const [id,place] of places)for(const side of ['from','to'] as const){
        const own=lines.filter(line=>line.thread[side]===id).sort((a,b)=>rank(a.thread.family)-rank(b.thread.family))
        own.forEach((line,i)=>{
          const y=place.top-box.top+place.height*(.08+.84*(i+.5)/own.length)
          if(side==='from'){line.x1=place.right-box.left;line.y1=y}else{line.x2=place.left-box.left;line.y2=y}
        })
      }
      // Evidence that comes to a later seat past the ones before it goes round them, above or below, not behind them.
      const round={above:0,below:0}
      for(const line of lines){
        const {x1,y1,x2,y2}=line, column=order.findIndex(roles=>roles.includes(line.thread.to))
        const passed=families.some(f=>f.id===line.thread.from)?order.slice(0,Math.max(0,column)).flatMap(roles=>roles.flatMap(role=>places.get(role)??[])):[]
        if(!passed.length){line.parts=[[x1,y1,x2,y2]];continue}
        const side=y1>height/2?'below':'above', off=8+4*round[side]++
        const y=side==='below'?Math.min(height-2,Math.max(...passed.map(place=>place.bottom))-box.top+off):Math.max(2,Math.min(...passed.map(place=>place.top))-box.top-off)
        const a=Math.min(...passed.map(place=>place.left))-box.left, b=Math.max(...passed.map(place=>place.right))-box.left
        line.parts=[[x1,y1,a,y],[a,y,b,y],[b,y,x2,y2]]
      }
    }
    function paint(now:number){
      const time=still.matches?0:now/1000, wide=lit.current
      ink!.clearRect(0,0,width,height)
      ink!.globalCompositeOperation=blend
      const sway=(line:Strand)=>still.matches?0:Math.sin(time*.8+line.seed)*5
      for(const {id} of families)for(const state of ['idle','done','flowing'] as const){
        const own=lines.filter(line=>line.thread.family===id&&line.thread.state===state)
        if(!own.length)continue
        const strength=(state==='idle'?.22:1)*(!wide.size||wide.has(id)?1:.14)
        ink!.beginPath()
        for(const line of own)for(const [x1,y1,x2,y2] of line.parts){
          const mid=(x1+x2)/2,w=sway(line)
          ink!.moveTo(x1,y1);ink!.bezierCurveTo(mid,y1+w,mid,y2-w,x2,y2)
        }
        ink!.strokeStyle=colours[id]
        ink!.globalAlpha=.17*strength;ink!.lineWidth=6;ink!.stroke()
        ink!.globalAlpha=.85*strength;ink!.lineWidth=1.2;ink!.stroke()
      }
      if(!still.matches){
        ink!.fillStyle=spark
        for(const line of lines){
          if(line.thread.state==='idle'||wide.size&&!wide.has(line.thread.family))continue
          const flowing=line.thread.state==='flowing', along=(time*(flowing?.7:.22)+line.seed*.37)%1, goal=line.x1+along*(line.x2-line.x1)
          const part=line.parts.length>1?line.parts.find(([,,x2])=>goal<=x2)??line.parts.at(-1)!:line.parts[0], [x1,y1,x2,y2]=part
          const u=line.parts.length>1?(goal-x1)/Math.max(1,x2-x1):along,v=1-u,mid=(x1+x2)/2,w=sway(line)
          ink!.globalAlpha=flowing?1:.6
          ink!.beginPath()
          ink!.arc(v*v*v*x1+3*v*u*mid+u*u*u*x2,v*v*v*y1+3*v*v*u*(y1+w)+3*v*u*u*(y2-w)+u*u*u*y2,flowing?2:1.4,0,7)
          ink!.fill()
        }
      }
    }
    function tick(now:number){
      frame=0
      if(now-drawn>30){drawn=now;paint(now)}
      if(seen&&!still.matches)frame=window.requestAnimationFrame(tick)
    }
    const wake=()=>{if(!frame)frame=window.requestAnimationFrame(tick)}
    redraw.current=()=>{drawn=0;wake()}
    const resize=new ResizeObserver(()=>{measure();redraw.current()})
    resize.observe(node)
    for(const place of node.querySelectorAll('[data-place]'))resize.observe(place)
    const sight=new IntersectionObserver(([entry])=>{seen=entry.isIntersecting;if(seen)wake()})
    sight.observe(node)
    still.addEventListener('change',redraw.current)
    const changed=redraw.current
    // The shell may change its theme while the team is on the page.
    const shell=node.closest('.ta-terminal'), night=window.matchMedia('(prefers-color-scheme:dark)')
    const retheme=()=>{dye();changed()}
    const theme=new MutationObserver(retheme)
    if(shell)theme.observe(shell,{attributes:true,attributeFilter:['data-theme']})
    night.addEventListener('change',retheme)
    return ()=>{resize.disconnect();sight.disconnect();theme.disconnect();night.removeEventListener('change',retheme);still.removeEventListener('change',changed);window.cancelAnimationFrame(frame);redraw.current=()=>{}}
  },[shape])
  const lights=(family:Family)=>!focus.length||focus.includes(family)
  const uncited=uncitedFamilies(present,flow,threads)
  return <div className="desk-team" ref={root} data-columns={flow.columns.length+1}>
    <canvas ref={canvas} aria-hidden="true"/>
    <div className="team-col" data-column="evidence">
      {families.filter(f=>present.includes(f.id)).map(f=><div key={f.id} className="kind" data-place={f.id} data-family={f.id} data-off={!lights(f.id)||undefined} data-uncited={uncited.includes(f.id)||undefined}><KindIcon kind={f.id}/>{f.name}{uncited.includes(f.id)&&<small>未引用</small>}</div>)}
    </div>
    {flow.columns.map(column=><div className="team-col" key={column.id} data-column={column.id}>
      {column.nodes.map(node=>{
        const line=node.awaiting?'等模型恢复':node.state==='live'?seatLine(writing[node.role]??'',40)||'正在读证据…':node.state==='stopped'?stateNames.stopped:node.excerpt
        return <button type="button" key={node.role} data-place={node.role} data-state={node.state} onClick={e=>open(node,e.currentTarget)}>
          <RoleIcon role={node.role}/><strong>{node.label}</strong><em title={stateNames[node.state]}><span className="sr-only">{stateNames[node.state]}</span></em>
          {line&&<small>{line}</small>}
        </button>
      })}
    </div>)}
  </div>
}
