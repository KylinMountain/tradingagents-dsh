/** Split the longer side near half the weight, keeping large tiles together. */
export function tiles<T extends {weight:number}>(items:readonly T[],width:number,height:number){
  const result:{item:T;x:number;y:number;w:number;h:number}[]=[]
  function split(group:readonly T[],x:number,y:number,w:number,h:number){
    if(!group.length)return
    if(group.length===1){result.push({item:group[0],x,y,w,h});return}
    const total=group.reduce((n,t)=>n+t.weight,0)
    let n=1,sum=group[0].weight
    while(n<group.length-1&&Math.abs(total/2-sum-group[n].weight)<Math.abs(total/2-sum))sum+=group[n++].weight
    const ratio=sum/total,dx=w>=h?w*ratio:0,dy=w>=h?0:h*ratio
    split(group.slice(0,n),x,y,dx||w,dy||h)
    split(group.slice(n),x+dx,y+dy,w-dx,h-dy)
  }
  split([...items].sort((a,b)=>b.weight-a.weight),0,0,width,height)
  return result
}

/**
 * The weights for a map that shows everything at once: the smallest tiles are
 * raised to `least` of the whole, so each can still be seen and pointed at.
 */
export function raised<T extends {weight:number}>(items:readonly T[],least:number):T[]{
  const floor=items.reduce((n,t)=>n+t.weight,0)*least
  return items.map(t=>t.weight<floor?{...t,weight:floor}:t)
}

/** The page of a map to show: the one that holds the stock picked, however many a page takes at this width, else the one turned to. */
export function mapPage(ids:readonly string[],per:number,page:number,selected?:string):number{
  const at=selected?ids.indexOf(selected):-1
  return at>=0?Math.floor(at/per):Math.min(Math.max(1,Math.ceil(ids.length/per))-1,page)
}
export function heatColor(value:number|undefined,cap:number){
  if(value===undefined||!Number.isFinite(value))return '#697484'
  if(!value)return '#536070'
  const t=Math.sqrt(Math.min(1,Math.abs(value)/cap))
  const from=value>0?[153,95,105]:[73,126,120],to=value>0?[204,18,52]:[0,111,69]
  return 'rgb('+from.map((v,i)=>Math.round(v+(to[i]-v)*t)).join(',')+')'
}
