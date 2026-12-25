import {useEffect,useState} from 'react'

export type Spot={trade_time:string;ts_code:string;name:string;price:number;pct_chg:number;open:number;high:number;low:number;volume:number;amount_yi:number}
export type Breadth={trade_time:string;count:number;advances:number;declines:number;flat:number;median_pct:number;up_pct:number;amount_yi:number;limit_up?:number;limit_down?:number}
export type SectorSpot={trade_time:string;board:string;board_kind:string;median_pct:number;count:number;up_pct:number;amount_yi?:number}
type Rows={indices:Spot;market:Breadth;boards:SectorSpot;members:Spot;watch:Spot}
export const shanghaiDay=()=>new Date(Date.now()+28800000).toISOString().slice(0,10)
export const spotLabel=(stamp:string)=>stamp.slice(5,10)+' '+stamp.slice(11,19)+(stamp.slice(11,16)>='15:00'?' 收盘快照':' 盘中')

// Change the key before exposing a different board's rows. A failed poll
// removes the overlay immediately, leaving the closed series untouched.
export function useSpot<K extends keyof Rows>(scope:K,arg='',enabled=true):Rows[K][]{
  type Row=Rows[K]
  const key=scope+':'+arg
  const [state,set]=useState<{key:string;rows:Row[]}>()
  useEffect(()=>{
    if(!enabled)return
    const c=new AbortController()
    let busy=false
    const poll=async()=>{
      if(busy||document.hidden)return
      const local=new Date(Date.now()+28800000),m=local.getUTCHours()*60+local.getUTCMinutes()
      if(m<570||m>=960||[0,6].includes(local.getUTCDay())){set(old=>old?.rows.length?undefined:old);return}
      busy=true
      let rows:Row[]=[]
      try{
        const params=new URLSearchParams({spot:scope,...(arg?{arg}:{})})
        const res=await fetch('/api/tradingagents/data?'+params,{cache:'no-store',credentials:'same-origin',
          signal:AbortSignal.any([c.signal,AbortSignal.timeout(18000)])})
        const result=res.ok?await res.json():null
        if(result?.ok===true&&Array.isArray(result.rows))rows=result.rows.filter((r:Row)=>typeof r?.trade_time==='string'&&r.trade_time.slice(0,10)===shanghaiDay())
      }catch{/* Optional display data. */}
      finally{busy=false;if(!c.signal.aborted)set({key,rows})}
    }
    void poll()
    const timer=setInterval(poll,scope==='indices'?10000:scope==='watch'?15000:60000)
    document.addEventListener('visibilitychange',poll)
    return ()=>{clearInterval(timer);c.abort();document.removeEventListener('visibilitychange',poll)}
  },[scope,key,arg,enabled])
  return enabled&&state?.key===key?state.rows:[]
}
