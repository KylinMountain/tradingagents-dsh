import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {readFileSync,rmSync} from 'node:fs'
import {dirname} from 'node:path'

const archive=execFileSync(process.execPath,['tools/pack.mjs'],{encoding:'utf8'}).trim()
try {
  const expected=[
    'LICENSE','PROVENANCE.md','README.md','package.json','docs/licenses/LUCIDE-LICENSE.txt',
    'docs/setup.md','docs/research-roles.md','src/host/host.mjs','src/host/research-host.mjs',
    'src/host/research-scope.mjs','bundle/cordis.patch.yml',
    'bundle/lib/client.js','bundle/lib/cordis.patch.yml','bundle/lib/run-products.mjs',
  ].sort()
  const actual=execFileSync('tar',['-tzf',archive],{encoding:'utf8'}).trim().split('\n').sort()
  assert.deepEqual(actual,expected.map(path=>'package/'+path),'Archive differs from package inventory')
  const manifest=JSON.parse(readFileSync('package.json','utf8'))
  assert.equal(manifest.name,'@tradingagents/dsh-terminal')
  assert.equal(manifest.version,'0.1.0')
  assert.deepEqual(Object.keys(manifest.exports).sort(),['.','./client','./package.json','./research-scope'])
  assert.equal(manifest.dsh.client.platform,'web')
  const lockRoot=JSON.parse(readFileSync('package-lock.json','utf8')).packages['']
  const packedManifest=JSON.parse(execFileSync('tar',['-xOf',archive,'package/package.json'],{encoding:'utf8'}))
  // Match the supported host runtime range, not this repo's CI/toolchain pin.
  assert.equal(manifest.engines.node,'^24.22.3 || >=26.13.1')
  assert.deepEqual(packedManifest.engines,manifest.engines)
  assert.deepEqual(lockRoot.engines,manifest.engines)
  assert.equal(readFileSync('.node-version','utf8').trim(),'24')
  assert.equal(Object.hasOwn(manifest,'workspaces'),false)
  for(const entry of [...Object.values(manifest.exports),manifest.dsh.bundle.patch]){
    assert.ok(expected.includes(entry.replace(/^\.\//,'')),'Manifest target not packaged: '+entry)
  }
  for(const path of expected)assert.ok(execFileSync('tar',['-xOf',archive,'package/'+path]).length>0,'Empty package member: '+path)
  const packagedReadme=execFileSync('tar',['-xOf',archive,'package/README.md'],{encoding:'utf8'})
  assert.equal(packagedReadme,readFileSync('docs/package-readme.md','utf8'))
  assert.match(packagedReadme,/https:\/\/github\.com\/KylinMountain\/tradingagents-dsh\/blob\/[a-f0-9]{40}\/docs\/images\/dsh-web-demo\.gif/)
  assert.doesNotMatch(packagedReadme,/!\[/)
  for(const path of ['LICENSE','docs/licenses/LUCIDE-LICENSE.txt','PROVENANCE.md']){
    const bytes=execFileSync('tar',['-xOf',archive,'package/'+path])
    assert.deepEqual(bytes,readFileSync(path),'Packaged legal/provenance bytes differ: '+path)
  }
  console.log('Verified package inventory: '+expected.join(', '))
} finally {
  rmSync(dirname(archive),{recursive:true,force:true})
}
