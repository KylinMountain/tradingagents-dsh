import * as domain from '../../bundle/lib/run-products.mjs'
import { isAbsolute, join } from 'node:path'
import { mountResearchRoute } from './research-host.mjs'
import { barCache } from './bar-cache.mjs'
import { autoEvidence } from './auto-evidence.mjs'
import { cloudBarProvider, cloudClient, cloudEvidence, cloudUrl } from './cloud.mjs'

export const name = 'tradingagents-terminal-host'
export const inject = ['webServer','sessionController','agentTeams','agents','agentDefaultModel','llm','tools','subagents']
export function apply(ctx,config) {
  // Daily bars are read on demand and cached next to the private data catalog.
  const base=config?.dataDirectory??(typeof config?.receiptDirectory==='string'&&isAbsolute(config.receiptDirectory)
    ?join(config.receiptDirectory,'data'):undefined)
  const usable=typeof base==='string'&&isAbsolute(base)
  // The TradingAgents cloud is the only data source. Nothing is installed or
  // configured by the user; a key only raises the free quota.
  const key=typeof config?.cloudKey==='string'&&config.cloudKey.trim()?config.cloudKey.trim():undefined
  const cloud=cloudClient({url:cloudUrl(config),key,directory:usable?base:undefined})
  const bars=usable?barCache({directory:join(base,'bars'),provider:cloudBarProvider(cloud)}):undefined
  // Results, announcements and news are gathered when a study starts, unless
  // a packet for that symbol and date was imported. Set autoEvidence false to
  // require imported packets.
  const evidence=config?.autoEvidence!==false&&usable?autoEvidence({directory:base,source:cloudEvidence(cloud)}):undefined
  ctx.effect(() => mountResearchRoute(ctx,config,domain,bars,evidence,cloud))
}
