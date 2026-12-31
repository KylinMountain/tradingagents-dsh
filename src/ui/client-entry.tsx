import React, { useState } from 'react'
import TradingTerminal from './TradingTerminal'
import { Bull } from './Bull'
import { createTerminalHost } from './client-api'
import { screenAutoNews, wantScreens } from './ScreenAuto'
import { wantWatchlist, watchAutoNews } from './useWatchAuto'

export const inject = ['slots']
const panelId = 'tradingagents-terminal'
type ClientContext = {
  effect?(start: () => () => void): unknown
  get?(name: string): unknown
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
  // The news of what runs after the close may come while another page of DSH is in front; pressing it leads to the page it is of.
  const lead = (want: () => void) => () => {
    try { (ctx.get?.('layout') as {selectPanel?(id: string): void}|undefined)?.selectPanel?.(panelId) } catch { /* the panel stays where it is */ }
    want()
  }
  ctx.effect?.(() => watchAutoNews(lead(wantWatchlist)))
  ctx.effect?.(() => screenAutoNews(lead(wantScreens)))
  ctx.slots.inject('main', () => ctx.slots.register({name:'main',key:panelId},NativePanel))
  ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
    name:'sidebar.panellist',id:panelId,label:()=> 'TradingAgents-AShare',order:25,
  },SidebarIcon))
}
