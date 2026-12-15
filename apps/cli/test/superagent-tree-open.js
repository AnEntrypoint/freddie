import { mkdirSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { reply } from './support/harness.js'
import { startWeb } from './support/web.js'

const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE ?? 'playwright')

const text = message => (typeof message.content === 'string' ? message.content : JSON.stringify(message.content))
const firstUser = request => text(request.messages.find(message => message.role === 'user') ?? { content: '' })
const rounds = request => request.messages.filter(message => message.role === 'assistant' && message.tool_calls !== undefined).length

const rootPlan = workspace => [
  [['start', { name: 'proj-a', dir: join(workspace, 'pa') }], ['start', { name: 'proj-b', dir: join(workspace, 'pb') }]],
  [['instruct', { name: 'proj-a', prompt: 'PEER-A report' }], ['instruct', { name: 'proj-b', prompt: 'PEER-B report' }]],
]

const respond = (workspace) => (request, res) => {
  if (!Array.isArray(request.tools)) return reply(res, { text: 'Title' })
  const first = firstUser(request)
  const step = rounds(request)
  if (first.startsWith('ROOT')) {
    const calls = rootPlan(workspace)[step]
    return reply(res, calls === undefined ? { text: 'root done' } : { text: `root ${step}`, toolCalls: calls })
  }
  if (first.startsWith('PEER')) return reply(res, { text: `${first.slice(0, 6)} finished` })
  return reply(res, { text: 'plain reply' })
}

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))
const until = async (probe, timeoutMs, label) => {
  for (let waited = 0; waited < timeoutMs; waited += 250) {
    const value = await probe()
    if (value) return value
    await sleep(250)
  }
  throw new Error(`timed out waiting for ${label}`)
}

const web = await startWeb({
  overlays: ["- id: session-query-sqlite\n  disabled: true\n\n- id: tool-session-query\n  disabled: true\n\n- insert:\n    - id: session-query\n      name: '@freddie/freddie-session-query'\n"],
  prepare: ({ workspace }) => {
    for (const name of ['pa', 'pb']) {
      mkdirSync(join(workspace, name))
      writeFileSync(join(workspace, name, 'AGENTS.md'), '# project\n')
    }
  },
  respond: (request, res, index, context) => respond(context.workspace)(request, res),
})
const problems = []
let browser
try {
  const workspace = (await web.call('workspace.create', { path: web.context.workspace })).value
  const workspaceId = workspace.workspace?.id ?? workspace.id
  const root = (await web.call('session.create', { cwd: web.context.workspace, workspaceId, agentPreset: 'superagent' })).value.sessionId
  const prompted = await web.call('session.prompt', { sessionId: root, content: [{ type: 'text', text: 'ROOT open both projects' }] })
  if (!prompted.ok) throw new Error(`prompt: ${JSON.stringify(prompted)}`)
  const items = await until(async () => {
    const { value } = await web.call('session.list', {})
    const peers = value.items.filter(item => item.parentSessionId === root && item.origin !== 'subagent')
    return peers.length === 2 && value.items.every(item => !item.running && !item.blank) ? value.items : undefined
  }, 90000, 'the root and two peers to settle')
  const archivedPeer = items.find(item => item.parentSessionId === root)
  const archived = await web.call('workspace.archiveSession', { sessionId: archivedPeer.sessionId })
  if (!archived.ok) throw new Error(`archive: ${JSON.stringify(archived)}`)

  browser = await chromium.launch({ headless: !process.env.DISPLAY, args: ['--no-sandbox'], ...process.env.CHROME_BIN === undefined ? {} : { executablePath: process.env.CHROME_BIN } })
  const page = await (await browser.newContext({ viewport: { width: 1400, height: 900 }, deviceScaleFactor: 1 })).newPage()
  const pageErrors = []
  page.on('pageerror', error => pageErrors.push(String(error)))
  await page.goto(web.base)
  await page.waitForSelector('[data-superagent-node="root"]', { timeout: 60000 })
  await sleep(3000)

  const listed = await page.evaluate(() => [...document.querySelectorAll('[data-superagent-node]')].map(node => ({ kind: node.dataset.superagentNode, id: node.dataset.nodeId })))
  if (listed.some(row => row.id === archivedPeer.sessionId)) problems.push(`the Superagent tree lists the archived peer ${archivedPeer.sessionId}`)
  const expected = items.filter(item => item.sessionId !== archivedPeer.sessionId)
  for (const item of expected) {
    if (!listed.some(row => row.id === item.sessionId)) problems.push(`the Superagent tree misses ${item.sessionId}`)
  }

  for (const row of listed) {
    const handle = page.locator(`[data-superagent-node][data-node-id="${row.id}"]`)
    await handle.scrollIntoViewIfNeeded()
    await handle.click()
    const opened = await until(async () => page.evaluate(id => document.querySelector(`[data-superagent-node][data-node-id="${id}"]`)?.getAttribute('aria-selected') === 'true'
      && !/Choose a workspace to start/.test(document.body.innerText), row.id), 8000, `${row.kind} ${row.id} to open`).catch(() => false)
    if (!opened) problems.push(`clicking the ${row.kind} row ${row.id} opened nothing`)
  }
  if (pageErrors.length > 0) problems.push(`page errors: ${pageErrors.join(' | ').slice(0, 300)}`)
  console.log(JSON.stringify({ rows: listed.map(row => `${row.kind}:${row.id.slice(0, 13)}`), archivedPeer: archivedPeer.sessionId.slice(0, 13) }))
} finally {
  await browser?.close()
  await web.stop()
}

if (problems.length > 0) {
  console.log(`SUPERAGENT_TREE_OPEN_FAILED ${JSON.stringify(problems)}`)
  process.exit(1)
}
console.log('superagent-tree-open: every listed row opens its conversation and an archived peer is not listed')
