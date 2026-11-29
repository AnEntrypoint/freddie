import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { runtimeInstallSpecifier } from '../src/runtime-install.js'

const NODE_INSTALL = '@freddie/freddie-runtime-node/install-node'
const FX_INSTALL = '@freddie/freddie-runtime/install-fx'
const problems = []
const underNode = await runtimeInstallSpecifier()
if (underNode !== NODE_INSTALL) problems.push(`node chose ${underNode}`)
if (process.env.FX_BIN !== undefined) {
  const probe = fileURLToPath(new URL('./support/runtime-choice-probe.mjs', import.meta.url))
  const run = spawnSync(process.env.FX_BIN, ['js', '--permission-mode', 'yolo', probe], { encoding: 'utf8', timeout: 120000 })
  const line = JSON.parse(run.stdout).console.trim().split('\n').at(-1)
  if (line !== FX_INSTALL) problems.push(`fx js chose ${line}, expected ${FX_INSTALL} because fx:host resolves there`)
}
if (problems.length > 0) {
  console.log('RUNTIME_CHOICE_FAILED ' + JSON.stringify(problems))
  process.exit(1)
}
console.log(`runtime-choice: node installs ${NODE_INSTALL}` + (process.env.FX_BIN === undefined ? '' : `; fx js installs ${FX_INSTALL} where fx:host resolves`))
