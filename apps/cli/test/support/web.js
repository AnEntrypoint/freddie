import { createServer } from 'node:http'
import { spawn } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { BIN } from './harness.js'
import { assertGone, killGroup, reap, track } from './procs.js'

const PLAIN_LOG = "- id: session-persistence-jsonl\n  config:\n    root: !!js freddieHomePath('sessions')\n    compression: none\n"

export async function startWeb({ prepare, respond, overlays = [] }) {
  const work = mkdtempSync(join(tmpdir(), 'web-witness-'))
  const workspace = join(work, 'workspace')
  mkdirSync(workspace)
  const context = { work, workspace }
  await prepare?.(context)
  const patches = [PLAIN_LOG, ...overlays].map((text, index) => {
    const file = join(work, `overlay-${index}.yml`)
    writeFileSync(file, text)
    return file
  })
  const requests = []
  const model = createServer((req, res) => {
    let body = ''
    req.on('data', (part) => { body += part })
    req.on('end', () => {
      const parsed = JSON.parse(body)
      requests.push(parsed)
      respond(parsed, res, requests.length - 1, context)
    })
  })
  await new Promise(resolve => model.listen(0, '127.0.0.1', resolve))
  const command = [process.execPath, [BIN, ...patches.flatMap(file => ['--patch', file]), '--profile', 'web', '--no-open', '--port', '0']]
  let output = ''
  const launch = async () => {
    const child = spawn(command[0], command[1], {
      cwd: workspace,
      env: {
        PATH: '/usr/local/bin:/usr/bin:/bin',
        LANG: 'C.UTF-8',
        HOME: join(work, 'home-dir'),
        FREDDIE_HOME: join(work, 'home'),
        DEEPSEEK_API_KEY: 'fake',
        DEEPSEEK_BASE_URL: `http://127.0.0.1:${model.address().port}`,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
      detached: true,
    })
    track(child)
    output = ''
    child.stdout.on('data', (part) => { output += part })
    child.stderr.on('data', (part) => { output += part })
    let address
    for (let waited = 0; waited < 40000 && address === undefined; waited += 200) {
      address = /freddie web: (http:\/\/[^\s]+)/.exec(output)?.[1]
      if (address === undefined) await new Promise(resolve => setTimeout(resolve, 200))
    }
    if (address === undefined) {
      await reap(child, work).catch(() => {})
      model.close()
      rmSync(work, { recursive: true, force: true })
      throw new Error(`the web profile printed no address: ${output.slice(0, 300)}`)
    }
    return { child, address }
  }
  let running = await launch()
  let rpc = 0
  const call = async (method, payload) => {
    const response = await fetch(`${running.address}/api/${method}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ type: 'client-request', rpcId: `rpc-${++rpc}`, method, payload }),
    })
    return (await response.json()).result
  }
  const stop = async () => {
    model.close()
    try {
      await reap(running.child, work)
    } finally {
      rmSync(work, { recursive: true, force: true })
    }
  }
  const restart = async () => {
    await reap(running.child, work)
    running = await launch()
  }
  const idle = async (sessionId, timeoutMs = 60000) => {
    for (let waited = 0; waited < timeoutMs; waited += 200) {
      const listed = await call('session.list', {})
      const item = listed.value.items.find(entry => entry.sessionId === sessionId)
      if (item !== undefined && item.running === false && item.blank === false) return item
      await new Promise(resolve => setTimeout(resolve, 200))
    }
    throw new Error('the session never went idle')
  }
  return {
    get base() { return running.address },
    call,
    stop,
    restart,
    idle,
    requests,
    context,
    output: () => output,
    assertGone: () => assertGone(running.child, work),
    get pid() { return running.child.pid },
    kill: () => killGroup(running.child.pid),
  }
}
