import '@freddie/freddie-runtime-node/install-node'
import assert from 'node:assert/strict'
import { FINISH_KINDS, MessageRecorder } from '../src/recorder.js'

const source = { provider: 'gm-lib', model: 'streamed' }
const pieces = Array.from({ length: 50 }, (_, i) => (i === 0 ? '{"file_path": "a.txt"' : i === 49 ? '}' : `, "k${i}": ${i}`))
const args = pieces.join('')

const events = []
const session = { append(type, data, options) { events.push({ type, data, options }); return { seq: events.length } } }
const recorder = new MessageRecorder(session, 1, 1, source)
for (const piece of pieces) recorder.toolInputDelta('call_1', 'read', piece)
recorder.toolCall('call_1', 'read', JSON.parse(args))
const message = recorder.flush(FINISH_KINDS.toolCalls)
recorder.claim('call_1', 'read')

const chunks = events.filter(event => event.type === 'assistant/chunk').map(event => event.data.chunk)
const deltas = chunks.filter(chunk => chunk.type === 'tool-call-delta')
assert.equal(deltas.length, 50, 'one tool-call-delta per argument piece, none for the whole input')
assert.equal(deltas.map(delta => delta.argumentsDelta).join(''), args)
assert.ok(deltas.every(delta => delta.id === 'call_1' && delta.name === 'read'))
assert.equal(chunks.filter(chunk => chunk.type === 'block-start').length, 1, 'the tool block opens once')
assert.equal(chunks.filter(chunk => chunk.type === 'block-end').length, 1, 'the tool block closes once, at tool_start')
const call = message.content.find(block => block.type === 'tool-call')
assert.equal(call.arguments, args)
console.log('streamed tool arguments: 50 pieces, joined arguments match, one block')
