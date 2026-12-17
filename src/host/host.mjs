import * as domain from '../../bundle/lib/run-products.mjs'
import { mountResearchRoute } from './research-host.mjs'
import { marketDirectoryPort } from './market-directory.mjs'
import { baoStockPort } from './baostock.mjs'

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
  const market=config?.dataDirectoryRoot
    ?marketDirectoryPort({marketSourceDirectory:config.dataDirectoryRoot,marketDirectory:config.marketDirectory,receiptDirectory:config.receiptDirectory})
    :undefined
  ctx.effect(() => mountResearchRoute(ctx,config,domain,baoStockPort(()=>subprocess,config?.baoStockPython),market))
}
