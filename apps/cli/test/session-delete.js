import { existsSync, mkdirSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { reply } from './support/harness.js'
import { startWeb } from './support/web.js'

const problems = []
const note = (ok, message) => { if (!ok) problems.push(message) }
const text = message => (typeof message.content === 'string' ? message.content : JSON.stringify(message.content))
const firstUser = request => text(request.messages.find(message => message.role === 'user') ?? { content: '' })
const steps = request => request.messages.filter(message => message.role === 'assistant' && message.tool_calls !== undefined).length
const lastUserAt = request => request.messages.findLastIndex(message => message.role === 'user')
const turnSteps = request => request.messages.slice(lastUserAt(request)).filter(message => message.role === 'assistant' && message.tool_calls !== undefined).length
const lastUserText = request => text(request.messages[lastUserAt(request)])
let statusText = ''
let peerDirs = {}

const respond = (request, res) => {
  if (!Array.isArray(request.tools)) return reply(res, { text: 'Title' })
  const task = firstUser(request)
  if (task.includes('CHILD-TASK')) return reply(res, { text: 'CHILD-DONE' })
  if (task.includes('SPAWN-PARENT')) {
    if (steps(request) > 0) return reply(res, { text: 'PARENT-DONE' })
    return reply(res, { text: 'spawning', toolCalls: [0, 1, 2].map(n => ['subagent', { description: `child ${n}`, prompt: `CHILD-TASK ${n}` }]) })
  }
  if (task.includes('SUPER-ROOT')) {
    if (lastUserText(request).includes('SUPER-STATUS')) {
      if (turnSteps(request) === 0) return reply(res, { text: 'reading', toolCalls: [['status', {}]] })
      statusText = text(request.messages.findLast(message => message.role === 'tool'))
      return reply(res, { text: 'STATUS-DONE' })
    }
    const n = steps(request)
    if (n === 0) return reply(res, { text: 'opening', toolCalls: [['start', { name: 'alpha', dir: peerDirs.alpha }], ['start', { name: 'beta', dir: peerDirs.beta }]] })
    if (n === 1) return reply(res, { text: 'instructing', toolCalls: [['instruct', { name: 'alpha', prompt: 'SPAWN-PARENT please' }], ['instruct', { name: 'beta', prompt: 'hello beta' }]] })
    return reply(res, { text: 'ROOT-DONE' })
  }
  if (task.includes('SLOW')) return void setTimeout(() => reply(res, { text: 'SLOW-DONE' }), 5000)
  return reply(res, { text: 'ok' })
}

const web = await startWeb({
  respond,
  prepare: ({ work }) => {
    peerDirs = { alpha: join(work, 'alpha'), beta: join(work, 'beta') }
    mkdirSync(peerDirs.alpha)
    mkdirSync(peerDirs.beta)
  },
  overlays: [
    '- id: agent-team\n  disabled: true\n\n- id: tool-agent-team\n  disabled: true\n\n- id: tool-subagent-control\n  disabled: false\n\n- id: tool-subagent-list-agents\n  disabled: false\n\n- id: tool-subagent\n  disabled: false\n  config:\n    provider: spawn\n    toolName: subagent\n    backgroundMode: continuable\n    maxChildren: 3\n    idleRetireMs: 0\n',
  ],
})

const logIds = () => {
  const root = join(web.context.work, 'home', 'sessions')
  if (!existsSync(root)) return []
  const find = dir => readdirSync(dir, { withFileTypes: true }).flatMap(entry => (entry.isDirectory() ? find(join(dir, entry.name)) : entry.name === 'session.jsonl' ? [join(dir, entry.name)] : []))
  return find(root).map(file => JSON.parse(readFileSync(file, 'utf8').split('\n')[0]).id)
}
const listed = async () => (await web.call('session.list', {})).value.items.map(item => item.sessionId)
const workspaceSessions = async () => (await web.call('workspace.list', {})).value.items.flatMap(workspace => workspace.sessionIds)
let workspaceId
const make = async (sessionId, prompt, extra = {}) => {
  workspaceId ??= (await web.call('workspace.create', { path: web.context.workspace })).value.workspace.workspaceId
  const created = await web.call('session.create', { sessionId, workspaceId, ...extra })
  note(created.ok, `create ${sessionId}: ${JSON.stringify(created)}`)
  const sent = await web.call('session.prompt', { sessionId, content: [{ type: 'text', text: prompt }] })
  note(sent.ok, `prompt ${sessionId}: ${JSON.stringify(sent)}`)
}
const settle = async (sessionId) => {
  await web.idle(sessionId)
  await new Promise(resolve => setTimeout(resolve, 600))
}
const results = {}

try {
  await make('plain-a', 'hello a')
  await make('plain-b', 'hello b')
  await settle('plain-a')
  await settle('plain-b')
  note(logIds().includes('plain-a') && logIds().includes('plain-b'), `logs before delete: ${logIds()}`)
  note((await workspaceSessions()).includes('plain-a'), 'the workspace accounts the session before delete')
  const archived = await web.call('workspace.archiveSession', { sessionId: 'plain-a' })
  note(archived.ok, 'archive plain-a')

  const missing = await web.call('session.delete', { sessionId: 'no-such-session' })
  note(!missing.ok && missing.error.code === 'session-not-found', `unknown id: ${JSON.stringify(missing)}`)
  const malformed = await web.call('session.delete', { sessionId: 'plain-a', cascade: 'yes' })
  note(!malformed.ok && malformed.error.code === 'bad-request', `non-boolean cascade: ${JSON.stringify(malformed)}`)

  const removed = await web.call('session.delete', { sessionId: 'plain-a' })
  note(removed.ok && removed.value.deletedSessionIds.join() === 'plain-a', `delete plain-a: ${JSON.stringify(removed)}`)
  note(!(await listed()).includes('plain-a') && (await listed()).includes('plain-b'), `session.list after delete: ${await listed()}`)
  note(!logIds().includes('plain-a') && logIds().includes('plain-b'), `logs after delete: ${logIds()}`)
  note(!(await workspaceSessions()).includes('plain-a'), 'the workspace no longer accounts the deleted session')
  const workspaces = (await web.call('workspace.list', {})).value
  note(!workspaces.archivedSessionIds.includes('plain-a'), 'the archive set no longer names the deleted session')
  results['plain delete'] = 'list, log, workspace and archive set drop it'

  await web.restart()
  note(!(await listed()).includes('plain-a') && (await listed()).includes('plain-b'), `session.list after restart: ${await listed()}`)
  note(!(await workspaceSessions()).includes('plain-a'), 'a restart does not bring the deleted session back into the workspace')
  results['restart'] = 'stays gone'

  await make('slow-one', 'SLOW please')
  for (let waited = 0; waited < 20000; waited += 100) {
    const item = (await web.call('session.list', {})).value.items.find(entry => entry.sessionId === 'slow-one')
    if (item?.running === true) break
    await new Promise(resolve => setTimeout(resolve, 100))
  }
  const busy = await web.call('session.delete', { sessionId: 'slow-one' })
  note(!busy.ok && busy.error.code === 'session-running', `delete while running: ${JSON.stringify(busy)}`)
  note((await listed()).includes('slow-one'), 'a refused delete leaves the session listed')
  await settle('slow-one')
  const afterIdle = await web.call('session.delete', { sessionId: 'slow-one' })
  note(afterIdle.ok, `delete once idle: ${JSON.stringify(afterIdle)}`)
  results['running'] = `refused with ${busy.error?.code}, deleted once idle`

  await make('parent-one', 'SPAWN-PARENT go')
  await settle('parent-one')
  await new Promise(resolve => setTimeout(resolve, 1500))
  const family = (await web.call('session.list', {})).value.items.filter(item => item.parentSessionId === 'parent-one')
  note(family.length === 3, `the parent owns ${family.length} child sessions`)
  const childIds = family.map(item => item.sessionId)
  const refused = await web.call('session.delete', { sessionId: 'parent-one' })
  note(!refused.ok && refused.error.code === 'session-has-children' && refused.error.details.childCount === 3, `parent without cascade: ${JSON.stringify(refused)}`)
  note(logIds().includes('parent-one') && childIds.every(id => logIds().includes(id)), 'a refused cascade leaves every log')
  const one = await web.call('session.delete', { sessionId: childIds[0] })
  note(one.ok && one.value.deletedSessionIds.join() === childIds[0], `a child deletes on its own: ${JSON.stringify(one)}`)
  const cascade = await web.call('session.delete', { sessionId: 'parent-one', cascade: true })
  note(cascade.ok && cascade.value.deletedSessionIds.length === 3 && cascade.value.deletedSessionIds.at(-1) === 'parent-one', `cascade: ${JSON.stringify(cascade)}`)
  note(![ 'parent-one', ...childIds ].some(id => logIds().includes(id)), `logs after cascade: ${logIds()}`)
  const afterCascade = await listed()
  note(![ 'parent-one', ...childIds ].some(id => afterCascade.includes(id)), `list after cascade: ${afterCascade}`)
  await make('root-one', 'SUPER-ROOT go', { agentPreset: 'superagent' })
  await settle('root-one')
  await new Promise(resolve => setTimeout(resolve, 1500))
  const peersOf = async () => (await web.call('session.list', {})).value.items.filter(item => item.parentSessionId === 'root-one')
  const peerSessions = await peersOf()
  const alpha = peerSessions.find(item => item.sessionId.startsWith('peer-alpha'))?.sessionId
  const beta = peerSessions.find(item => item.sessionId.startsWith('peer-beta'))?.sessionId
  note(alpha !== undefined && beta !== undefined, `the root opened two peers: ${peerSessions.map(item => item.sessionId)}`)
  const alphaKids = (await web.call('session.list', {})).value.items.filter(item => item.parentSessionId === alpha).map(item => item.sessionId)
  note(alphaKids.length === 3, `peer alpha owns ${alphaKids.length} subagents`)
  const readStatus = async () => {
    statusText = ''
    const sent = await web.call('session.prompt', { sessionId: 'root-one', content: [{ type: 'text', text: 'SUPER-STATUS please' }] })
    note(sent.ok, `status prompt: ${JSON.stringify(sent)}`)
    for (let waited = 0; waited < 30000 && statusText === ''; waited += 200) await new Promise(resolve => setTimeout(resolve, 200))
    await settle('root-one')
    return statusText
  }
  const before = await readStatus()
  note(before.includes('alpha') && before.includes('beta'), `status lists both peers before deletion: ${before.slice(0, 200)}`)
  const peerBare = await web.call('session.delete', { sessionId: alpha })
  note(!peerBare.ok && peerBare.error.code === 'session-has-children' && peerBare.error.details.childCount === 3, `peer without cascade: ${JSON.stringify(peerBare)}`)
  const peerGone = await web.call('session.delete', { sessionId: alpha, cascade: true })
  note(peerGone.ok && peerGone.value.deletedSessionIds.length === 4 && peerGone.value.deletedSessionIds.at(-1) === alpha, `peer cascade: ${JSON.stringify(peerGone)}`)
  const afterPeer = await readStatus()
  note(!afterPeer.includes('alpha') && afterPeer.includes('beta'), `status drops the deleted peer: ${afterPeer.slice(0, 200)}`)
  note(![alpha, ...alphaKids].some(id => logIds().includes(id)), 'the peer and its subagents have no log')
  results['superagent peer'] = 'refused without cascade, cascade removed the peer with its 3 subagents, status drops it'

  await web.restart()
  const after = await listed()
  note(![ 'parent-one', ...childIds, 'slow-one', 'plain-a', alpha, ...alphaKids ].some(id => after.includes(id)) && after.includes('plain-b') && after.includes(beta), `after the final restart: ${after}`)
  const restarted = await readStatus()
  note(!restarted.includes('alpha') && restarted.includes('beta'), `a restart does not bring the deleted peer back: ${restarted.slice(0, 200)}`)
  const rootGone = await web.call('session.delete', { sessionId: 'root-one', cascade: true })
  note(rootGone.ok && rootGone.value.deletedSessionIds.join() === [beta, 'root-one'].join(), `root cascade: ${JSON.stringify(rootGone)}`)
  note(!(await listed()).some(id => id === 'root-one' || id === beta), 'the root and its remaining peer are gone')
  results['superagent root'] = 'a restart keeps the deleted peer gone; deleting the root cascades over the remaining peer'
  results['cascade'] = `parent with 3 children: refused, one child alone, then cascade removed ${cascade.value?.deletedSessionIds?.length}`
} catch (error) {
  console.log(web.output().slice(-3000))
  throw error
} finally {
  await web.stop()
}

if (problems.length > 0) {
  console.log(`SESSION_DELETE_FAILED ${JSON.stringify(problems)}`)
  process.exit(1)
}
console.log(`session-delete: ${JSON.stringify(results)}`)
process.exit(0)
