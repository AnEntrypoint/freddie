import { check, reply, runCli } from './support/harness.js'

const result = await runCli({
  fx: true,
  permissionMode: 'auto',
  args: () => ['--profile', 'headless', 'track three items'],
  respond: (request, res) => {
    if (!request.tools) return reply(res, { text: 'Title' })
    const done = request.messages.filter(message => message.role === 'tool').length
    if (done < 3) return reply(res, { toolCalls: [['todo_write', { todos: [{ content: 'item ' + done, status: 'pending' }] }]] })
    return reply(res, { text: 'HEADER-DONE' })
  },
})
const events = result.sessions[0] ?? []
const headers = events.filter(event => event.type === 'request/header').map(event => event.data.header)
const sent = result.requests.filter(request => request.tools)
const names = tools => tools.map(tool => tool.function?.name ?? tool.name)
const matches = (request, header) => request.model === header.config.model
  && request.max_tokens === header.config.maxTokens
  && request.reasoning_effort === header.config.reasoningEffort
  && request.messages[0]?.content === header.system
  && JSON.stringify(names(request.tools)) === JSON.stringify(names(header.tools ?? []))
const observed = {
  stdout: result.stdout,
  modelRequests: sent.length,
  headerEvents: headers.length,
  everyRequestMatchesLoggedHeader: sent.every(request => headers.some(header => matches(request, header))),
  everyHeaderIsSent: headers.every(header => sent.some(request => matches(request, header))),
}
result.cleanup()
check('request-header-turn', new URL('./fx-request-header-turn-fixture.json', import.meta.url), observed, result)
