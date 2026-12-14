import '@freddie/freddie-runtime-node/install-node'
import assert from 'node:assert/strict'
import { resolveProvider } from 'gm-lib'
import { fakeSettings, scriptedProvider, toolMessages } from 'gm-lib/testing'
import { GmEngine } from '../src/engine.js'

const provider = scriptedProvider([
  { text: 'reading', tools: [{ id: 'call_1', name: 'read', args: { file_path: 'a.txt' } }], usage: { prompt_tokens: 100, completion_tokens: 10, prompt_tokens_details: { cached_tokens: 40 } } },
  { text: 'done' },
])
const events = []
const session = { append(type, data) { events.push({ type, data }); return { seq: events.length } } }
const engine = new GmEngine({ routeFor: async () => ({ provider: resolveProvider(fakeSettings()), apiKey: 'k' }), transport: provider.fetch })
const result = await engine.step({
  request: { provider: 'fake', model: 'fake/model', system: 's', messages: [{ role: 'user', content: [{ type: 'text', text: 'go' }] }], tools: [{ name: 'read', description: 'r', parameters: { type: 'object' } }] },
  turn: 1,
  step: 1,
  session,
  signal: undefined,
  runToolCall: async () => ({ content: 'file body' }),
  compact: async () => undefined,
  headerFor: async () => undefined,
})
assert.deepEqual(result, { kind: 'completed' })
assert.equal(provider.requests.length, 2)
assert.deepEqual(toolMessages(provider.requests[1].body).map(message => message.content), ['file body'])
const chunks = events.filter(event => event.type === 'assistant/chunk').map(event => event.data.chunk)
const pieces = chunks.filter(chunk => chunk.type === 'tool-call-delta')
assert.ok(pieces.length >= 2, 'tool arguments stream as pieces')
assert.equal(pieces.map(piece => piece.argumentsDelta).join(''), '{"file_path":"a.txt"}')
const usage = chunks.find(chunk => chunk.type === 'usage').usage
assert.equal(usage.inputTokens, 60, 'prompt tokens exclude the cached 40')
assert.equal(usage.cacheReadTokens, 40)
assert.deepEqual(events.filter(event => event.type.startsWith('step/')).map(event => event.type), ['step/end', 'step/start'])
const overflow = scriptedProvider([{ status: 400, error: 'This model\'s maximum context length is 1000 tokens' }])
const overflowEngine = new GmEngine({ routeFor: async () => ({ provider: resolveProvider(fakeSettings()), apiKey: 'k' }), transport: overflow.fetch })
await assert.rejects(() => overflowEngine.call({ provider: resolveProvider(fakeSettings()), apiKey: 'k', messages: [{ role: 'user', content: 'x' }], tools: [] }), error => error.code === 'CONTEXT_WINDOW_EXCEEDED' && error.failure.status === 400)
console.log('engine over gm-lib: streamed arguments, cached tokens subtracted, tool result returned, two requests, context overflow classified')
