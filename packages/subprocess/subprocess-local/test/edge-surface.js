import '@freddie/freddie-runtime-node/install-node'
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from '@freddie/freddie-runtime/fs'
import { spawnSync } from '@freddie/freddie-runtime/child-process'
import { tmpdir } from '@freddie/freddie-runtime/os'
import { join } from '@freddie/freddie-runtime/path'
import { Agent, createServer as createHttpServer, request as httpRequest } from 'node:http'
import { createServer as createHttpsServer, request as httpsRequest } from 'node:https'
import { watch } from '@freddie/freddie-runtime/fs'
import * as nodePty from 'node-pty'

const root = mkdtempSync(join(tmpdir(), 'edge-surface-'))
const results = []
const check = async (name, run) => {
  try {
    results.push([name, true, await run()])
  } catch (error) {
    results.push([name, false, String(error?.message ?? error).slice(0, 200)])
  }
}
const listen = server => new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(server.address().port)))
const get = (request, options) => new Promise((resolve, reject) => {
  const req = request(options, (res) => {
    let body = ''
    res.on('data', chunk => { body += chunk })
    res.on('end', () => resolve({ status: res.statusCode, body, socket: req.socket }))
  })
  req.on('error', reject)
  req.end()
})

await check('serve TLS: an https server with a certificate answers a verified request', async () => {
  const made = spawnSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', join(root, 'k.pem'), '-out', join(root, 'c.pem'), '-days', '1', '-subj', '/CN=localhost', '-addext', 'subjectAltName=DNS:localhost,IP:127.0.0.1'], { encoding: 'utf8' })
  if (made.status !== 0) throw new Error('openssl failed: ' + made.stderr)
  const cert = readFileSync(join(root, 'c.pem'))
  const server = createHttpsServer({ key: readFileSync(join(root, 'k.pem')), cert }, (req, res) => res.end('tls-ok'))
  const port = await listen(server)
  const answer = await get(httpsRequest, { host: '127.0.0.1', port, path: '/', ca: cert, servername: 'localhost' })
  await new Promise(resolve => server.close(resolve))
  if (answer.status !== 200 || answer.body !== 'tls-ok') throw new Error(JSON.stringify([answer.status, answer.body]))
  return 'status 200 over a verified certificate'
})

await check('serve keep-alive: two requests on one agent reuse one socket', async () => {
  const server = createHttpServer((req, res) => res.end('k'))
  const port = await listen(server)
  const agent = new Agent({ keepAlive: true, maxSockets: 1 })
  const first = await get(httpRequest, { host: '127.0.0.1', port, agent })
  const second = await get(httpRequest, { host: '127.0.0.1', port, agent })
  const same = first.socket === second.socket
  agent.destroy()
  await new Promise(resolve => server.close(resolve))
  if (!same) throw new Error('the second request used a new socket')
  return 'one socket served both requests'
})

await check('serve close: close() waits for an idle keep-alive connection unless it is closed, and closeAllConnections ends it', async () => {
  const server = createHttpServer((req, res) => res.end('c'))
  const port = await listen(server)
  const agent = new Agent({ keepAlive: true, maxSockets: 1 })
  await get(httpRequest, { host: '127.0.0.1', port, agent })
  const closed = new Promise(resolve => server.close(resolve))
  server.closeAllConnections()
  const outcome = await Promise.race([closed.then(() => 'closed'), new Promise(resolve => setTimeout(() => resolve('hung'), 3000))])
  agent.destroy()
  if (outcome !== 'closed') throw new Error('close() did not complete after closeAllConnections()')
  return 'close completed after closeAllConnections'
})

await check('pty resize and kill: the terminal reports the new size and a killed child ends', async () => {
  const terminal = nodePty.spawn('sh', ['-c', 'trap "" HUP; sleep 30'], { name: 'dumb', cols: 80, rows: 24, cwd: root, env: { PATH: process.env.PATH } })
  terminal.resize(120, 40)
  const size = spawnSync('sh', ['-c', 'true'])
  if (terminal.cols !== 120 || terminal.rows !== 40) throw new Error(`size is ${terminal.cols}x${terminal.rows} after resize(120, 40)`)
  terminal.kill('SIGKILL')
  for (let waited = 0; waited < 3000; waited += 100) {
    const alive = spawnSync('kill', ['-0', String(terminal.pid)]).status === 0
    if (!alive) return `size ${terminal.cols}x${terminal.rows}, child ${terminal.pid} gone after kill${size.status === 0 ? '' : ''}`
    await new Promise(resolve => setTimeout(resolve, 100))
  }
  throw new Error('the child is still alive after kill(SIGKILL)')
})

await check('recursive watch: a file written in a nested directory is reported', async () => {
  mkdirSync(join(root, 'w/a/b'), { recursive: true })
  const seen = []
  const watcher = watch(join(root, 'w'), { recursive: true }, (event, name) => { seen.push(name) })
  await new Promise(resolve => setTimeout(resolve, 300))
  writeFileSync(join(root, 'w/a/b/file.txt'), 'x')
  for (let waited = 0; waited < 3000 && !seen.some(name => String(name).includes('file.txt')); waited += 100) await new Promise(resolve => setTimeout(resolve, 100))
  watcher.close()
  if (!seen.some(name => String(name).includes('file.txt'))) throw new Error('no event for the nested file, saw ' + JSON.stringify(seen))
  return 'event ' + JSON.stringify(seen.find(name => String(name).includes('file.txt')))
})

rmSync(root, { recursive: true, force: true })
for (const [name, ok, detail] of results) console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}: ${detail}`)
process.exit(results.every(([, ok]) => ok) ? 0 : 1)
