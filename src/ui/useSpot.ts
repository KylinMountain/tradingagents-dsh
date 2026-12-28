import {useEffect,useState} from 'react'

export type Spot={trade_time:string;ts_code:string;name:string;price:number;pct_chg:number;open:number;high:number;low:number;volume:number;amount_yi:number}
export type Breadth={trade_time:string;count:number;advances:number;declines:number;flat:number;median_pct:number;up_pct:number;amount_yi:number;limit_up?:number;limit_down?:number}
export type SectorSpot={trade_time:string;board:string;board_kind:string;median_pct:number;count:number;up_pct:number;amount_yi?:number}
type Rows={indices:Spot;market:Breadth;boards:SectorSpot;members:Spot;watch:Spot}
export const shanghaiDay=()=>new Date(Date.now()+28800000).toISOString().slice(0,10)
export const spotLabel=(stamp:string)=>stamp.slice(5,10)+' '+stamp.slice(11,19)+(stamp.slice(11,16)>='15:00'?' 收盘快照':' 盘中')

// Two parts of a page that show the same rows (the strip above every page and
// the market page) ask once between them: a read younger than this is shared.
const sharedFor=4000
/** Named stocks the day's allowance left out of an answer, and whether signing in would show more of them. */
export type LeftOut={count:number;signIn:boolean}
type Read={rows:unknown[];left?:LeftOut}
const reads=new Map<string,{at:number;got:Promise<Read>}>()
function read(key:string,params:URLSearchParams):Promise<Read>{
  const held=reads.get(key)
  if(held&&Date.now()-held.at<sharedFor)return held.got
  const got=fetch('/api/tradingagents/data?'+params,{cache:'no-store',credentials:'same-origin',signal:AbortSignal.timeout(18000)})
    .then(async res=>{const result=res.ok?await res.json():null;if(result?.ok!==true||!Array.isArray(result.rows))return {rows:[]}
      const count=result.left?.count
      return {rows:result.rows as unknown[],...(Number.isSafeInteger(count)&&count>0?{left:{count,signIn:result.left.signIn===true}}:{})}})
  reads.set(key,{at:Date.now(),got})
  return got
}

const none={rows:[]}
// Change the key before exposing a different board's rows. A failed poll
// removes the overlay immediately, leaving the closed series untouched.
export function useSpot<K extends keyof Rows>(scope:K,arg='',enabled=true):Rows[K][]{return useSpotView(scope,arg,enabled).rows}
export function useSpotView<K extends keyof Rows>(scope:K,arg='',enabled=true):{rows:Rows[K][];left?:LeftOut}{
  type Row=Rows[K]
  const key=scope+':'+arg
  const [state,set]=useState<{key:string;rows:Row[];left?:LeftOut}>()
  useEffect(()=>{
    if(!enabled)return
    const c=new AbortController()
    let busy=false
    const poll=async()=>{
      if(busy||document.hidden)return
      const local=new Date(Date.now()+28800000),m=local.getUTCHours()*60+local.getUTCMinutes()
      if(m<570||m>=960||[0,6].includes(local.getUTCDay())){set(old=>old?.rows.length||old?.left?undefined:old);return}
      busy=true
      let rows:Row[]=[],left:LeftOut|undefined
      try{
        const got=await read(key,new URLSearchParams({spot:scope,...(arg?{arg}:{})}))
        left=got.left
        rows=(got.rows as Row[])
          .filter(r=>typeof r?.trade_time==='string'&&r.trade_time.slice(0,10)===shanghaiDay())
      }catch{/* Optional display data. */}
      finally{busy=false;if(!c.signal.aborted)set({key,rows,...(left?{left}:{})})}
    }
    void poll()
    const timer=setInterval(poll,scope==='indices'?10000:scope==='watch'?15000:60000)
    document.addEventListener('visibilitychange',poll)
    return ()=>{clearInterval(timer);c.abort();document.removeEventListener('visibilitychange',poll)}
  },[scope,key,arg,enabled])
  return enabled&&state?.key===key?state:none
}
