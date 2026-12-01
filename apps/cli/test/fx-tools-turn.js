import { createServer } from 'node:http'
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const FIXTURE = new URL('./tools-turn-fixture.json', import.meta.url)
const writing = process.argv.includes('--write')

const work = mkdtempSync(join(tmpdir(), 'tools-turn-'))
const workspace = join(work, 'workspace')
const outside = mkdtempSync(join(homedir(), '.tools-turn-outside-'))
mkdirSync(join(workspace, 'sub'), { recursive: true })
writeFileSync(join(workspace, 'a.txt'), 'line one\nline two\nline three\n')
writeFileSync(join(workspace, 'sub', 'b.js'), 'export const b = 1\n')
writeFileSync(join(workspace, 'notes.md'), '# notes\nnothing here\n')
const overlay = join(work, 'plain-log.yml')
writeFileSync(overlay, '- id: session-persistence-jsonl\n  config:\n    root: !!js freddieHomePath(\'sessions\')\n    compression: none\n')

const a = join(workspace, 'a.txt')
const CALLS = [
  ['read', { file_path: a }],
  ['read', { file_path: a, offset: 2, limit: 1 }],
  ['read', { file_path: join(workspace, 'missing.txt') }],
  ['glob', { pattern: '**/*.js', path: workspace }],
  ['grep', { pattern: 'line t', path: workspace, include: '*.txt' }],
  ['write', { file_path: join(workspace, 'new.txt'), content: 'hello\n' }],
  ['edit', { file_path: a, old_string: 'line two', new_string: 'LINE TWO' }],
  ['edit', { file_path: a, old_string: 'not in the file', new_string: 'x' }],
  ['write', { file_path: join(outside, 'escape.txt'), content: 'no\n' }],
  ['todo_write', { todos: [{ content: 'first', status: 'pending' }] }],
]

const requests = []
const chunk = (delta, finish) => `data: ${JSON.stringify({ id: 'c', object: 'chat.completion.chunk', model: 'fake', choices: [{ index: 0, delta, finish_reason: finish ?? null }] })}\n\n`
const server = createServer((req, res) => {
  let body = ''
  req.on('data', (part) => { body += part })
  req.on('end', () => {
    const parsed = JSON.parse(body)
    requests.push(parsed)
    const task = parsed.messages.some(message => message.role === 'user' && String(message.content).includes('exercise the tools'))
    const answered = parsed.messages.some(message => message.role === 'tool')
    res.writeHead(200, { 'content-type': 'text/event-stream' })
    if (task && !answered) {
      res.write(chunk({ tool_calls: CALLS.map(([name, args], index) => ({ index, id: `call_${index}`, function: { name, arguments: JSON.stringify(args) } })) }))
      res.write(chunk({}, 'tool_calls'))
    } else {
      res.write(chunk({ content: 'TOOLS-DONE' }))
      res.write(chunk({}, 'stop'))
    }
    res.end('data: [DONE]\n\n')
  })
})
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
const home = join(work, 'home')
const child = spawn(process.env.FX_BIN, ['freddie', '--js-root', '/workspace/freddie', '--permission-mode', 'auto', '--patch', overlay, '--profile', 'headless', 'exercise the tools'], {
  cwd: workspace,
  env: { ...process.env, FREDDIE_HOME: home, DEEPSEEK_API_KEY: 'fake', DEEPSEEK_BASE_URL: `http://127.0.0.1:${server.address().port}` },
  stdio: ['ignore', 'pipe', 'pipe'],
})
let stdout = ''
let stderr = ''
child.stdout.on('data', (part) => { stdout += part })
child.stderr.on('data', (part) => { stderr += part })
const code = await new Promise(resolve => child.on('exit', resolve))
server.close()

const find = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap(entry => (entry.isDirectory() ? find(join(dir, entry.name)) : entry.name === 'session.jsonl' ? [join(dir, entry.name)] : []))
const logs = existsSync(join(home, 'sessions')) ? find(join(home, 'sessions')) : []
const events = logs.length === 1 ? readFileSync(logs[0], 'utf8').trim().split('\n').map(line => JSON.parse(line)) : []
const normalize = text => String(text).replaceAll(workspace, 'WORKSPACE').replaceAll(outside, 'OUTSIDE').replaceAll(work, 'WORK')
const results = new Map(events.filter(event => event.type === 'tool/result').map(event => [event.data.message.content[0].toolCallId, event.data.message.content[0]]))
const observed = {
  stdout,
  calls: CALLS.map(([name, args], index) => {
    const result = results.get(`call_${index}`)
    return {
      name,
      args: JSON.parse(normalize(JSON.stringify(args))),
      isError: result?.isError ?? null,
      text: result === undefined ? null : normalize(result.content.map(part => part.text ?? `[${part.type}]`).join('\n')),
    }
  }),
  files: {
    a: readFileSync(a, 'utf8'),
    created: existsSync(join(workspace, 'new.txt')) ? readFileSync(join(workspace, 'new.txt'), 'utf8') : null,
    escaped: existsSync(join(outside, 'escape.txt')),
  },
}
rmSync(work, { recursive: true, force: true })
rmSync(outside, { recursive: true, force: true })

if (writing) {
  writeFileSync(FIXTURE, JSON.stringify(observed, null, 1) + '\n')
  console.log('tools-turn: recorded ' + observed.calls.length + ' tool calls')
} else {
  const recorded = JSON.parse(readFileSync(FIXTURE, 'utf8'))
  const problems = []
  if (code !== 0) problems.push('exit code ' + code + ': ' + stderr.slice(0, 160))
  if (JSON.stringify(observed.stdout) !== JSON.stringify(recorded.stdout)) problems.push('stdout')
  observed.calls.forEach((call, index) => { if (JSON.stringify(call) !== JSON.stringify(recorded.calls[index])) problems.push(`call ${index} ${call.name}`) })
  if (JSON.stringify(observed.files) !== JSON.stringify(recorded.files)) problems.push('files')
  if (problems.length > 0) {
    console.log('TOOLS_TURN_FAILED ' + JSON.stringify(problems))
    process.exit(1)
  }
  console.log('tools-turn: ' + observed.calls.length + ' tool calls (read, glob, grep, write, edit, a denied write, todo_write) give the recorded results and file effects')
}
