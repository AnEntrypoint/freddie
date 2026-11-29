import { spawn } from 'node:child_process'
import { rmSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { reply } from './support/harness.js'
import { stragglers } from './support/procs.js'
import { startWeb } from './support/web.js'

const HELPER = fileURLToPath(new URL('./support/leak-helper.js', import.meta.url))
const problems = []
const note = (ok, message) => { if (!ok) problems.push(message) }
const settle = async (marker, timeoutMs = 6000) => {
  for (let waited = 0; waited < timeoutMs; waited += 100) {
    if (stragglers(marker).length === 0) return []
    await new Promise(resolve => setTimeout(resolve, 100))
  }
  return stragglers(marker)
}

const web = await startWeb({ respond: (request, res) => reply(res, { text: request.tools ? 'x' : 'title' }) })
const marker = web.context.work
const alive = stragglers(marker).length
note(alive >= 1, `the server was not visible by its work directory (${alive} processes)`)
let detected = false
try { web.assertGone() } catch { detected = true }
note(detected, 'assertGone did not fail while the server was running')
await web.stop()
let afterStop
try {
  web.assertGone()
  afterStop = 'gone'
} catch (error) {
  afterStop = error.message
}
note(afterStop === 'gone', `after stop: ${afterStop}`)
note(stragglers(marker).length === 0, 'stop left a process behind')

const results = { 'servers visible while running': alive }
for (const mode of ['forget', 'throw', 'signal']) {
  const child = spawn(process.execPath, [HELPER, mode], { stdio: ['ignore', 'pipe', 'pipe'] })
  const exited = new Promise(resolve => child.once('exit', resolve))
  let output = ''
  child.stdout.on('data', (part) => { output += part })
  child.stderr.on('data', (part) => { output += part })
  let work
  for (let waited = 0; waited < 60000 && work === undefined; waited += 100) {
    work = /WORK (\S+)/.exec(output)?.[1]
    if (work === undefined) await new Promise(resolve => setTimeout(resolve, 100))
  }
  if (work === undefined) {
    note(false, `${mode}: the helper never started a server: ${output.slice(0, 160)}`)
    child.kill('SIGKILL')
    continue
  }
  const during = stragglers(work).length
  if (mode === 'signal') child.kill('SIGTERM')
  await exited
  const left = await settle(work)
  if (mode === 'signal') note(during >= 1, 'signal: no server was visible before the helper ended')
  note(left.length === 0, `${mode}: the helper left ${left.map(({ pid }) => pid).join(', ')} running`)
  results[`${mode}: visible, then left behind`] = `${during}, ${left.length}`
  rmSync(work, { recursive: true, force: true })
}
if (problems.length > 0) {
  console.log(`WEB_LEAK_FAILED ${JSON.stringify(problems)}`)
  process.exit(1)
}
console.log(`web-leak: stop, a forgotten stop, a failing test body and a SIGTERM each leave no server behind (${JSON.stringify(results)})`)
process.exit(0)
