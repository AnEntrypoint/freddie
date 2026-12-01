import { createServer } from 'node:http'
import { spawn } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const FX = process.env.FX_BIN
if (!FX) throw new Error('FX_BIN must name the fx binary')
const JS_ROOT = fileURLToPath(new URL('../../..', import.meta.url))

const BIN = fileURLToPath(new URL('../src/bin.js', import.meta.url))
const FIXTURE = new URL('./agent-turn-fixture.json', import.meta.url)
const writing = process.argv.includes('--write')

const work = mkdtempSync(join(tmpdir(), 'agent-turn-'))
const workspace = join(work, 'workspace')
mkdirSync(workspace)
const notes = join(workspace, 'notes.txt')
writeFileSync(notes, 'secret notes line\n')
const overlay = join(work, 'plain-log.yml')
writeFileSync(overlay, '- id: session-persistence-jsonl\n  config:\n    root: !!js freddieHomePath(\'sessions\')\n    compression: none\n')
const requests = []
const chunk = (delta, finish) => `data: ${JSON.stringify({ id: 'c', object: 'chat.completion.chunk', model: 'fake', choices: [{ index: 0, delta, finish_reason: finish ?? null }] })}\n\n`
const server = createServer((req, res) => {
  let body = ''
  req.on('data', (part) => { body += part })
  req.on('end', () => {
    const parsed = JSON.parse(body)
    requests.push(parsed)
    const task = parsed.messages.some(message => message.role === 'user' && String(message.content).includes('read the notes'))
    const answered = parsed.messages.some(message => message.role === 'tool')
    res.writeHead(200, { 'content-type': 'text/event-stream' })
    if (task && !answered) {
      res.write(chunk({ role: 'assistant', content: 'looking' }))
      res.write(chunk({ tool_calls: [{ index: 0, id: 'call_1', type: 'function', function: { name: 'read', arguments: JSON.stringify({ file_path: notes }) } }] }))
      res.write(chunk({}, 'tool_calls'))
    } else {
      res.write(chunk({ content: 'READ-DONE' }))
      res.write(chunk({}, 'stop'))
    }
    res.end('data: [DONE]\n\n')
  })
})
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
const home = join(work, 'home')
writeFileSync(overlay, `- id: session-persistence-jsonl
  config:
    root: !!js freddieHomePath('sessions')
    compression: none
- insert:
    - id: agent-fx
      name: '@freddie/freddie-agent-fx'
      config:
        providers:
          - name: deepseek-official
            baseUrl: http://127.0.0.1:${server.address().port}
            protocol: openai-chat-completions
            models: [deepseek-v4-flash]
            credentialRef: DEEPSEEK_API_KEY
`)
const child = spawn(FX, ['freddie', '--js-root', JS_ROOT, '--permission-mode', 'yolo', '--patch', overlay, '--profile', 'headless', 'read the notes'], {
  cwd: workspace,
  env: { PATH: '/usr/local/bin:/usr/bin:/bin', LANG: 'C.UTF-8', HOME: join(work, 'home-dir'), FREDDIE_HOME: home, DEEPSEEK_API_KEY: 'fake', DEEPSEEK_BASE_URL: `http://127.0.0.1:${server.address().port}` },
  stdio: ['ignore', 'pipe', 'pipe'],
})
let stdout = ''
let stderr = ''
child.stdout.on('data', (part) => { stdout += part })
child.stderr.on('data', (part) => { stderr += part })
const code = await new Promise(resolve => child.on('exit', resolve))
server.close()

const find = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap(entry => (entry.isDirectory() ? find(join(dir, entry.name)) : entry.name === 'session.jsonl' ? [join(dir, entry.name)] : []))
const logs = find(join(home, 'sessions'))
const events = logs.length === 1 ? readFileSync(logs[0], 'utf8').trim().split('\n').map(line => JSON.parse(line)) : []
const kept = events.filter(event => !event.type.startsWith('session/title'))
const sequence = []
for (const event of kept) {
  if (sequence.at(-1)?.type === event.type) sequence.at(-1).count++
  else sequence.push({ type: event.type, count: 1 })
}
const toolCall = events.find(event => event.type === 'tool/call')?.data
const toolResult = events.find(event => event.type === 'tool/result')?.data
const followUp = requests.find(request => request.messages.some(message => message.role === 'tool'))
const observed = {
  stdout,
  eventTypes: sequence.map(({ type }) => type),
  toolCall: toolCall === undefined ? null : { name: toolCall.name, turn: toolCall.turn, step: toolCall.step },
  toolResultIsError: toolResult?.message?.content?.[0]?.isError ?? null,
  followUpToolMessage: followUp?.messages.find(message => message.role === 'tool')?.content?.includes('secret notes line') ?? null,
  followUpOrder: followUp?.messages.map(message => message.role) ?? null,
}
rmSync(work, { recursive: true, force: true })

if (writing) {
  writeFileSync(FIXTURE, JSON.stringify(observed, null, 1) + '\n')
  console.log('agent-turn: recorded ' + observed.eventTypes.length + ' event types')
} else {
  const recorded = JSON.parse(readFileSync(FIXTURE, 'utf8'))
  const problems = Object.keys(observed).filter(key => JSON.stringify(observed[key]) !== JSON.stringify(recorded[key]))
  if (code !== 0) problems.unshift('exit code ' + code + ': ' + stderr.slice(0, 160))
  if (problems.length > 0) {
    console.log('AGENT_TURN_FAILED ' + JSON.stringify(problems) + ' observed ' + JSON.stringify(observed).slice(0, 600))
    process.exit(1)
  }
  console.log('agent-turn: a tool turn matches the recorded loop behaviour (' + observed.eventTypes.length + ' event types, the file contents reached the model in the follow-up request)')
}
