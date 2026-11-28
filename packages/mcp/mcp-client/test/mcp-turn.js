import { fileURLToPath } from 'node:url'
import { check, collapse, reply, runCli } from '../../../../apps/cli/test/support/harness.js'

const SERVER = fileURLToPath(new URL('./echo-server.mjs', import.meta.url))
const CLIENT = fileURLToPath(new URL('../src/index.js', import.meta.url))
const overlay = `- insert:\n    - id: mcp-echo\n      name: '${CLIENT}'\n      config:\n        serverName: echo\n        transport: stdio\n        command: ${process.execPath}\n        args: ['${SERVER}']\n`
const result = await runCli({
  args: () => ['--profile', 'headless', 'use the echo server'],
  overlays: [overlay],
  respond: (request, res) => {
    if (!request.tools) return reply(res, { text: 'Title' })
    if (request.messages.every(message => message.role !== 'tool')) return reply(res, { toolCalls: [['mcp__echo__echo', { text: 'hello' }], ['mcp__echo__fail', {}]] })
    return reply(res, { text: 'MCP-DONE' })
  },
})
const events = result.sessions[0] ?? []
const offered = result.requests.find(request => request.tools)?.tools.filter(tool => tool.function.name.startsWith('mcp__')) ?? []
const results = new Map(events.filter(event => event.type === 'tool/result').map(event => [event.data.message.content[0].toolCallId, event.data.message.content[0]]))
const observed = {
  stdout: result.stdout,
  offeredTools: offered.map(tool => ({ name: tool.function.name, description: tool.function.description, parameters: tool.function.parameters })),
  results: [...results.values()].map(part => ({ callId: part.toolCallId, isError: part.isError, text: part.content.map(piece => piece.text).join('') })),
  eventTypes: collapse(events, event => event.type.startsWith('session/title')).map(({ type, count }) => (count > 1 ? `${type} x${count}` : type)),
}
result.cleanup()
check('mcp-turn', new URL('./mcp-turn-fixture.json', import.meta.url), observed, result)
