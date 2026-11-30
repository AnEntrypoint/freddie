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

const chunk = (delta, finish) => `data: ${JSON.stringify({ id: 'c1', object: 'chat.completion.chunk', model: 'fake', choices: [{ index: 0, delta, finish_reason: finish ?? null }] })}\n\n`
const model = createServer((req, res) => {
  req.resume()
  req.on('end', () => {
    res.writeHead(200, { 'content-type': 'text/event-stream' })
    res.write(chunk({ role: 'assistant', content: '' }))
    res.write(chunk({ content: 'FAKE-ANSWER' }))
    res.write(chunk({}, 'stop'))
    res.end('data: [DONE]\n\n')
  })
})
await new Promise(resolve => model.listen(0, '127.0.0.1', resolve))
const home = mkdtempSync(join(tmpdir(), 'fx-web-serves-'))
const child = spawn(FX, ['freddie', '--js-root', JS_ROOT, '--permission-mode', 'yolo', 'web', '--no-open', '--port', '0'], {
  env: { PATH: CLEAN_PATH, HOME: home, FREDDIE_HOME: home, DEEPSEEK_API_KEY: 'fake', DEEPSEEK_BASE_URL: `http://127.0.0.1:${model.address().port}` },
  stdio: ['ignore', 'pipe', 'pipe'],
})
const exited = new Promise(resolve => child.on('exit', resolve))
let output = ''
child.stdout.on('data', (part) => { output += part })
child.stderr.on('data', (part) => { output += part })

const problems = []
try {
  let base
  for (let waited = 0; waited < 60000 && base === undefined; waited += 200) {
    base = /freddie web: (http:\/\/[^\s]+)/.exec(output)?.[1]
    if (base === undefined && child.exitCode !== null) break
    if (base === undefined) await new Promise(resolve => setTimeout(resolve, 200))
  }
  if (base === undefined) problems.push(`no address printed: ${output.slice(0, 300)}`)
  else {
    const page = await fetch(`${base}/`)
    const html = await page.text()
    if (page.status !== 200) problems.push(`GET / answered ${page.status}`)
    if (!html.includes('<div id="root"') && !html.includes('id="root"')) problems.push('the page has no root element')
    const rpc = await fetch(`${base}/api/host.describe`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ type: 'client-request', rpcId: 'rpc-1', method: 'host.describe', payload: {} }),
    })
    const reply = await rpc.json()
    if (reply.result?.ok !== true) problems.push(`host.describe failed: ${JSON.stringify(reply).slice(0, 200)}`)
  }
} finally {
  child.kill('SIGTERM')
  await exited
  model.closeAllConnections()
  model.close()
  rmSync(home, { recursive: true, force: true })
}

if (problems.length > 0) {
  console.log('FX_WEB_SERVES_FAILED ' + JSON.stringify(problems))
  process.exit(1)
}
console.log('fx-web-serves: fx freddie web with node absent from PATH printed its address, served the UI page at / and answered host.describe; the server was stopped on exit')
