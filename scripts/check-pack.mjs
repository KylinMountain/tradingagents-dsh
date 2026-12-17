import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {mkdtempSync,readFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'

const dir='integrations/dsh/trading-terminal'
const scratch=mkdtempSync(join(tmpdir(),'ta-pack-check-'))
try {
  const npm=process.platform==='win32'?'npm.cmd':'npm'
  const [pack]=JSON.parse(execFileSync(npm,[
    'pack','--workspace','@tradingagents/dsh-terminal','--ignore-scripts','--offline','--json',
    '--cache',join(scratch,'npm-cache'),'--pack-destination',scratch,
  ],{encoding:'utf8'}))
  const archive=join(scratch,pack.filename)
  const expected=[
    'LICENSE','LUCIDE-LICENSE.txt','PROVENANCE.md','README.md','package.json',
    'host.mjs','research-host.mjs','research-scope.mjs','cordis.patch.yml',
    'lib/client.js','lib/cordis.patch.yml','lib/run-products.mjs',
  ].sort()
  assert.deepEqual(pack.files.map(({path})=>path).sort(),expected,'Unexpected npm package inventory')
  const actual=execFileSync('tar',['-tzf',archive],{encoding:'utf8'}).trim().split('\n').sort()
  assert.deepEqual(actual,expected.map(path=>'package/'+path),'Archive differs from package inventory')
  const manifest=JSON.parse(readFileSync(dir+'/package.json','utf8'))
  for(const entry of [...Object.values(manifest.exports),manifest.dsh.bundle.patch]){
    assert.ok(expected.includes(entry.replace(/^\.\//,'')),'Manifest target not packaged: '+entry)
  }
  for(const {path,size} of pack.files)assert.ok(size>0,'Empty package member: '+path)
  for(const path of ['LICENSE','LUCIDE-LICENSE.txt','PROVENANCE.md']){
    const bytes=execFileSync('tar',['-xOf',archive,'package/'+path])
    assert.deepEqual(bytes,readFileSync(path==='LICENSE'?path:join(dir,path)),'Packaged legal/provenance bytes differ: '+path)
  }
  console.log('Verified package inventory: '+expected.join(', '))
} finally {
  rmSync(scratch,{recursive:true,force:true})
}
