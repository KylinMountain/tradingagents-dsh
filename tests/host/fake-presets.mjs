import { composeDefaultInstall, fullFlowPresets } from '../../src/research/compose.mts'
import { tradingRoles } from '../../src/research/catalog.mts'

export const defaultPresets=composeDefaultInstall(tradingRoles)[0].insert.map(row=>row.id)
export const extraPresets=fullFlowPresets.map(preset=>preset.id)

/** DSH's registry of presets as far as the plugin uses it, holding the rows of a default install. */
export function fakePresets(rows=defaultPresets){
  const known=new Map(rows.map(id=>[id,{id}]))
  return {
    known,ids:()=>[...known.keys()],
    async readDocument(id){if(!known.has(id))throw Error('Unknown agent preset: '+id);return {agentPreset:id}},
    async register(preset){
      if(known.has(preset.id))throw Error('Duplicate agent preset: '+preset.id)
      known.set(preset.id,preset)
      return async()=>{if(known.get(preset.id)===preset)known.delete(preset.id)}
    },
  }
}
