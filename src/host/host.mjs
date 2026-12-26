import * as domain from '../../bundle/lib/run-products.mjs'
import { mkdirSync } from 'node:fs'
import { isAbsolute, join } from 'node:path'
import { mountResearchRoute } from './research-host.mjs'
import { barCache } from './bar-cache.mjs'
import { autoEvidence } from './auto-evidence.mjs'
import { cloudBarProvider, cloudClient, cloudEvidence, cloudUrl } from './cloud.mjs'
import { withDefaults } from './defaults.mjs'
import { createLicense, holdLicense, licenseSecret } from './license.mjs'
import { dailyPing, statsAllowed } from './usage-ping.mjs'
import { createUpdateCheck, updateAllowed, watchUpdates } from './update-check.mjs'

export const name = 'tradingagents-terminal-host'
export const inject = ['webServer','sessionController','agentTeams','agents','agentDefaultModel','llm','tools','subagents']
export function apply(ctx,given) {
  // A row with no receiptDirectory (a plugin just added from the plugin page)
  // keeps its studies under DSH's home; an operator's row is used as written.
  const {config,defaulted}=withDefaults(given)
  if(defaulted.includes('workspaceRoot')){
    // A session cannot open in a folder that is not there. If it cannot be
    // made, the agents work where DSH puts a new session, as with no setting.
    try{mkdirSync(config.workspaceRoot,{recursive:true,mode:0o700})}catch{delete config.workspaceRoot}
  }
  // Daily bars are read on demand and cached next to the private data catalog.
  const base=config?.dataDirectory??(typeof config?.receiptDirectory==='string'&&isAbsolute(config.receiptDirectory)
    ?join(config.receiptDirectory,'data'):undefined)
  const usable=typeof base==='string'&&isAbsolute(base)
  // TradingAgents-AShare Cloud is the only data source. Nothing is installed or
  // configured by the user; a key only raises the free quota.
  const key=typeof config?.cloudKey==='string'&&config.cloudKey.trim()?config.cloudKey.trim():undefined
  const cloud=cloudClient({url:cloudUrl(config),key,directory:usable?base:undefined,statsAllowed:statsAllowed(config)})
  // A licence in the environment is presented to the service; what it grants is kept beside the row, never on it.
  const license=createLicense({cloud,secret:licenseSecret(config)})
  holdLicense(config,license)
  if(license.present)void license.check(AbortSignal.timeout(20_000))
  const bars=usable?barCache({directory:join(base,'bars'),provider:cloudBarProvider(cloud)}):undefined
  // Results, announcements and news are gathered when a study starts, unless
  // a packet for that symbol and date was imported. Set autoEvidence false to
  // require imported packets.
  const evidence=config?.autoEvidence!==false&&usable?autoEvidence({directory:base,source:cloudEvidence(cloud)}):undefined
  // Whether a newer version is published is asked of an npm registry, never of
  // the data service. Set updateCheck false to ask nothing.
  const update=createUpdateCheck({enabled:updateAllowed(config)})
  ctx.effect(() => mountResearchRoute(ctx,config,domain,bars,evidence,cloud,update))
  ctx.effect(() => dailyPing(cloud))
  if(update.enabled)ctx.effect(() => watchUpdates(update))
}
