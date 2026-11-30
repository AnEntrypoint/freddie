import { createServer } from 'node:http'
import { spawn } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const FX = process.env.FX_BIN ?? '/workspace/tmp/fx/edge-43302a0e/fx'
const FIXTURE = new URL('./fx-contract-fixture.json', import.meta.url)
const PROBE = fileURLToPath(new URL('./fx-contract.mjs', import.meta.url))
if (!existsSync(FX)) {
  console.log(`fx-contract: skipped, no fx binary at ${FX}`)
  process.exit(0)
}

const requests = []
const server = createServer((req, res) => {
  let body = ''
  req.on('data', (part) => { body += part })
  req.on('end', () => {
    const parsed = JSON.parse(body)
    requests.push({ url: req.url, authorization: req.headers.authorization, body: parsed })
    const deltas = parsed.messages.at(-1).role === 'user'
      ? [{ role: 'assistant', content: 'checking ', reasoning_content: 'thinking it over' }, { tool_calls: [{ index: 0, id: 'call_a', type: 'function', function: { name: 'read', arguments: '{"file_path":"/w/a"}' } }] }, { tool_calls: [{ index: 1, id: 'call_b', type: 'function', function: { name: 'read', arguments: '{"file_path":"/w/b"}' } }] }]
      : [{ role: 'assistant', content: 'FX-DONE' }]
    const finish = parsed.messages.at(-1).role === 'user' ? 'tool_calls' : 'stop'
    res.writeHead(200, { 'content-type': 'text/event-stream' })
    deltas.forEach(delta => res.write(`data: ${JSON.stringify({ id: 'c', object: 'chat.completion.chunk', model: 'm1', choices: [{ index: 0, delta, finish_reason: null }] })}\n\n`))
    res.write(`data: ${JSON.stringify({ id: 'c', object: 'chat.completion.chunk', model: 'm1', choices: [{ index: 0, delta: {}, finish_reason: finish }] })}\n\n`)
    res.write(`data: ${JSON.stringify({ id: 'c', object: 'chat.completion.chunk', model: 'm1', choices: [], usage: { prompt_tokens: 9, completion_tokens: 4, total_tokens: 13 } })}\n\n`)
    res.end('data: [DONE]\n\n')
  })
})
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
const run = await new Promise((resolve) => {
  const child = spawn(FX, ['js', '--permission-mode', 'yolo', PROBE, '--', String(server.address().port)], { stdio: ['ignore', 'pipe', 'pipe'] })
  let stdout = ''
  let stderr = ''
  child.stdout.on('data', (part) => { stdout += part })
  child.stderr.on('data', (part) => { stderr += part })
  const timer = setTimeout(() => child.kill('SIGKILL'), 60000)
  child.on('exit', (status, signal) => { clearTimeout(timer); resolve({ status, signal, stdout, stderr }) })
})
server.close()
const wrapper = (() => { try { return JSON.parse(run.stdout) } catch { return undefined } })()
let probe = { events: [], executed: [], result: undefined }
try {
  for (const line of wrapper.console.trim().split('\n')) {
    const part = JSON.parse(line)
    if ('event' in part) probe.events.push(part.event)
    else if ('executed' in part) probe.executed.push(part.executed)
    else probe.result = part.result
  }
} catch { probe = undefined }
if (probe === undefined) {
  console.log('FX_CONTRACT_FAILED the probe printed no result: status ' + run.status + ' signal ' + run.signal + ' error ' + (run.error?.message ?? '') + ' ' + (run.stdout + run.stderr).slice(0, 400))
  process.exit(1)
}
const observed = {
  events: probe.events,
  executed: probe.executed,
  result: probe.result,
  requests: requests.map(request => ({
    url: request.url,
    authorization: request.authorization,
    model: request.body.model,
    stream: request.body.stream ?? null,
    streamOptions: request.body.stream_options ?? null,
    maxTokens: request.body.max_tokens ?? null,
    thinking: request.body.thinking ?? null,
    reasoningEffort: request.body.reasoning_effort ?? null,
    bodyKeys: Object.keys(request.body).sort(),
    toolNames: (request.body.tools ?? []).map(tool => tool.function.name),
    roles: request.body.messages.map(message => message.role),
    first: request.body.messages[0],
    history: request.body.messages.slice(1, 4),
    last: request.body.messages.at(-1),
  })),
}
if (process.argv.includes('--write')) {
  writeFileSync(FIXTURE, JSON.stringify(observed, null, 1) + '\n')
  console.log('fx-contract: recorded')
} else {
  const recorded = JSON.parse(readFileSync(FIXTURE, 'utf8'))
  const problems = Object.keys(observed).filter(key => JSON.stringify(observed[key]) !== JSON.stringify(recorded[key]))
  if (problems.length > 0) {
    console.log('FX_CONTRACT_FAILED ' + JSON.stringify(problems))
    process.exit(1)
  }
  console.log('fx-contract: fx\'s in-process agent matches the recorded contract (' + observed.events.length + ' events, ' + observed.executed.length + ' tool executions, ' + observed.requests.length + ' model requests)')
}
