import { execFileSync } from 'node:child_process'
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const output = realpathSync(mkdtempSync(join(tmpdir(), 'tradingagents-dsh-pack-')))
const stage = join(output, 'stage')
const manifest = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm'
try {
  for (const file of [...manifest.files, 'LICENSE', 'package.json']) {
    const dest = join(stage, file)
    mkdirSync(dirname(dest), { recursive: true })
    copyFileSync(join(root, file), dest)
  }
  copyFileSync(join(root, 'docs/package-readme.md'), join(stage, 'README.md'))
  const [pack] = JSON.parse(execFileSync(npm, [
    'pack', '--ignore-scripts', '--offline', '--json',
    '--cache', join(output, 'npm-cache'), '--pack-destination', output,
  ], { cwd: stage, encoding: 'utf8' }))
  rmSync(join(output, 'npm-cache'), { recursive: true, force: true })
  console.log(join(output, pack.filename))
} catch (error) {
  rmSync(output, { recursive: true, force: true })
  throw error
} finally {
  rmSync(stage, { recursive: true, force: true })
}
