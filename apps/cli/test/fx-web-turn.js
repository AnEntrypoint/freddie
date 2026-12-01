import { writeFileSync } from 'node:fs'
import { check, collapse, reply } from './support/harness.js'
import { startWeb } from './support/web.js'

const web = await startWeb({
  fx: true,
  permissionMode: 'auto',
  prepare: ({ workspace }) => writeFileSync(`${workspace}/n.txt`, 'web notes\n'),
  respond: (request, res, index, { workspace }) => {
    if (!request.tools) return reply(res, { text: 'Web title' })
    if (!request.messages.some(message => message.role === 'tool')) return reply(res, { text: 'reading', toolCalls: [['read', { file_path: `${workspace}/n.txt` }]] })
    return reply(res, { text: 'WEB-DONE' })
  },
})
async function drive() {
  const { workspace, work } = web.context
  const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g
  const scrub = value => JSON.parse(JSON.stringify(value).replaceAll(workspace, 'WORKSPACE').replaceAll(work, 'WORK').replace(UUID, 'ID'))
  const keys = value => Object.keys(value).sort()
  const isTitle = event => event.type.startsWith('session/title')
  const unwrap = (result) => {
    if (!result.ok) return { error: { code: result.error.code, message: scrub(result.error.message) } }
    return result.value
  }

  const describe = unwrap(await web.call('host.describe', {}))
  const created = unwrap(await web.call('session.create', { cwd: workspace }))
  const sessionId = created.sessionId
  const prompt = unwrap(await web.call('session.prompt', { sessionId, content: [{ type: 'text', text: 'read the web notes' }] }))
  const item = await web.idle(sessionId)
  const history = unwrap(await web.call('session.history', { sessionId }))
  const events = history.events.filter(entry => !isTitle(entry.event))
  const views = history.events.filter(entry => entry.view !== undefined).map(entry => scrub({ type: entry.event.type, view: entry.view }))
  const rename = unwrap(await web.call('session.rename', { sessionId, title: 'Renamed title' }))
  const listed = unwrap(await web.call('session.list', {}))
  const forked = unwrap(await web.call('session.fork', { sessionId }))
  const forkHistory = forked.sessionId === undefined ? undefined : unwrap(await web.call('session.history', { sessionId: forked.sessionId }))
  const models = unwrap(await web.call('session.models', { sessionId }))
  const cancel = unwrap(await web.call('session.cancel', { sessionId }))
  const missing = unwrap(await web.call('session.prompt', { sessionId: 'nope', content: [{ type: 'text', text: 'x' }] }))
  const notArray = unwrap(await web.call('session.prompt', { sessionId, content: 'x' }))
  const projections = history.projections?.values ?? {}

  const sourceLabel = source => (source.kind === 'plugin' ? `plugin:${source.plugin}` : source.kind)

  const observed = {
    describe: { keys: keys(describe), cwd: scrub(describe.cwd), provider: describe.provider, attachedSessions: describe.attachedSessions },
    createKeys: keys(created),
    agentPreset: created.agentPreset,
    prompt,
    idleItem: { keys: keys(item), running: item.running, errored: item.errored, blank: item.blank, agentAvailable: item.agentAvailable },
    historyKeys: keys(history),
    eventTypes: collapse(events.map(entry => entry.event)).map(({ type, count }) => (count > 1 ? `${type} x${count}` : type)),
    userMessageSources: events.filter(entry => entry.event.type === 'user/message').map(entry => sourceLabel(entry.event.data.source)),
    views,
    projectionKeys: keys(projections),
    turnOutline: scrub(projections.turnOutline),
    sessionStatsKeys: keys(projections.sessionStats ?? {}),
    rename: { title: rename.title, seqIsNumber: typeof rename.seq === 'number' },
    listedTitle: listed.items.find(entry => entry.sessionId === sessionId)?.projections?.values?.title ?? null,
    forkKeys: keys(forked),
    forkEventTypes: forkHistory === undefined ? null : collapse(forkHistory.events.filter(entry => !isTitle(entry.event)).map(entry => entry.event)).map(({ type, count }) => (count > 1 ? `${type} x${count}` : type)),
    models: { current: models.current, routable: models.routable, groupIds: models.groups?.map(group => group.id) },
    cancel,
    missing,
    notArray,
    modelRequests: web.requests.filter(request => request.tools).length,
  }
  return { observed: scrub(observed), result: { code: 0, stderr: web.output() } }
}

let outcome
try {
  outcome = await drive()
} finally {
  await web.stop()
}
outcome.observed.eventTypes = outcome.observed.eventTypes.map(type => type.replace(/^assistant\/chunk x\d+$/, 'assistant/chunk'))
outcome.observed.forkEventTypes = outcome.observed.forkEventTypes.map(type => type.replace(/^assistant\/chunk x\d+$/, 'assistant/chunk'))
check('web-turn', new URL('./fx-web-turn-fixture.json', import.meta.url), outcome.observed, outcome.result)
process.exit(0)
