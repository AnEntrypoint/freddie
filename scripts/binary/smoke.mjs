import { spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { parseArgs } from 'node:util'

const { values: options } = parseArgs({ options: { binary: { type: 'string' }, timeout: { type: 'string', default: '60000' } } })
if (options.binary === undefined) throw new Error('usage: node scripts/binary/smoke.mjs --binary <freddie binary>')
const binary = resolve(options.binary)

const chunk = (delta, finish) => `data: ${JSON.stringify({ id: 'c', object: 'chat.completion.chunk', model: 'stub', choices: [{ index: 0, delta, finish_reason: finish ?? null }] })}\n\n`

function reply(res, { text, toolCalls }) {
  res.writeHead(200, { 'content-type': 'text/event-stream' })
  if (text !== undefined) res.write(chunk({ role: 'assistant', content: text }))
  if (toolCalls === undefined) res.write(chunk({}, 'stop'))
  else {
    res.write(chunk({ tool_calls: toolCalls.map(([name, args], index) => ({ index, id: `call_${name}_${index}`, function: { name, arguments: JSON.stringify(args) } })) }))
    res.write(chunk({}, 'tool_calls'))
  }
  res.end('data: [DONE]\n\n')
}

const failures = []
const check = (label, ok, detail = '') => {
  console.log(`${ok ? 'ok' : 'FAIL'} ${label}${ok ? '' : ` ${detail}`}`)
  if (!ok) failures.push(label)
}

const version = spawnSync(binary, ['--version'], { encoding: 'utf8' })
check('--version prints a version', version.status === 0 && /^\d+\.\d+\.\d+/.test(version.stdout), version.stderr)
const help = spawnSync(binary, ['--help'], { encoding: 'utf8' })
check('--help prints usage', help.status === 0 && help.stdout.includes('Usage: freddie'), help.stderr)

const work = mkdtempSync(join(tmpdir(), 'freddie-smoke-'))
const workspace = join(work, 'workspace')
mkdirSync(workspace)
const target = join(workspace, 'smoke.txt')
const requests = []
let failedOnce = false
const server = createServer((req, res) => {
  let body = ''
  req.on('data', (part) => { body += part })
  req.on('end', () => {
    const request = JSON.parse(body)
    requests.push(request)
    if (!Array.isArray(request.tools)) return reply(res, { text: 'Smoke task' })
    if (!failedOnce) {
      failedOnce = true
      res.writeHead(503, { 'content-type': 'application/json' })
      return res.end('{"error":{"message":"overloaded"}}')
    }
    if (request.messages.some(message => message.role === 'tool')) return reply(res, { text: 'BINARY-DONE' })
    return reply(res, { text: 'writing', toolCalls: [['write', { file_path: target, content: 'written by the binary\n' }]] })
  })
})
await new Promise(resolveListen => server.listen(0, '127.0.0.1', resolveListen))

const started = Date.now()
const child = spawn(binary, ['--profile', 'headless', 'write smoke.txt'], {
  cwd: workspace,
  env: {
    PATH: process.env.PATH,
    HOME: join(work, 'home'),
    USERPROFILE: join(work, 'home'),
    FREDDIE_HOME: join(work, 'freddie-home'),
    FREDDIE_PERMISSION_MODE: 'danger-full-access',
    DEEPSEEK_API_KEY: 'stub',
    DEEPSEEK_BASE_URL: `http://127.0.0.1:${server.address().port}`,
  },
  stdio: ['ignore', 'pipe', 'pipe'],
})
let stdout = ''
let stderr = ''
child.stdout.on('data', (part) => { stdout += part })
child.stderr.on('data', (part) => { stderr += part })
const timer = setTimeout(() => child.kill('SIGKILL'), Number(options.timeout))
const code = await new Promise(resolveExit => child.on('exit', resolveExit))
clearTimeout(timer)
server.close()

check('headless turn exits 0', code === 0, `exit ${code}: ${stderr.slice(0, 400)}`)
check('the turn answer reaches stdout', stdout.includes('BINARY-DONE'), JSON.stringify(stdout))
check('the write tool created the file', existsSync(target) && readFileSync(target, 'utf8') === 'written by the binary\n')
check('the 503 was retried', requests.filter(request => Array.isArray(request.tools)).length >= 3, `${requests.length} requests`)
console.log(`turn took ${Date.now() - started} ms, ${requests.length} model requests`)
rmSync(work, { recursive: true, force: true })
if (failures.length > 0) process.exit(1)
