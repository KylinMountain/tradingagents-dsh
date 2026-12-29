// The model a study runs on and how much its seats think: what DSH offers, and what the owner chose of it.
const named=v=>typeof v==='string'&&v.length>0&&v.length<=200&&!/[\u0000-\u001f\u007f]/.test(v)
export const validRoute=v=>v!==null&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join()==='model,provider'&&named(v.provider)&&named(v.model)
export const validEffort=v=>typeof v==='string'&&/^[a-z][a-z0-9_-]{0,31}$/i.test(v)
export const sameRoute=(a,b)=>!!a&&!!b&&a.provider===b.provider&&a.model===b.model

/** Whether DSH can route to a model: its provider is registered and lists it. A catalog that cannot be read is a no. */
export async function routable(ctx,route){
  if(typeof route?.provider!=='string'||typeof route.model!=='string')return false
  if(!ctx.llm.listProviders().some(provider=>provider.id===route.provider))return false
  try{return (await ctx.llm.listModels(route.provider)).some(model=>model?.id===route.model)}
  catch{return false}
}
/** The reasoning levels DSH offers for a model, least first, and the one it uses when none is asked for. None when DSH knows of none. */
export async function effortsOf(ctx,route){
  if(!route?.provider||!route.model||typeof ctx.llm?.resolveModelInfo!=='function')return {ids:[]}
  let offered
  try{offered=(await ctx.llm.resolveModelInfo(route.provider,route.model))?.reasoning}catch{/* none known */}
  return {ids:(offered?.efforts??[]).map(e=>e?.id).filter(validEffort),usual:offered?.defaultEffort}
}

const scale=['off','minimal','low','medium','high','xhigh','max']
/**
 * The level of a model that stands for the one the owner chose, which may have been chosen on another model: the same one,
 * else the next below it that the model has, else its lowest. Nothing when the model has none, or the level is not on the scale.
 */
export function levelFor(ids,wanted){
  if(ids.includes(wanted))return wanted
  const at=scale.indexOf(wanted), known=scale.filter(id=>ids.includes(id))
  return at<0?undefined:known.findLast(id=>scale.indexOf(id)<at)??known[0]
}

const within=(work,ms)=>{
  let timer
  return Promise.race([work,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Too slow')),ms)})]).finally(()=>clearTimeout(timer))
}
/**
 * What the settings page shows of the choice. pinned: the operator fixed the model, and there is none to choose.
 * @returns view: {current, chosen, missing?, pinned?, unread? (its levels), providers, efforts, effort, seats}; offers: whether a model may be chosen.
 */
export function studyModels(ctx,{pinned=false,patience=4_000}={}){
  const dsh=()=>{
    try{
      const {provider,model}=ctx.agentDefaultModel?.currentSelection()??{}
      return named(provider)&&named(model)?{provider,model}:null
    }catch{return null}
  }
  async function catalog(){
    let providers
    try{providers=ctx.llm.listProviders()}catch{return []}
    // One provider that is slow or fails leaves the others to choose from.
    return Promise.all(providers.map(async({id,name})=>{
      const shown={id,name:named(name)?name:id}
      try{
        const models=await within(ctx.llm.listModels(id),patience)
        return {...shown,models:models.filter(m=>named(m?.id)).map(m=>({id:m.id,name:named(m.name)?m.name:m.id}))}
      }catch{return {...shown,models:[],unread:true}}
    }))
  }
  return {
    pinned,
    offers:async route=>!pinned&&within(routable(ctx,route),patience).catch(()=>false),
    efforts:async chosen=>(await within(effortsOf(ctx,(pinned?undefined:chosen)??dsh()),patience).catch(()=>({ids:[]}))).ids,
    async view({model:stored,efforts}={}){
      const chosen=pinned?undefined:stored, current=dsh()
      const [providers,{ids,unread}]=await Promise.all([catalog(),within(effortsOf(ctx,chosen??current),patience).catch(()=>({ids:[],unread:true}))])
      const from=chosen&&providers.find(p=>p.id===chosen.provider)
      return {current,chosen:chosen??null,
        ...(chosen&&!from?.unread&&!from?.models.some(m=>m.id===chosen.model)?{missing:true}:{}),
        ...(pinned?{pinned:true}:{}),...(unread?{unread:true}:{}),
        providers:providers.filter(p=>p.models.length).map(({id,name,models})=>({id,name,models})),
        // As this model has them: what is shown is what will be asked of it.
        efforts:ids,effort:levelFor(ids,efforts?.all)??'auto',
        seats:Object.fromEntries(Object.entries(efforts?.seats??{}).map(([role,level])=>[role,levelFor(ids,level)]).filter(([,level])=>level))}
    },
  }
}
