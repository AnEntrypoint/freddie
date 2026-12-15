import { createServer } from 'node:http'
import { spawn } from 'node:child_process'
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const argv = process.argv.slice(2)
const option = (name, fallback) => {
  const index = argv.indexOf(`--${name}`)
  return index === -1 ? fallback : argv[index + 1]
}
const BINS = [fileURLToPath(new URL('../apps/cli/src/bin.js', import.meta.url)), ...(option('compare', undefined) ? [option('compare')] : [])]
const runs = Number(option('runs', 5))
const surface = option('surface', 'all')
const mode = option('mode', 'both')
const nodeArgs = option('node-args', '').split(' ').filter(Boolean)
const niceness = option('nice', undefined)

const median = values => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]

function treeSample(rootPid) {
  const rows = new Map()
  for (const entry of readdirSync('/proc')) {
    if (!/^\d+$/.test(entry)) continue
    try {
      const stat = readFileSync(`/proc/${entry}/stat`, 'utf8')
      const fields = stat.slice(stat.lastIndexOf(')') + 2).split(' ')
      rows.set(Number(entry), { ppid: Number(fields[1]), ticks: Number(fields[11]) + Number(fields[12]) })
    } catch (error) {
      if (error.code !== 'ENOENT' && error.code !== 'ESRCH') throw error
    }
  }
  let ticks = 0
  const walk = (pid) => {
    ticks += rows.get(pid)?.ticks ?? 0
    for (const [child, info] of rows) if (info.ppid === pid) walk(child)
  }
  walk(rootPid)
  return ticks * 10
}

function peakRssKb(rootPid) {
  const parents = new Map()
  for (const entry of readdirSync('/proc')) {
    if (!/^\d+$/.test(entry)) continue
    try {
      const status = readFileSync(`/proc/${entry}/status`, 'utf8')
      parents.set(Number(entry), { ppid: Number(/PPid:\s+(\d+)/.exec(status)[1]), hwm: Number(/VmHWM:\s+(\d+)/.exec(status)?.[1] ?? 0) })
    } catch (error) {
      if (error.code !== 'ENOENT' && error.code !== 'ESRCH') throw error
    }
  }
  let total = 0
  const walk = (pid) => {
    total = Math.max(total, parents.get(pid)?.hwm ?? 0)
    for (const [child, info] of parents) if (info.ppid === pid) walk(child)
  }
  walk(rootPid)
  return total
}

const chunk = (delta, finish) => `data: ${JSON.stringify({ id: 'c', object: 'chat.completion.chunk', model: 'fake', choices: [{ index: 0, delta, finish_reason: finish ?? null }] })}\n\n`

async function once({ profile, home, keepHome, settleMs = 0, bin }) {
  const work = mkdtempSync(join(tmpdir(), 'bench-startup-'))
  const workspace = join(work, 'workspace')
  mkdirSync(workspace)
  const freddieHome = home ?? join(work, 'home')
  let first
  let started
  const server = createServer((request, response) => {
    request.on('data', () => {})
    request.on('end', () => {
      first ??= performance.now()
      response.writeHead(200, { 'content-type': 'text/event-stream' })
      response.write(chunk({ role: 'assistant', content: 'ok' }))
      response.write(chunk({}, 'stop'))
      response.end('data: [DONE]\n\n')
    })
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const port = 20000 + Math.floor(Math.random() * 20000)
  const args = profile === 'web'
    ? ['--profile', 'web', '--port', String(port), '--no-open']
    : ['--profile', 'headless', 'say hi']
  started = performance.now()
  const command = niceness === undefined ? [process.execPath, [...nodeArgs, bin, ...args]] : ['nice', ['-n', niceness, process.execPath, ...nodeArgs, bin, ...args]]
  const child = spawn(command[0], command[1], {
    cwd: workspace,
    env: { PATH: process.env.PATH, LANG: 'C.UTF-8', HOME: join(work, 'home-dir'), FREDDIE_HOME: freddieHome, DEEPSEEK_API_KEY: 'stub', DEEPSEEK_BASE_URL: `http://127.0.0.1:${server.address().port}`, ...(process.env.FREDDIE_BENCH_ENV ? JSON.parse(process.env.FREDDIE_BENCH_ENV) : {}) },
    stdio: ['ignore', 'pipe', 'pipe'],
    detached: true,
  })
  let output = ''
  let ready
  let peak = 0
  const sampler = setInterval(() => { peak = Math.max(peak, peakRssKb(child.pid)) }, 25)
  const exited = new Promise(resolve => child.on('exit', resolve))
  const onData = (part) => {
    output += part
    if (profile === 'web' && ready === undefined && /freddie web:/.test(output)) ready = performance.now()
  }
  child.stdout.on('data', onData)
  child.stderr.on('data', onData)
  const deadline = Date.now() + 60000
  while (Date.now() < deadline) {
    if (profile === 'web' ? ready !== undefined : first !== undefined) break
    await new Promise(resolve => setTimeout(resolve, 5))
  }
  const end = profile === 'web' ? ready : first
  peak = Math.max(peak, peakRssKb(child.pid))
  const cpuMs = treeSample(child.pid)
  const finishedAt = performance.now()
  if (settleMs > 0) await new Promise(resolve => setTimeout(resolve, settleMs))
  if (profile === 'headless') await Promise.race([exited, new Promise(resolve => setTimeout(resolve, 10000))])
  clearInterval(sampler)
  try { process.kill(-child.pid, 'SIGKILL') } catch (error) { if (error.code !== 'ESRCH') throw error }
  await exited
  server.close()
  const result = { ms: end === undefined ? null : end - started, rssMb: peak / 1024, cpuMs, total: finishedAt - started, output: end === undefined ? output.slice(-800) : undefined }
  if (!keepHome) rmSync(work, { recursive: true, force: true })
  return { result, work }
}

async function series(label, profile, warm) {
  const samples = BINS.map(() => [])
  const homes = BINS.map(() => undefined)
  const carries = []
  if (warm) {
    for (const [index, bin] of BINS.entries()) {
      const carry = mkdtempSync(join(tmpdir(), 'bench-home-'))
      carries.push(carry)
      homes[index] = join(carry, 'home')
      const prime = await once({ profile, home: homes[index], settleMs: 2500, bin })
      if (prime.result.ms === null) throw new Error(`${label} prime failed: ${prime.result.output}`)
    }
  }
  for (let run = 0; run < runs; run++) {
    for (const [index, bin] of BINS.entries()) {
      const { result } = await once({ profile, home: homes[index], bin })
      if (result.ms === null) throw new Error(`${label} failed: ${result.output}`)
      samples[index].push(result)
    }
  }
  for (const carry of carries) rmSync(carry, { recursive: true, force: true })
  for (const [index, bin] of BINS.entries()) {
    const ms = samples[index].map(sample => sample.ms)
    console.log(`${label.padEnd(26)} ${index === 0 ? 'this ' : 'other'} median ${median(ms).toFixed(0).padStart(5)} ms  min ${Math.min(...ms).toFixed(0).padStart(5)}  max ${Math.max(...ms).toFixed(0).padStart(5)}  cpu median ${median(samples[index].map(sample => sample.cpuMs)).toFixed(0)} ms  peakRSS ${median(samples[index].map(sample => sample.rssMb)).toFixed(0)} MB`)
  }
}

const modes = mode === 'both' ? [false, true] : [mode === 'warm']
for (const warm of modes) {
  if (surface === 'all' || surface === 'web') await series(`web ${warm ? 'warm' : 'cold'} (time-to-URL)`, 'web', warm)
  if (surface === 'all' || surface === 'headless') await series(`headless ${warm ? 'warm' : 'cold'} (first req)`, 'headless', warm)
}
