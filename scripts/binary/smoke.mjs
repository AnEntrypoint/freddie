import { spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs'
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
const modelUrl = `http://127.0.0.1:${server.address().port}`

const started = Date.now()
const run = args => spawn(binary, args, {
  cwd: workspace,
  env: {
    PATH: process.env.PATH,
    HOME: join(work, 'home'),
    USERPROFILE: join(work, 'home'),
    FREDDIE_HOME: join(work, 'freddie-home'),
    FREDDIE_PERMISSION_MODE: 'danger-full-access',
    DEEPSEEK_API_KEY: 'stub',
    DEEPSEEK_BASE_URL: modelUrl,
  },
  stdio: ['ignore', 'pipe', 'pipe'],
})
const child = run(['--profile', 'headless', 'write smoke.txt'])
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

const web = run(['--profile', 'web', '--port', '0', '--no-open', '--workspace', workspace])
let webErrors = ''
web.stderr.on('data', (part) => { webErrors += part })
const url = await new Promise((resolveUrl) => {
  let printed = ''
  web.stdout.on('data', (part) => {
    printed += part
    resolveUrl(/http:\/\/127\.0\.0\.1:\d+/.exec(printed)?.[0])
  })
  web.once('exit', () => resolveUrl(undefined))
})
check('the web profile prints its URL', url !== undefined, webErrors.slice(0, 400))
if (url !== undefined) {
  const page = await (await fetch(url)).text()
  const assets = [...page.matchAll(/(?:href|src)="(\/[^"]+)"/g)].map(([, path]) => path)
  const statuses = await Promise.all(assets.map(async path => [path, (await fetch(url + path)).status]))
  check('the page names its client files', assets.filter(path => path.startsWith('/client/')).length >= 2, page.slice(0, 400))
  check('every file the page names is served', statuses.every(([, status]) => status === 200), JSON.stringify(statuses))
  check('the page carries the plugin graph', page.includes('__FREDDIE_BOOT__') && page.includes('@freddie/freddie-client-ui-conversation'))
  const listed = await fetch(`${url}/api/workspace.list`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ type: 'client-request', rpcId: 'smoke', method: 'workspace.list', payload: {} }) })
  const text = await listed.text()
  check('--workspace registers the directory', text.includes(JSON.stringify(realpathSync.native(workspace))), `${listed.status} ${text.slice(0, 200)}`)
  const exited = new Promise(resolveExit => web.once('exit', resolveExit))
  web.kill()
  await exited
}
rmSync(work, { recursive: true, force: true })
if (failures.length > 0) process.exit(1)
