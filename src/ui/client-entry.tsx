import React, { useState } from 'react'
import TradingTerminal from './TradingTerminal'
import { Bull } from './Bull'
import { createTerminalHost } from './client-api'

export const inject = ['slots']
const panelId = 'tradingagents-terminal'
type ClientContext = {
  slots: {
    inject(name: string, activate: () => unknown): unknown
    register(options: {name:string;key?:string;id?:string;label?:()=>string;order?:number}, component: React.ComponentType): unknown
  }
}
function NativePanel() {
  const [host]=useState(createTerminalHost)
  return <TradingTerminal host={host} />
}
const SidebarIcon=()=><Bull size={16}/>
export function apply(ctx: ClientContext) {
  ctx.slots.inject('main', () => ctx.slots.register({name:'main',key:panelId},NativePanel))
  ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
    name:'sidebar.panellist',id:panelId,label:()=> 'TradingAgents-AShare',order:25,
  },SidebarIcon))
}
