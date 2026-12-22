import { homedir } from 'node:os'
import { join, resolve } from 'node:path'

/**
 * Where DSH keeps user data, by DSH's own rule (dsh-home-paths): `$DSH_HOME`
 * unless it is blank, else `~/.dsh`. A leading `~` is the user's home.
 */
export function dshHome(env=process.env){
  const set=env?.DSH_HOME
  const chosen=typeof set==='string'&&set.trim()?set:join(homedir(),'.dsh')
  if(chosen==='~')return homedir()
  return resolve(/^~[\\/]/.test(chosen)?join(homedir(),chosen.slice(2)):chosen)
}

/** The plugin's own folder under DSH's home: `data` is DSH's category for records whose loss loses user work. */
export const pluginHome=env=>join(dshHome(env),'data','tradingagents')

const unset=value=>value===undefined||value===null

/**
 * The row as the host uses it. A plugin added from the plugin page has an
 * empty row, so with no `receiptDirectory` the studies, the conversation and
 * the cached data go under DSH's home, and the research agents work in a
 * folder beside them, never inside them. A row that names `receiptDirectory`
 * is an operator's and is used as written, a mistaken value included: nothing
 * is filled in for it.
 */
export function withDefaults(config,{env=process.env}={}){
  const row=config&&typeof config==='object'?config:{}
  if(!unset(row.receiptDirectory))return {config:row,defaulted:[]}
  const home=pluginHome(env)
  const filled={...row,receiptDirectory:join(home,'receipts')}
  const defaulted=['receiptDirectory']
  if(unset(row.workspaceRoot)){
    filled.workspaceRoot=join(home,'workspace')
    defaulted.push('workspaceRoot')
  }
  return {config:filled,defaulted}
}
