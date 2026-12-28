// The presets of the seats only the full flow has. A preset in the plugin's own
// rows is there for everyone, in DSH's list of presets too, and most owners
// never have that flow. So these are registered while the plugin runs: when the
// installation may use the flow, and again before one of the seats is started.
// DSH keeps none of it: after a restart only what is registered anew is there.

/**
 * `ensure()` registers what DSH does not have, and never rejects: a seat whose
 * preset is missing all the same is refused by DSH when it is started, and the
 * study says so. DSH is asked each time, since its registry can be replaced
 * while this plugin runs and take the registrations with it.
 */
export function createFullFlowSeats(ctx,presets=[]){
  const ids=new Set(presets.map(preset=>preset.id)), held=new Map()
  let pending, closed=false
  async function add(preset){
    const registry=ctx.get?.('agentPresets')
    if(closed||typeof registry?.register!=='function')return
    if(await registry.readDocument(preset.id).then(()=>true,()=>false))return
    const drop=await registry.register(preset)
    if(closed)await drop()
    else held.set(preset.id,drop)
  }
  return {
    has:role=>ids.has('ta-'+role),
    ensure:()=>pending??=Promise.allSettled(presets.map(add)).then(()=>{}).finally(()=>{pending=undefined}),
    /** A seat at work keeps the preset it started with; DSH lets go of it when the seat ends. */
    async dispose(){
      closed=true
      const drops=[...held.values()]
      held.clear()
      await Promise.allSettled(drops.map(drop=>drop()))
    },
  }
}
