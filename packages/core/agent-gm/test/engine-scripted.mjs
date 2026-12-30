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
const request = { provider: 'fake', model: 'fake/model', system: 's', messages: [{ role: 'user', content: [{ type: 'text', text: 'go' }] }], tools: [{ name: 'read', description: 'r', parameters: { type: 'object' } }] }
const result = await engine.step({
  request,
  turn: 1,
  step: 1,
  session,
  signal: undefined,
  runToolCall: async () => ({ content: 'file body' }),
  enterStep: async () => ({ kind: 'enter' }),
  headerFor: async () => ({ request }),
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
const entering = scriptedProvider([
  { text: 'reading', tools: [{ id: 'call_1', name: 'read', args: { file_path: 'a.txt' } }] },
  { text: 'done' },
])
const enteringEngine = new GmEngine({ routeFor: async () => ({ provider: resolveProvider(fakeSettings()), apiKey: 'k' }), transport: entering.fetch })
const steered = [...request.messages, { role: 'user', content: [{ type: 'text', text: 'also check b.txt' }] }]
await enteringEngine.step({ request, turn: 1, step: 1, session, signal: undefined, runToolCall: async () => ({ content: 'file body' }), enterStep: async () => ({ kind: 'enter', messages: steered }), headerFor: async () => ({ request }) })
assert.ok(JSON.stringify(entering.requests[1].body).includes('also check b.txt'), 'messages entered between replies reach the next request')
const rejecting = scriptedProvider([{ text: 'reading', tools: [{ id: 'call_1', name: 'read', args: { file_path: 'a.txt' } }] }])
const rejectingEngine = new GmEngine({ routeFor: async () => ({ provider: resolveProvider(fakeSettings()), apiKey: 'k' }), transport: rejecting.fetch })
assert.deepEqual(await rejectingEngine.step({ request, turn: 1, step: 1, session, signal: undefined, runToolCall: async () => ({ content: 'file body' }), enterStep: async () => ({ kind: 'reject' }), headerFor: async () => ({ request }) }), { kind: 'blocked' })
assert.equal(rejecting.requests.length, 1, 'a rejected step sends no further request')
const overflow = scriptedProvider([{ status: 400, error: 'This model\'s maximum context length is 1000 tokens' }])
const overflowEngine = new GmEngine({ routeFor: async () => ({ provider: resolveProvider(fakeSettings()), apiKey: 'k' }), transport: overflow.fetch })
await assert.rejects(() => overflowEngine.call({ provider: resolveProvider(fakeSettings()), apiKey: 'k', messages: [{ role: 'user', content: 'x' }], tools: [] }), error => error.code === 'CONTEXT_WINDOW_EXCEEDED' && error.failure.status === 400)
const seeing = scriptedProvider([
  { text: 'looking', tools: [{ id: 'call_2', name: 'read', args: {} }] },
  { text: 'seen' },
])
const stored = { a: Uint8Array.of(1, 2, 3), b: Uint8Array.of(4, 5, 6) }
const seeingEngine = new GmEngine({ routeFor: async () => ({ provider: resolveProvider(fakeSettings()), apiKey: 'k' }), transport: seeing.fetch, readImage: async ref => ({ ref: { ...ref, mediaType: 'image/jpeg' }, data: stored[ref.attachmentId] }) })
const picture = id => ({ type: 'image', attachment: { attachmentId: id } })
const history = [
  ...request.messages,
  { role: 'assistant', content: [{ type: 'tool-call', id: 'call_1', name: 'read', arguments: '{}' }] },
  { role: 'user', content: [{ type: 'tool-result', toolCallId: 'call_1', content: [{ type: 'text', text: 'earlier' }, picture('a')] }] },
]
await seeingEngine.step({ request: { ...request, messages: history }, turn: 1, step: 1, session, signal: undefined, runToolCall: async () => ({ content: [{ type: 'text', text: 'now' }, picture('b')] }), enterStep: async () => ({ kind: 'enter' }), headerFor: async () => ({ request }) })
const sent = seeing.requests.map(each => each.body.messages.flatMap(message => (Array.isArray(message.content) ? message.content.filter(part => part.type === 'image_url').map(part => part.image_url.url) : [])))
assert.deepEqual(sent, [['data:image/jpeg;base64,AQID'], ['data:image/jpeg;base64,AQID', 'data:image/jpeg;base64,BAUG']], 'pictures of earlier and new tool results reach the model')
console.log('engine over gm-lib: streamed arguments, cached tokens subtracted, tool result returned, two requests, entered messages forwarded, rejected step stops, context overflow classified, tool-result pictures sent as images')
