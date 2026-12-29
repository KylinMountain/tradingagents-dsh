import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {mkdtempSync,readFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'

const scratch=mkdtempSync(join(tmpdir(),'ta-pack-check-'))
try {
  const npm=process.platform==='win32'?'npm.cmd':'npm'
  const [pack]=JSON.parse(execFileSync(npm,[
    'pack','--ignore-scripts','--offline','--json',
    '--cache',join(scratch,'npm-cache'),'--pack-destination',scratch,
  ],{encoding:'utf8'}))
  const archive=join(scratch,pack.filename)
  const expected=[
    'LICENSE','PROVENANCE.md','README.md','README.en.md','package.json',
    'docs/licenses/APACHE-2.0.txt','docs/licenses/LUCIDE-LICENSE.txt','docs/licenses/OCTICONS-LICENSE.txt','docs/licenses/TradingAgents-AShare.txt',
    'docs/setup.md','docs/research-roles.md','src/host/host.mjs','src/host/allowance.mjs','src/host/research-host.mjs','src/host/license.mjs','src/host/article.mjs','src/host/auto-evidence.mjs','src/host/bar-cache.mjs','src/host/chips.mjs','src/host/cloud.mjs','src/host/defaults.mjs','src/host/full-flow-seats.mjs','src/host/market-days.mjs','src/host/quote.mjs',
    'src/host/research-scope.mjs','src/host/trading-facts.mjs','src/host/usage-ping.mjs','src/host/update-check.mjs','src/host/watchlist.mjs','src/host/conversation.mjs','src/host/conversation-reads.mjs','src/host/conversation-store.mjs','src/host/reply-stream.mjs','src/host/seat-stream.mjs','src/host/research-date.mjs','src/host/earnings.mjs','src/host/watch-auto.mjs','bundle/cordis.patch.yml',
    'bundle/lib/client.js','bundle/lib/cordis.patch.yml','bundle/lib/run-products.mjs',
  ].sort()
  assert.deepEqual(pack.files.map(({path})=>path).sort(),expected,'Unexpected npm package inventory')
  const actual=execFileSync('tar',['-tzf',archive],{encoding:'utf8'}).trim().split('\n').sort()
  assert.deepEqual(actual,expected.map(path=>'package/'+path),'Archive differs from package inventory')
  const manifest=JSON.parse(readFileSync('package.json','utf8'))
  assert.equal(manifest.name,'tradingagents-dsh')
  assert.match(manifest.version,/^\d+\.\d+\.\d+(-[0-9A-Za-z.]+)?$/,'version must be plain semver so tag v<version> matches')
  assert.deepEqual(Object.keys(manifest.exports).sort(),['.','./client','./package.json','./research-scope'])
  assert.equal(manifest.dsh.client.platform,'web')
  assert.equal(Object.hasOwn(manifest,'workspaces'),false)
  for(const entry of [...Object.values(manifest.exports),manifest.dsh.bundle.patch]){
    assert.ok(expected.includes(entry.replace(/^\.\//,'')),'Manifest target not packaged: '+entry)
  }
  for(const {path,size} of pack.files)assert.ok(size>0,'Empty package member: '+path)
  for(const path of ['LICENSE','docs/licenses/APACHE-2.0.txt','docs/licenses/LUCIDE-LICENSE.txt','docs/licenses/OCTICONS-LICENSE.txt','docs/licenses/TradingAgents-AShare.txt','PROVENANCE.md']){
    const bytes=execFileSync('tar',['-xOf',archive,'package/'+path])
    assert.deepEqual(bytes,readFileSync(path),'Packaged legal/provenance bytes differ: '+path)
  }
  console.log('Verified package inventory: '+expected.join(', '))
} finally {
  rmSync(scratch,{recursive:true,force:true})
}
