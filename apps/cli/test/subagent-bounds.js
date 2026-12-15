import { check, reply, runCli } from './support/harness.js'

const text = message => (typeof message.content === 'string' ? message.content : JSON.stringify(message.content))
const isChild = request => request.messages.some(message => message.role === 'user' && text(message).includes('CHILD-TASK'))
const idOf = results => results.map(result => /started subagent (\S+)/.exec(result)?.[1]).filter(Boolean)

const SCRIPT = [
  ...[0, 1, 2, 3, 4].map(n => () => [['subagent', { description: `sweep ${n}`, prompt: `CHILD-TASK ${n}` }]]),
  () => [['list_agents', {}]],
  ids => [['close_agent', { subagent_id: ids[0] }]],
  () => [['list_agents', {}]],
  () => [['subagent', { description: 'sweep 5', prompt: 'CHILD-TASK 5' }]],
  () => [['list_agents', { include_closed: true }]],
  ids => [['send_message', { subagent_id: ids[0], message: 'again' }]],
  { delayMs: 6000, calls: () => [['list_agents', {}]] },
  ids => [['send_message', { subagent_id: ids[0], message: 'RESUME-CHILD' }]],
  { delayMs: 1500, calls: () => [['list_agents', { include_closed: true }]] },
]

const result = await runCli({
  args: () => ['--profile', 'headless', 'go'],
  overlays: [
    '- id: session-query-sqlite\n  disabled: true\n\n- id: tool-session-query\n  disabled: true\n',
    '- id: agent-team\n  disabled: true\n\n- id: tool-agent-team\n  disabled: true\n\n- id: tool-subagent-control\n  disabled: false\n\n- id: tool-subagent-list-agents\n  disabled: false\n\n- id: tool-subagent\n  disabled: false\n  config:\n    provider: spawn\n    toolName: subagent\n    backgroundMode: continuable\n    maxChildren: 3\n    idleRetireMs: 4000\n',
  ],
  respond: (request, res) => {
    if (!Array.isArray(request.tools)) return reply(res, { text: 'Title' })
    if (isChild(request)) {
      const resumed = request.messages.some(message => message.role === 'user' && text(message).includes('RESUME-CHILD'))
      return reply(res, { text: resumed ? 'CHILD-RESUMED-ANSWER' : 'CHILD-DONE' })
    }
    const step = request.messages.filter(message => message.role === 'assistant' && message.tool_calls !== undefined).length
    const results = request.messages.filter(message => message.role === 'tool').map(text)
    const entry = SCRIPT[step]
    if (entry === undefined) return reply(res, { text: 'PARENT-DONE' })
    const { delayMs = 0, calls } = typeof entry === 'function' ? { calls: entry } : entry
    setTimeout(() => reply(res, { text: `step ${step}`, toolCalls: calls(idOf(results)) }), delayMs)
  },
  timeoutMs: 120000,
})

const parent = result.sessions.find(events => events[0].parentSession === undefined) ?? []
const children = result.sessions.filter(events => events[0].origin === 'subagent')
const final = result.requests.filter(request => Array.isArray(request.tools) && !isChild(request)).at(-1)
const names = new Map()
const tag = value => String(value).replace(/\b[0-9a-f]{8}-[0-9a-f-]{27}\b/g, (id) => {
  if (!names.has(id)) names.set(id, `ID${names.size + 1}`)
  return names.get(id)
})
const calls = []
for (const message of final?.messages ?? []) {
  if (message.role === 'assistant' && message.tool_calls !== undefined) {
    for (const call of message.tool_calls) calls.push({ name: call.function.name, result: undefined, id: call.id })
  } else if (message.role === 'tool') {
    const call = calls.find(candidate => candidate.id === message.tool_call_id)
    if (call !== undefined) call.result = tag(text(message))
  }
}
const observed = {
  stdout: result.stdout,
  childSessions: children.length,
  calls: calls.map(({ name, result: output }) => ({ name, result: output })),
  retirements: parent.filter(event => event.type === 'subagent/retirement').map(event => ({ child: tag(event.data.childId), retired: event.data.retired, ignorable: event.ignorable })),
  resumedChildAnswerReachedParent: (final?.messages ?? []).some(message => message.role === 'user' && text(message).includes('CHILD-RESUMED-ANSWER')),
}
result.cleanup()
check('subagent-bounds', new URL('./subagent-bounds-fixture.json', import.meta.url), observed, result)
