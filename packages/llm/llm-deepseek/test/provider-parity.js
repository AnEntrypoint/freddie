import '@freddie/freddie-runtime-node/install-node'
import { readFileSync, writeFileSync } from '@freddie/freddie-runtime/fs'
import { process } from '@freddie/freddie-runtime/process'
import { createAssistantMessage, createToolResultMessage, createUserMessage } from '@freddie/freddie-llm'
import { serializeRequest } from '../src/serialize.js'
import { parseSse, DONE } from '../src/sse.js'
import { translate } from '../src/translate.js'

const FIXTURE = new URL('./provider-parity-fixture.json', import.meta.url)

const user = text => createUserMessage({ source: { kind: 'user' }, content: [{ type: 'text', text }] })
const assistant = content => createAssistantMessage({ content, source: { provider: 'deepseek-official', model: 'deepseek-chat' } })
const toolCall = (id, name, args) => ({ type: 'tool-call', id, name, arguments: JSON.stringify(args) })
const tools = [{ name: 'read', description: 'read a file', parameters: { type: 'object', properties: { path: { type: 'string' } }, required: ['path'] } }]

const REQUESTS = {
  'system and one user message': { model: 'deepseek-chat', system: 'be brief', messages: [user('hello')] },
  'a tool round trip': {
    model: 'deepseek-chat',
    messages: [
      user('read a.txt'),
      assistant([{ type: 'text', text: 'reading' }, toolCall('call_1', 'read', { path: 'a.txt' })]),
      createToolResultMessage({ callId: 'call_1', content: [{ type: 'text', text: 'contents of a' }], isError: false }),
      assistant([{ type: 'text', text: 'it says: contents of a' }]),
      user('and b.txt?'),
    ],
    tools,
  },
  'a failed tool result': {
    model: 'deepseek-chat',
    messages: [
      user('read c.txt'),
      assistant([toolCall('call_2', 'read', { path: 'c.txt' })]),
      createToolResultMessage({ callId: 'call_2', content: [{ type: 'text', text: 'ENOENT' }], isError: true }),
    ],
    tools,
  },
  'sampling options and reasoning effort': { model: 'deepseek-reasoner', system: 's', messages: [user('think')], reasoningEffort: 'high', maxTokens: 4096, temperature: 0.2, stop: ['END'] },
  'a replayed reasoning block': { model: 'deepseek-reasoner', messages: [user('q'), assistant([{ type: 'reasoning', text: 'because' }, { type: 'text', text: 'answer' }]), user('again')] },
}

const delta = (body, finish) => JSON.stringify({ choices: [{ index: 0, delta: body, finish_reason: finish ?? null }] })
const usage = JSON.stringify({ choices: [], usage: { prompt_tokens: 12, completion_tokens: 5, total_tokens: 17, prompt_cache_hit_tokens: 8, prompt_cache_miss_tokens: 4, completion_tokens_details: { reasoning_tokens: 2 } } })
const STREAMS = {
  'text then stop with usage': [delta({ role: 'assistant', content: '' }), delta({ content: 'Hel' }), delta({ content: 'lo' }), delta({}, 'stop'), usage, DONE],
  'reasoning then text': [delta({ reasoning_content: 'hm' }), delta({ reasoning_content: 'mm' }), delta({ content: 'ok' }), delta({}, 'stop'), DONE],
  'one tool call split across payloads': [delta({ tool_calls: [{ index: 0, id: 'call_9', function: { name: 'read', arguments: '' } }] }), delta({ tool_calls: [{ index: 0, function: { arguments: '{"path"' } }] }), delta({ tool_calls: [{ index: 0, function: { arguments: ':"a"}' } }] }), delta({}, 'tool_calls'), DONE],
  'two interleaved tool calls': [delta({ content: 'x' }), delta({ tool_calls: [{ index: 0, id: 'a', function: { name: 'read', arguments: '{' } }, { index: 1, id: 'b', function: { name: 'read', arguments: '{' } }] }), delta({ tool_calls: [{ index: 1, function: { arguments: '}' } }, { index: 0, function: { arguments: '}' } }] }), delta({}, 'tool_calls'), DONE],
  'cut off by the token limit': [delta({ content: 'part' }), delta({}, 'length'), DONE],
  'an unknown finish reason': [delta({ content: 'x' }), delta({}, 'content_filter'), DONE],
  'a completed response with no content': [delta({}, 'stop'), DONE],
}
const BAD_STREAMS = {
  'a malformed payload': ['{not json'],
  'no DONE marker': [delta({ content: 'x' })],
}

const FRAMES = {
  'events split inside a field and a comment line': [': keepalive\n\ndata: {"a"', ':1}\n\ndata: [DONE]\n\n'],
  'CRLF framing and two data lines': ['data: one\r\ndata: two\r\n\r\ndata: [DONE]\r\n\r\n'],
  'a stream that ends without DONE': ['data: x\n\n'],
}

async function* fromList(list) {
  yield* list
}

async function collect(iterable) {
  const out = []
  try {
    for await (const item of iterable) out.push(item)
  } catch (error) {
    out.push({ threw: { name: error.name, code: error.code, message: error.message } })
  }
  return out
}

function bytes(chunks) {
  const encoder = new TextEncoder()
  return new ReadableStream({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk))
      controller.close()
    },
  })
}

const captured = { serialize: {}, translate: {}, frames: {} }
for (const [name, request] of Object.entries(REQUESTS)) captured.serialize[name] = JSON.parse(JSON.stringify(serializeRequest(request)))
for (const [name, payloads] of Object.entries({ ...STREAMS, ...BAD_STREAMS })) captured.translate[name] = JSON.parse(JSON.stringify(await collect(translate(fromList(payloads)))))
for (const [name, chunks] of Object.entries(FRAMES)) captured.frames[name] = JSON.parse(JSON.stringify(await collect(parseSse(bytes(chunks)))))

const serialized = value => JSON.stringify(value, null, 1) + '\n'
if (process.argv.includes('--write')) {
  writeFileSync(FIXTURE, serialized(captured))
  console.log(`provider-parity: wrote ${Object.keys(captured.serialize).length} requests, ${Object.keys(captured.translate).length} streams and ${Object.keys(captured.frames).length} framings`)
} else {
  const recorded = JSON.parse(readFileSync(FIXTURE, 'utf8'))
  const problems = []
  for (const section of Object.keys(captured)) {
    for (const name of new Set([...Object.keys(captured[section]), ...Object.keys(recorded[section] ?? {})])) {
      if (JSON.stringify(captured[section][name]) !== JSON.stringify(recorded[section]?.[name])) problems.push(`${section}: ${name}`)
    }
  }
  if (problems.length > 0) {
    console.log('PARITY_FAILED ' + JSON.stringify(problems))
    process.exit(1)
  }
  console.log(`provider-parity: ${Object.keys(captured.serialize).length} requests, ${Object.keys(captured.translate).length} streams and ${Object.keys(captured.frames).length} framings match the recorded behaviour`)
}
