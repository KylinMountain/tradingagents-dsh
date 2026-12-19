type ScrollPosition = Readonly<{
  scrollTop:number
  scrollHeight:number
  clientHeight:number
}>

export function scrollPosition(node:ScrollPosition):ScrollPosition {
  const {scrollTop,scrollHeight,clientHeight}=node
  return {scrollTop,scrollHeight,clientHeight}
}

/** A queued scroll notification can arrive after new content changed the bounds. */
export function followAfterScroll(following:boolean,before:ScrollPosition|null,after:ScrollPosition):boolean {
  if(!before||!after.clientHeight||before.scrollHeight!==after.scrollHeight||before.clientHeight!==after.clientHeight||
    Math.abs(before.scrollTop-after.scrollTop)<=1)return following
  return after.scrollHeight-after.clientHeight-after.scrollTop<48
}
