import assert from 'node:assert/strict'
import { chmodSync, mkdirSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { reply } from './support/harness.js'
import { stragglers } from './support/procs.js'
import { startWeb } from './support/web.js'

const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE ?? 'playwright')
const STUB = fileURLToPath(new URL('./support/harness-stub.mjs', import.meta.url))
const OUTSIDE = ['claude', 'codex', 'opencode']
const commandOf = harness => process.env.HARNESS_BIN === undefined ? `!!js freddieHomePath('bin/${harness}')` : join(process.env.HARNESS_BIN, harness)

const MARK = /^(ROOT [A-Z]+|PEER|Peer \S+ ended)/m
const text = message => (typeof message.content === 'string' ? message.content : message.content.map(part => part.text ?? '').join(''))
const scripts = {
  'ROOT START': workspace => [
    () => [['list_projects', {}]],
    () => [['start', { name: 'inside', dir: join(workspace, 'inside') }], ...OUTSIDE.map(backend => ['start', { name: backend, dir: join(workspace, backend), backend }])],
    () => [['start', { name: 'nobody', dir: 'other', backend: 'nope' }], ['start', { name: 'twice', dir: 'claude' }], ['start', { name: 'absent', dir: 'other', backend: 'absent' }]],
    () => [['instruct', { name: 'inside', prompt: 'PEER report' }], ...OUTSIDE.map(name => ['instruct', { name, prompt: `RUN: echo hello-${name}` }])],
    () => [['status', {}], ['cycle', {}], ['journal', { name: 'claude' }], ['stop', { name: 'claude' }]],
  ],
  'ROOT PARALLEL': () => [
    () => OUTSIDE.map(name => ['instruct', { name, prompt: `parallel ${name}`, wait: false }]),
  ],
  'ROOT RESUME': () => [
    () => OUTSIDE.map(name => ['instruct', { name, prompt: 'after the restart' }]),
    () => OUTSIDE.map(backend => ['list_conversations', { dir: backend, backend }]),
  ],
  'ROOT ADOPT': () => [
    () => [['list_conversations', { dir: 'claude', backend: 'claude' }]],
    answers => [['start', { name: 'adopted', dir: 'claude', backend: 'claude', conversation: JSON.parse(answers[0]).conversations[0].id }]],
    () => [['instruct', { name: 'adopted', prompt: 'from another root' }]],
  ],
  'ROOT ASK': () => [() => [['instruct', { name: 'claude', prompt: 'ASK RUN: curl -s http://127.0.0.1:9/' }]]],
  'ROOT CANCEL': () => [() => [['instruct', { name: 'claude', prompt: 'SLOW work that the user cancels' }]]],
}

const answers = {}
const notices = []
const respond = workspace => (request, res) => {
  if (!Array.isArray(request.tools)) return reply(res, { text: 'Title' })
  const at = request.messages.findLastIndex(message => message.role === 'user' && MARK.test(text(message)))
  const [said] = MARK.exec(text(request.messages[at]))
  if (said === 'PEER') return reply(res, { text: 'the inside peer finished' })
  if (said.startsWith('Peer')) {
    notices.push(...request.messages.filter(message => message.role === 'user' && /^Peer \S+ ended/.test(text(message))).map(text).filter(notice => !notices.includes(notice)))
    return reply(res, { text: 'noted' })
  }
  const later = request.messages.slice(at)
  answers[said] = later.filter(message => message.role === 'tool').map(text)
  const calls = scripts[said](workspace)[later.filter(message => message.tool_calls !== undefined).length]
  return reply(res, calls === undefined ? { text: `${said} done` } : { text: 'working', toolCalls: calls(answers[said]) })
}

const until = async (probe, label) => {
  for (let waited = 0; waited < 60000; waited += 200) {
    const value = await probe()
    if (value) return value
    await new Promise(done => setTimeout(done, 200))
  }
  throw new Error(`timed out waiting for ${label}`)
}

const web = await startWeb({
  overlays: [
    "- id: session-query-sqlite\n  disabled: true\n\n- id: tool-session-query\n  disabled: true\n\n- insert:\n    - id: session-query\n      name: '@freddie/freddie-session-query'\n",
    `- id: harness-claude\n  config:\n    command: [${commandOf('claude')}]\n\n- id: harness-codex\n  config:\n    command: [${commandOf('codex')}]\n\n- id: harness-opencode\n  config:\n    name: opencode\n    title: opencode\n    command: [${commandOf('opencode')}, acp]\n\n- insert:\n    - id: harness-absent\n      name: '@freddie/freddie-harness-acp'\n      config:\n        name: absent\n        title: Absent agent\n        command: [no-such-agent]\n`,
  ],
  prepare: ({ work, workspace }) => {
    for (const name of ['inside', ...OUTSIDE]) {
      mkdirSync(join(workspace, name))
      writeFileSync(join(workspace, name, 'AGENTS.md'), '# project\n')
    }
    mkdirSync(join(work, 'home', 'bin'), { recursive: true })
    mkdirSync(join(work, 'home-dir'))
    const absent = join(work, 'home', '.agent-presets', 'absent')
    mkdirSync(absent, { recursive: true })
    writeFileSync(join(absent, 'agent.cordis.yml'), "- id: agent-harness\n  name: '@freddie/freddie-agent-harness'\n  config:\n    harness: absent\n")
    for (const harness of OUTSIDE) {
      const file = join(work, 'home', 'bin', harness)
      writeFileSync(file, `#!/bin/sh\nexec "${process.execPath}" "${STUB}" ${harness} "$@"\n`)
      chmodSync(file, 0o755)
    }
  },
  respond: (request, res, index, context) => respond(context.workspace)(request, res),
})
const { workspace } = web.context
let browser
try {
  const opened = (await web.call('workspace.create', { path: workspace })).value
  const workspaceId = opened.workspace?.id ?? opened.id
  const chat = async agentPreset => (await web.call('session.create', { cwd: workspace, workspaceId, agentPreset })).value.sessionId
  const items = async () => (await web.call('session.list', {})).value.items
  const itemOf = async id => (await items()).find(item => item.sessionId === id)
  const say = async (sessionId, words) => {
    const prompted = await web.call('session.prompt', { sessionId, content: [{ type: 'text', text: words }] })
    assert.equal(prompted.ok, true, JSON.stringify(prompted))
  }
  const run = async (sessionId, words) => {
    delete answers[words]
    await say(sessionId, words)
    await until(async () => answers[words] !== undefined && !(await itemOf(sessionId)).running, `${words} to end`)
    for (const answer of answers[words]) console.log(`${words} <- ${answer.replaceAll(workspace, 'WORKSPACE').slice(0, 700)}\n`)
    return answers[words]
  }

  const { presets } = (await web.call('agentPreset.list', {})).value
  assert.deepEqual(presets.filter(preset => preset.broken !== undefined).map(preset => preset.id), ['absent'])
  assert.match(presets.find(preset => preset.id === 'absent').broken, /^Absent agent is not installed on this computer: /)

  const root = await chat('superagent')
  const first = await run(root, 'ROOT START')
  assert.deepEqual(JSON.parse(first[0]).backends.map(({ name, installed }) => [name, installed]), [['freddie', true], ['claude', true], ['codex', true], ['opencode', true], ['absent', false]])
  assert.match(first[1], /^registered peer inside \(freddie\): session /)
  for (const [index, name] of OUTSIDE.entries()) assert.match(first[2 + index], new RegExp(`^registered peer ${name} \\(${name}\\): session peer-${name}-`))
  assert.match(first[5], /no harness named nope; harnesses: claude, codex, opencode, absent/)
  assert.match(first[6], /peer claude already works in/)
  assert.match(first[7], /Absent agent is not installed on this computer: .*no-such-agent/)
  assert.match(first[8], /exit code 0\nthe inside peer finished/)
  for (const [index, name] of OUTSIDE.entries()) assert.match(first[9 + index], new RegExp(`exit code 0\\nResult was: .*hello-${name}`))
  const { peers } = JSON.parse(first[12])
  assert.deepEqual(peers.map(peer => [peer.name, peer.backend, peer.busy, peer.turns, peer.lastTurn.exitCode]), [['inside', 'freddie', false, 1, 0], ...OUTSIDE.map(name => [name, name, false, 1, 0])])
  assert.deepEqual(JSON.parse(first[13]).peers, peers)
  assert.equal(JSON.parse(first[14]).entries[1].prompt, 'RUN: echo hello-claude')
  assert.equal(JSON.parse(first[15]).stopped, false)

  const launched = await run(root, 'ROOT PARALLEL')
  for (const [index, name] of OUTSIDE.entries()) assert.match(launched[index], new RegExp(`^peer ${name} works on it`))
  await until(async () => notices.length === OUTSIDE.length && !(await itemOf(root)).running, 'three notices')
  for (const notice of notices) console.log(`notice <- ${notice}\n`)
  for (const name of OUTSIDE) assert.ok(notices.some(notice => new RegExp(`^Peer ${name} ended its turn with exit code 0\\.\\nEcho 2: .*parallel ${name}`, 's').test(notice)), name)

  await web.restart()
  const resumed = await run(root, 'ROOT RESUME')
  for (const [index, name] of OUTSIDE.entries()) {
    assert.match(resumed[index], /Echo 3: .*after the restart/s)
    const { conversations } = JSON.parse(resumed[OUTSIDE.length + index])
    assert.equal(conversations.length, 1, name)
  }

  const other = await chat('superagent')
  const adopted = await run(other, 'ROOT ADOPT')
  assert.match(adopted[2], /Echo 4: .*from another root/s)

  const direct = await chat('codex')
  await say(direct, 'typed by the user')
  await until(async () => (await itemOf(direct)).running === false && (await itemOf(direct)).blank === false, 'the direct chat')

  browser = await chromium.launch({ args: ['--no-sandbox'], ...process.env.CHROME_BIN === undefined ? {} : { executablePath: process.env.CHROME_BIN } })
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 } })
  const pageErrors = []
  page.on('pageerror', error => pageErrors.push(String(error)))
  await page.goto(web.base)
  const tree = page.locator(`[data-superagent-root="${root}"]`)
  await tree.waitFor({ timeout: 60000 })
  assert.deepEqual(await tree.locator('[data-superagent-backend]').evaluateAll(rows => rows.map(row => row.dataset.superagentBackend)), ['claude', 'codex', 'freddie', 'opencode'])

  await tree.locator('[data-superagent-backend="claude"]').click()
  await say(root, 'ROOT ASK')
  await page.getByRole('button', { name: 'Allow once' }).waitFor({ timeout: 60000 })
  if (process.env.SHOT !== undefined) await page.screenshot({ path: join(process.env.SHOT, 'backends-ask.png') })
  await page.getByRole('button', { name: 'Allow once' }).click()
  await until(async () => !(await itemOf(root)).running, 'the approved call')
  console.log(`ROOT ASK <- ${answers['ROOT ASK'][0]}\n`)
  assert.match(answers['ROOT ASK'][0], /exit code 0\nResult was: /)

  const peer = peers.find(candidate => candidate.name === 'claude').session
  await say(root, 'ROOT CANCEL')
  await page.getByText(/slow 1/).first().waitFor({ timeout: 60000 })
  assert.equal(stragglers(STUB).length, 1)
  assert.equal((await web.call('session.cancel', { sessionId: root, confirm: true })).ok, true)
  await until(async () => !(await itemOf(root)).running && !(await itemOf(peer)).running, 'the cancelled turns to end')
  await until(() => stragglers(STUB).length === 0, 'the claude process to end')
  await say(peer, 'typed into the peer')
  await page.getByRole('paragraph').filter({ hasText: 'Echo 7: ' }).waitFor({ timeout: 60000 })
  await page.getByRole('button', { name: /claude default/ }).waitFor({ timeout: 60000 })
  if (process.env.SHOT !== undefined) await page.screenshot({ path: join(process.env.SHOT, 'backends-tree.png') })
  assert.deepEqual(pageErrors, [])
} finally {
  await browser?.close()
  await web.stop()
}
console.log('superagent-backends: one root chat drives a Freddie peer and claude, codex and opencode peers')
