import { createServer } from 'node:http'
import { spawn } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { BIN } from './harness.js'
import { assertGone, killGroup, reap, track } from './procs.js'

const PLAIN_LOG = "- id: session-persistence-jsonl\n  config:\n    root: !!js freddieHomePath('sessions')\n    compression: none\n"

export async function startWeb({ prepare, respond, fx = false, permissionMode }) {
  const work = mkdtempSync(join(tmpdir(), 'web-witness-'))
  const workspace = join(work, 'workspace')
  mkdirSync(workspace)
  const context = { work, workspace }
  await prepare?.(context)
  const overlay = join(work, 'plain-log.yml')
  writeFileSync(overlay, PLAIN_LOG)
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
  const repoRoot = fileURLToPath(new URL('../../../../', import.meta.url))
  const fxArgs = permissionMode === undefined ? [] : ['--permission-mode', permissionMode]
  const command = fx
    ? [requireFxBin(), ['freddie', '--js-root', repoRoot, ...fxArgs, '--patch', overlay, '--profile', 'web', '--no-open', '--port', '0']]
    : [process.execPath, [BIN, '--patch', overlay, '--profile', 'web', '--no-open', '--port', '0']]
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
  let output = ''
  child.stdout.on('data', (part) => { output += part })
  child.stderr.on('data', (part) => { output += part })
  let base
  for (let waited = 0; waited < 40000 && base === undefined; waited += 200) {
    base = /freddie web: (http:\/\/[^\s]+)/.exec(output)?.[1]
    if (base === undefined) await new Promise(resolve => setTimeout(resolve, 200))
  }
  if (base === undefined) {
    await reap(child, work).catch(() => {})
    model.close()
    rmSync(work, { recursive: true, force: true })
    throw new Error(`the web profile printed no address: ${output.slice(0, 300)}`)
  }
  let rpc = 0
  const call = async (method, payload) => {
    const response = await fetch(`${base}/api/${method}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ type: 'client-request', rpcId: `rpc-${++rpc}`, method, payload }),
    })
    return (await response.json()).result
  }
  const stop = async () => {
    model.close()
    try {
      await reap(child, work)
    } finally {
      rmSync(work, { recursive: true, force: true })
    }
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
  return { base, call, stop, idle, requests, context, output: () => output, assertGone: () => assertGone(child, work), pid: child.pid, kill: () => killGroup(child.pid) }
}

function requireFxBin() {
  const fx = process.env.FX_BIN
  if (!fx) throw new Error('FX_BIN must name the fx binary')
  return fx
}
