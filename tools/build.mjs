import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { composeTradingTeam } from '../src/research/compose.mts'
import { deskAnalystId, tradingRoles } from '../src/research/catalog.mts'
import { join } from 'node:path'

const cwd = fileURLToPath(new URL('..', import.meta.url))
const manifest = JSON.parse(readFileSync(join(cwd, 'package.json'), 'utf8'))
const output = spawnSync(process.env.ESBUILD || 'esbuild', [
  'src/ui/client-entry.tsx', '--bundle', '--format=cjs', '--platform=browser',
  '--target=es2022', '--jsx=automatic', '--external:react', '--external:react/jsx-runtime',
], { cwd, encoding: 'utf8' })
if (output.error) throw output.error
if (output.status !== 0) throw new Error(output.stderr)
mkdirSync(join(cwd, 'bundle/lib'), { recursive: true })
writeFileSync(join(cwd, 'bundle/lib/client.js'),
  'window.__ModuleLoader__.load({id:' + JSON.stringify(manifest.name)
  + ',factory:require=>{const module={exports:{}};const exports=module.exports;\n'
  + output.stdout + '\nreturn module.exports},meta:()=>({})});\n')

// No analyst by desk gets a preset: a study has the one analyst who reads everything,
// and that seat is not of the analyst team.
const teamPatch = composeTradingTeam(tradingRoles, [])
for (const preset of teamPatch[0].insert) {
  const coordinator = preset.id === 'ta-coordinator'
  preset.config.plugins.push({
    id: 'ta-research-scope', name: manifest.name + '/research-scope',
    // The analyst reads the study's evidence on demand; no other seat is shown that tool.
    config: coordinator ? {role:'coordinator',delegationTools:[]} : preset.id === 'ta-' + deskAnalystId ? {role:'seat',evidence:true} : {role:'seat'},
  })
}
teamPatch[0].insert.push({
  id:'ta-conversation',name:'@deepseek-ai/dsh-agent-preset',
  config:{id:'ta-conversation',plugins:[
    {id:'ta-research-scope',name:manifest.name+'/research-scope',config:{role:'conversation'}},
  ]},
})
writeFileSync(join(cwd, 'bundle/lib/cordis.patch.yml'), JSON.stringify([
  { insert: [{id:'tradingagents-terminal', name:manifest.name}] },
  ...teamPatch,
],null,2)+'\n')
const hostDomain = spawnSync(process.env.ESBUILD || 'esbuild', [
  'src/research/run-products.mts', '--bundle', '--format=esm', '--platform=node',
  '--target=node24', '--outfile=bundle/lib/run-products.mjs',
], { cwd, encoding: 'utf8' })
if (hostDomain.error) throw hostDomain.error
if (hostDomain.status !== 0) throw new Error(hostDomain.stderr)
