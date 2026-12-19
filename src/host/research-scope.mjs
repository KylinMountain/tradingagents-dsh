export const name='ta-research-scope'
export const inject=['tools']
const read=['team_task_list','team_task_get']
const control=[...read,'ta_research_step']
const conversation=['ta_read_research','ta_enqueue_research','ta_respond']
export function apply(ctx,config={}) {
  const names=config.role==='conversation'?conversation:config.role==='coordinator'?[...control,...(config.delegationTools??[])]:read
  const allowed=new Set(names)
  // rc.2 attaches inherited registrations after preset composition. An
  // allow-list here would reject the preset before it can see those names.
  // Hide research's coordinator tool at composition and deny *every*
  // non-conversation execution with the final native guard below.
  if(config.role==='conversation')ctx.tools.restrict({deny:['ta_research_step']})
  // Native final pre-dispatch guard stays fail-closed for newly mounted tools.
  ctx.tools.guard(execution=>allowed.has(execution.name)?undefined:'Tool is outside the TA research preset')
}
