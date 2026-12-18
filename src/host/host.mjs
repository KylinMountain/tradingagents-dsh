import * as domain from '../../bundle/lib/run-products.mjs'
import { isAbsolute, join } from 'node:path'
import { mountResearchRoute } from './research-host.mjs'
import { baoStockPort } from './baostock.mjs'
import { barCache, baoStockProvider } from './bar-cache.mjs'
import { eastMoneyEvidence, eastMoneyProvider } from './eastmoney.mjs'
import { autoEvidence } from './auto-evidence.mjs'

export const name = 'tradingagents-terminal-host'
export const inject = ['webServer','sessionController','agentTeams','agents','agentDefaultModel','llm','tools','subagents']
export function apply(ctx,config) {
  let subprocess
  if(config?.baoStockPython)ctx.inject(['subprocess'], child=>{
    child.effect(()=>{
      subprocess=child.subprocess
      return ()=>{subprocess=undefined}
    })
  })
  // Daily bars are read on demand and cached next to the private data catalog.
  const base=config?.dataDirectory??(typeof config?.receiptDirectory==='string'&&isAbsolute(config.receiptDirectory)
    ?join(config.receiptDirectory,'data'):undefined)
  // Eastmoney needs nothing installed. BaoStock is opt-in: barSource 'baostock'
  // plus a private Python with the SDK.
  const provider=config?.barSource==='baostock'
    ?baoStockProvider(baoStockPort(()=>subprocess,config?.baoStockPython))
    :eastMoneyProvider()
  const bars=typeof base==='string'&&isAbsolute(base)
    ?barCache({directory:join(base,'bars'),provider})
    :undefined
  // Results, announcements and news are gathered when a study starts, unless
  // a packet for that symbol and date was imported. Set autoEvidence false to
  // require imported packets.
  const evidence=config?.autoEvidence!==false&&typeof base==='string'&&isAbsolute(base)
    ?autoEvidence({directory:base,source:eastMoneyEvidence()}):undefined
  ctx.effect(() => mountResearchRoute(ctx,config,domain,bars,evidence))
}
