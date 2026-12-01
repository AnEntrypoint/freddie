import { createServer } from 'node:http'
import { spawn, spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const FX = process.env.FX_BIN
if (!FX) throw new Error('FX_BIN must name the fx binary')
const JS_ROOT = fileURLToPath(new URL('../../..', import.meta.url))
const CLEAN_PATH = '/usr/local/bin:/usr/bin:/bin'
if (spawnSync('sh', ['-c', 'command -v node'], { env: { PATH: CLEAN_PATH } }).status === 0) {
  throw new Error('node is on the clean PATH; the witness needs it absent')
}

const requests = []
let rejected = false
const chunk = (delta, finish) => `data: ${JSON.stringify({ id: 'c1', object: 'chat.completion.chunk', model: 'fake', choices: [{ index: 0, delta, finish_reason: finish ?? null }] })}\n\n`
const server = createServer((req, res) => {
  let body = ''
  req.on('data', (part) => { body += part })
  req.on('end', () => {
    const parsed = JSON.parse(body)
    requests.push({ method: req.method, url: req.url, authorization: req.headers.authorization, body: parsed })
    if (!rejected && Array.isArray(parsed.tools) && parsed.tools.length > 0) {
      rejected = true
      res.writeHead(429, { 'content-type': 'application/json', 'retry-after': '0' })
      res.end(JSON.stringify({ error: { message: 'rate limited', type: 'rate_limit_error' } }))
      return
    }
    res.writeHead(200, { 'content-type': 'text/event-stream' })
    res.write(chunk({ role: 'assistant', content: '' }))
    res.write(chunk({ content: 'FAKE-' }))
    res.write(chunk({ content: 'ANSWER' }))
    res.write(chunk({}, 'stop'))
    res.write(`data: ${JSON.stringify({ id: 'c1', object: 'chat.completion.chunk', model: 'fake', choices: [], usage: { prompt_tokens: 5, completion_tokens: 2, total_tokens: 7 } })}\n\n`)
    res.end('data: [DONE]\n\n')
  })
})
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
const home = mkdtempSync(join(tmpdir(), 'fx-retry-turn-'))
const child = spawn(FX, ['freddie', '--js-root', JS_ROOT, '--permission-mode', 'yolo', 'headless', 'say hi'], {
  env: { PATH: CLEAN_PATH, HOME: home, FREDDIE_HOME: home, DEEPSEEK_API_KEY: 'fake', DEEPSEEK_BASE_URL: `http://127.0.0.1:${server.address().port}` },
  stdio: ['ignore', 'pipe', 'pipe'],
})
let stdout = ''
let stderr = ''
child.stdout.on('data', (part) => { stdout += part })
child.stderr.on('data', (part) => { stderr += part })
const code = await new Promise(resolve => child.on('exit', resolve))
server.close()
rmSync(home, { recursive: true, force: true })

const tasks = requests.filter(request => Array.isArray(request.body.tools) && request.body.tools.length > 0 && request.body.messages?.some(message => message.role === 'user' && String(message.content).includes('say hi')))
const turn = tasks.at(-1)
const problems = []
if (code !== 0) problems.push(`exit code ${code}: ${stderr.slice(0, 200)}`)
if (stdout !== 'FAKE-ANSWER\n') problems.push(`stdout ${JSON.stringify(stdout)}`)
if (tasks.length !== 2) problems.push(`${tasks.length} task request(s), expected the rejected attempt and one retry`)
if (turn === undefined) problems.push('no model request carried the task')
else {
  if (turn.url !== '/chat/completions' || turn.method !== 'POST') problems.push(`request went to ${turn.method} ${turn.url}`)
  if (turn.authorization !== 'Bearer fake') problems.push('the api key was not sent as a bearer token')
  if (turn.body.stream !== true || turn.body.stream_options?.include_usage !== true) problems.push('the request is not a usage-reporting stream')
  if (turn.body.messages[0]?.role !== 'system') problems.push('the first message is not the system prompt')
  if (!Array.isArray(turn.body.tools) || turn.body.tools.length === 0) problems.push('the request carries no tools')
}
if (problems.length > 0) {
  console.log('FX_RETRY_TURN_FAILED ' + JSON.stringify(problems))
  process.exit(1)
}
console.log(`fx-retry-turn: fx freddie retried a rate-limited task request and printed FAKE-ANSWER with node absent from PATH (${tasks.length} task requests, ${requests.length} model requests in total)`)
