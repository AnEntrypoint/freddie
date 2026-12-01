import { check, collapse, reply, runCli } from './support/harness.js'

const mentions = (request, text) => request.messages.some(message => String(message.content).includes(text))
const result = await runCli({
  fx: true,
  permissionMode: 'yolo',
  args: () => ['--profile', 'headless', 'delegate the work'],
  respond: (request, res) => {
    if (!request.tools) return reply(res, { text: 'Title' })
    if (mentions(request, 'CHILD-TASK') && !mentions(request, 'delegate the work')) return setTimeout(() => reply(res, { text: 'CHILD-ANSWER' }), 1500)
    const toolMessages = request.messages.filter(message => message.role === 'tool').length
    if (toolMessages === 0) return reply(res, { text: 'delegating', toolCalls: [['spawn_teammate', { name: 'child-one', description: 'do child work', prompt: 'CHILD-TASK: say something' }]] })
    if (toolMessages === 1) return reply(res, { toolCalls: [['wait_agent', { timeout_ms: 10000 }]] })
    return reply(res, { text: 'PARENT-DONE' })
  },
})
const child = result.sessions.find(events => events.some(event => event.type === 'subagent/descriptor')) ?? []
const parent = result.sessions.find(events => events !== child) ?? []
const ids = new Map()
const scrub = text => String(text).replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g, id => {
  if (!ids.has(id)) ids.set(id, `ID${ids.size + 1}`)
  return ids.get(id)
})
const toolText = (events, type) => events.filter(event => event.type === type).map(event => scrub(event.data.message?.content?.[0]?.content?.map(part => part.text).join('') ?? ''))
const stable = text => {
  try {
    const parsed = JSON.parse(text)
    if (parsed.member !== undefined) return { member: { ...parsed.member, status: 'racy' } }
    return parsed.timedOut === undefined ? text : { timedOut: parsed.timedOut }
  } catch {
    return text
  }
}
const parentRequests = result.requests.filter(request => request.tools && !mentions(request, 'CHILD-TASK') || mentions(request, 'delegate the work'))
const childRequest = result.requests.find(request => request.tools && mentions(request, 'CHILD-TASK') && !mentions(request, 'delegate the work'))
const parentTools = new Set(parentRequests.find(request => request.tools)?.tools.map(tool => tool.function.name))
const lastParent = parentRequests.at(-1)
const observed = {
  stdout: result.stdout,
  sessions: result.sessions.length,
  parentEvents: collapse(parent, event => event.type.startsWith('session/title')).map(({ type, count }) => (count > 1 ? `${type} x${count}` : type)),
  childEvents: collapse(child, event => event.type.startsWith('session/title')).map(({ type, count }) => (count > 1 ? `${type} x${count}` : type)),
  parentToolResults: toolText(parent, 'tool/result').map(stable),
  childDescriptor: child.find(event => event.type === 'subagent/descriptor')?.data === undefined ? null : Object.keys(child.find(event => event.type === 'subagent/descriptor').data).sort(),
  childOnlyTools: (childRequest?.tools ?? []).map(tool => tool.function.name).filter(name => !parentTools.has(name)),
  childToolCount: childRequest?.tools.length ?? null,
  childPromptReachedChild: childRequest === undefined ? null : mentions(childRequest, 'CHILD-TASK: say something'),
  finalParentRequestRoles: lastParent?.messages.map(message => message.role) ?? null,
  finalParentRequestReportsChild: lastParent === undefined ? null : scrub(lastParent.messages.at(-1).content),
}
result.cleanup()
const chunkRuns = types => types.map(type => type.replace(/^assistant\/chunk x\d+$/, 'assistant/chunk'))
observed.parentEvents = chunkRuns(observed.parentEvents)
observed.childEvents = chunkRuns(observed.childEvents)
observed.finalParentRequestReportsChild = observed.finalParentRequestReportsChild?.replace(/\n+/g, '')
check('subagents-turn', new URL('./subagents-turn-fixture.json', import.meta.url), observed, result)
