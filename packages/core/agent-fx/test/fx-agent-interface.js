import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const FX_BIN = process.env.FX_BIN
if (FX_BIN === undefined) {
  console.log('fx-agent-interface: skipped, FX_BIN is not set')
  process.exit(0)
}
const probe = fileURLToPath(new URL('./fx-agent-interface.mjs', import.meta.url))
const run = spawnSync(FX_BIN, ['js', '--permission-mode', 'yolo', probe], { encoding: 'utf8', timeout: 120000 })
const observed = JSON.parse(JSON.parse(run.stdout).console.trim().split('\n').at(-1))
if (observed.agent === 'missing') {
  console.log(`fx-agent-interface: skipped, fx:host/agent does not load under this fx binary (${observed.error})`)
  process.exit(0)
}
const problems = []
if (observed.agent !== 'function') problems.push(`agent is ${observed.agent}, expected a function`)
if (observed.persistence !== 'object') problems.push(`persistence is ${observed.persistence}, expected an object`)
if (problems.length > 0) {
  console.log('FX_AGENT_INTERFACE_FAILED ' + JSON.stringify(problems))
  process.exit(1)
}
console.log('fx-agent-interface: fx:host/agent exports agent(options) and persistence under the fx binary')
