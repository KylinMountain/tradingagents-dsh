import type {Sponsor} from './data-api.ts'

/** The first character of a name, for the disc beside it: a letter in capitals, anything else as it is. */
export const initialOf=(name:string)=>{
  const first=Array.from(name.trim())[0]??'?'
  return /^[a-z]$/.test(first)?first.toUpperCase():first
}
/** A hue for a name's disc: the same for the same name every time, and spread over the wheel. */
export const hueOf=(name:string)=>{
  let sum=0
  for(const char of name)sum=(sum*31+char.codePointAt(0)!)%3600
  // Names that differ by one character land far apart: a step of the golden angle for each.
  return sum*137%360
}
/**
 * The groups of the list, in the order the page shows them. Those who worked on the code are their
 * pictures alone; gifts of model quota are few and each says whose quota it was, so they are cards;
 * gifts of money are a wall of names.
 * shown is how many a group shows before the rest fold away.
 */
export const thanksGroups=[
  {kind:'code',title:'开发贡献',form:'faces',shown:27},
  {kind:'token',title:'模型额度',form:'cards',shown:6},
  {kind:'money',title:'资金赞助',form:'wall',shown:30},
] as const
export type ThanksGroup=Readonly<{kind:Sponsor['kind'];title:string;form:'faces'|'cards'|'wall';count:number;items:readonly Sponsor[];folded:number}>
/**
 * The list as the page lays it out: one group for each way of supporting that has anyone in it,
 * newest first as the service lists them. A long group folds past its limit, so that it buries
 * neither the codes above it nor the groups below; open names the groups shown in full.
 */
export function thanksLayout(list:readonly Sponsor[],open:ReadonlySet<string>=new Set()):{total:number;groups:readonly ThanksGroup[]}{
  const groups=thanksGroups.flatMap(({kind,title,form,shown})=>{
    const all=list.filter(s=>s.kind===kind), items=open.has(kind)?all:all.slice(0,shown)
    return all.length?[{kind,title,form,count:all.length,items,folded:all.length-items.length}]:[]
  })
  return {total:groups.reduce((n,g)=>n+g.count,0),groups}
}
