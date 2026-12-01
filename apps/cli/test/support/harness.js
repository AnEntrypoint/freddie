import { createServer } from 'node:http'
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { killGroup, reap, track } from './procs.js'

export const BIN = fileURLToPath(new URL('../../src/bin.js', import.meta.url))
const REPO_ROOT = fileURLToPath(new URL('../../../../', import.meta.url))

function requireFxBinary() {
  const fx = process.env.FX_BIN
  if (!fx) throw new Error('FX_BIN must name the fx binary')
  return fx
}

const chunk = (delta, finish) => `data: ${JSON.stringify({ id: 'c', object: 'chat.completion.chunk', model: 'fake', choices: [{ index: 0, delta, finish_reason: finish ?? null }] })}\n\n`

let callCounter = 0

export function reply(res, { text, toolCalls }) {
  res.writeHead(200, { 'content-type': 'text/event-stream' })
  if (text !== undefined) res.write(chunk({ role: 'assistant', content: text }))
  if (toolCalls !== undefined) {
    callCounter++
    res.write(chunk({ tool_calls: toolCalls.map(([name, args], index) => ({ index, id: `call_${name}_${index}${callCounter > 1 ? `_${callCounter}` : ''}`, function: { name, arguments: JSON.stringify(args) } })) }))
    res.write(chunk({}, 'tool_calls'))
  } else {
    res.write(chunk({}, 'stop'))
  }
  res.end('data: [DONE]\n\n')
}

const PLAIN_LOG = "- id: session-persistence-jsonl\n  config:\n    root: !!js freddieHomePath('sessions')\n    compression: none\n"

export async function runCli({ args, overlays = [], prepare, respond, input, stdin, timeoutMs = 150000, fx = false, permissionMode }) {
  const work = mkdtempSync(join(tmpdir(), 'cli-witness-'))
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
  const server = createServer((req, res) => {
    let body = ''
    req.on('data', (part) => { body += part })
    req.on('end', () => {
      const parsed = JSON.parse(body)
      requests.push(parsed)
      respond(parsed, res, requests.length - 1, context)
    })
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const home = join(work, 'home')
  const patchArgs = patches.flatMap(file => ['--patch', file])
  const command = fx
    ? [requireFxBinary(), ['freddie', '--js-root', REPO_ROOT, ...permissionMode === undefined ? [] : ['--permission-mode', permissionMode], ...patchArgs, ...args(context)]]
    : [process.execPath, [BIN, ...patchArgs, ...args(context)]]
  const child = spawn(command[0], command[1], {
    cwd: workspace,
    env: { PATH: '/usr/local/bin:/usr/bin:/bin', LANG: 'C.UTF-8', HOME: join(work, 'home-dir'), FREDDIE_HOME: home, DEEPSEEK_API_KEY: 'fake', DEEPSEEK_BASE_URL: `http://127.0.0.1:${server.address().port}`, ...input?.(context) },
    stdio: [stdin === undefined ? 'ignore' : 'pipe', 'pipe', 'pipe'],
    detached: true,
  })
  track(child)
  let stdout = ''
  let stderr = ''
  child.stdout.on('data', (part) => { stdout += part })
  child.stderr.on('data', (part) => { stderr += part })
  stdin?.(child.stdin, () => stdout)
  const timer = setTimeout(() => killGroup(child.pid), timeoutMs)
  const code = await new Promise(resolve => child.on('exit', resolve))
  clearTimeout(timer)
  server.close()
  await reap(child, work)
  const find = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap(entry => (entry.isDirectory() ? find(join(dir, entry.name)) : entry.name === 'session.jsonl' ? [join(dir, entry.name)] : []))
  const logs = existsSync(join(home, 'sessions')) ? find(join(home, 'sessions')) : []
  const sessions = logs.map(file => readFileSync(file, 'utf8').trim().split('\n').map(line => JSON.parse(line)))
  const result = { code, stdout, stderr, requests, sessions, context, normalize: text => String(text).replaceAll(workspace, 'WORKSPACE').replaceAll(work, 'WORK') }
  result.cleanup = () => rmSync(work, { recursive: true, force: true })
  return result
}

export function collapse(events, drop = () => false) {
  const sequence = []
  for (const event of events) {
    if (drop(event)) continue
    if (sequence.at(-1)?.type === event.type) sequence.at(-1).count++
    else sequence.push({ type: event.type, count: 1 })
  }
  return sequence
}

export function check(name, fixtureUrl, observed, { code, stderr }) {
  const writing = process.argv.includes('--write')
  if (writing) {
    writeFileSync(fixtureUrl, JSON.stringify(observed, null, 1) + '\n')
    console.log(`${name}: recorded`)
    return
  }
  const recorded = JSON.parse(readFileSync(fixtureUrl, 'utf8'))
  const problems = Object.keys({ ...observed, ...recorded }).filter(key => JSON.stringify(observed[key]) !== JSON.stringify(recorded[key]))
  if (code !== 0 && code !== null) problems.unshift(`exit code ${code}: ${stderr.slice(0, 160)}`)
  if (problems.length > 0) {
    console.log(`${name.toUpperCase()}_FAILED ${JSON.stringify(problems)} observed ${JSON.stringify(observed).slice(0, 500)}`)
    process.exit(1)
  }
  console.log(`${name}: matches the recorded behaviour`)
}
