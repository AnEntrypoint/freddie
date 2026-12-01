import { createInterface } from 'node:readline'

const DRAFT07 = 'http://json-schema.org/draft-07/schema#'

const TOOLS = [
  {
    name: 'echo',
    description: 'Echo the text back',
    inputSchema: { type: 'object', properties: { text: { type: 'string', description: 'what to echo' } }, required: ['text'], $schema: DRAFT07 },
  },
  { name: 'fail', description: 'Always fails', inputSchema: { type: 'object', properties: {}, $schema: DRAFT07 } },
]

const send = message => process.stdout.write(`${JSON.stringify(message)}\n`)

const handlers = {
  initialize: request => ({ protocolVersion: request.params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: 'echo-server', version: '1.0.0' } }),
  ping: () => ({}),
  'tools/list': () => ({ tools: TOOLS }),
  'tools/call': ({ params }) => {
    if (params.name === 'echo') return { content: [{ type: 'text', text: `echo:${params.arguments.text}` }] }
    if (params.name === 'fail') return { isError: true, content: [{ type: 'text', text: 'boom from the server' }] }
    return { isError: true, content: [{ type: 'text', text: `unknown tool ${params.name}` }] }
  },
}

const lines = createInterface({ input: process.stdin })
for await (const line of lines) {
  if (line.trim() === '') continue
  const message = JSON.parse(line)
  if (message.id === undefined) continue
  const handler = handlers[message.method]
  if (handler === undefined) {
    send({ jsonrpc: '2.0', id: message.id, error: { code: -32601, message: `method not found: ${message.method}` } })
    continue
  }
  send({ jsonrpc: '2.0', id: message.id, result: handler(message) })
}
