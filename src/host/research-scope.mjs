export const name='ta-research-scope'
export const inject=['tools']
const read=['team_task_list','team_task_get']
const control=[...read,'ta_research_step']
const conversation=['ta_read_research','ta_read_market','ta_read_boards','ta_read_news','ta_read_intraday','ta_read_stock','ta_read_watchlist','ta_screen_fields','ta_screen_stocks','ta_read_trades','ta_add_trade','ta_enqueue_research','ta_respond',
  // Mounted only for an installation whose licence carries the book; named here so that nothing but the conversation may call it.
  'ta_read_book']
// Reads a study's own evidence for the seat that is at work on it. Only a seat whose preset says so may call it.
const evidence='ta_evidence'
// What DSH mounts on every child and the guard refuses. A model that sees one tries it, to count its
// characters for one, and ends its turn on the call with nothing handed in.
const general=['cua_run_code','team_task_create','team_task_update']
export function apply(ctx,config={}) {
  const seat=config.role!=='conversation'&&config.role!=='coordinator'
  const names=config.role==='conversation'?conversation:config.role==='coordinator'?[...control,...(config.delegationTools??[])]
    :config.evidence===true?[...read,evidence]:read
  const allowed=new Set(names)
  // rc.2 attaches inherited registrations after preset composition. An
  // allow-list here would reject the preset before it can see those names.
  // Hide research's coordinator tool at composition and deny *every*
  // non-conversation execution with the final native guard below.
  if(config.role==='conversation')ctx.tools.restrict({deny:['ta_research_step',evidence]})
  // A seat is not shown the tools of the conversation and the coordinator, nor the evidence tool
  // unless it reads on demand: a tool it cannot call is only something to try. A deny-list may
  // name tools that are not mounted yet.
  else if(seat)ctx.tools.restrict({deny:['ta_research_step',...conversation,...general,...(config.evidence===true?[]:[evidence])]})
  else ctx.tools.restrict({deny:[evidence]})
  // Native final pre-dispatch guard stays fail-closed for newly mounted tools.
  ctx.tools.guard(execution=>allowed.has(execution.name)?undefined:'Tool is outside the TA research preset')
}
