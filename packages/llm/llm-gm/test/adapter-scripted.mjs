import '@freddie/freddie-runtime-node/install-node'
import assert from 'node:assert/strict'
import { resolveProvider } from 'gm-lib'
import { fakeSettings, scriptedProvider } from 'gm-lib/testing'
import { GmEngine, thinkingOff } from '@freddie/freddie-agent-gm'
import { BlockAssembler } from '@freddie/freddie-llm'
import { GmAdapter } from '../src/index.js'

const provider = scriptedProvider([
  { text: 'A title', usage: { prompt_tokens: 50, completion_tokens: 4, prompt_tokens_details: { cached_tokens: 10 } } },
  { text: 'reading', tools: [{ id: 'call_1', name: 'read', args: { file_path: 'a.txt' } }] },
  { status: 400, error: 'bad request' },
])
const engine = new GmEngine({ routeFor: async () => ({ provider: resolveProvider(fakeSettings()), apiKey: 'k' }), transport: thinkingOff(provider.fetch) })
const options = () => ({ models: [{ id: 'fake/model', name: 'M', contextWindow: 5000, inputModalities: ['text', 'image'] }], defaultContextWindow: 1000, maxTokens: 777, reasoningEfforts: ['off', 'high'], reasoningEffort: 'high' })
const adapter = new GmAdapter({ engine, provider: 'fake', displayName: 'Fake', options })

const user = text => ({ role: 'user', content: [{ type: 'text', text }] })
const assemble = async (call) => {
  const assembler = new BlockAssembler()
  for await (const chunk of adapter.stream(call)) assembler.push(chunk)
  return assembler
}

const title = await assemble({ provider: 'fake', model: 'fake/model', system: 'be brief', messages: [user('hello')], maxTokens: 64, purpose: 'session-title', reasoningEffort: 'high' })
assert.deepEqual(title.blocks(), [{ type: 'text', text: 'A title' }])
assert.deepEqual(title.finish, { kind: 'stop' })
assert.deepEqual(title.usage, { inputTokens: 40, outputTokens: 4, cacheReadTokens: 10 })
const body = provider.requests[0].body
assert.equal(body.max_tokens, 64, 'maxTokens reaches the wire')
assert.deepEqual(body.thinking, { type: 'disabled' }, 'a session-title call turns thinking off')
assert.equal(body.reasoning_effort, undefined)
assert.equal(body.messages[0].content, 'be brief')

const tools = await assemble({ provider: 'fake', model: 'fake/model', messages: [user('go')], tools: [{ name: 'read', description: 'r', parameters: { type: 'object' } }], reasoningEffort: 'high' })
assert.deepEqual(tools.finish, { kind: 'tool-calls' })
assert.deepEqual(tools.blocks().map(block => block.type), ['text', 'tool-call'])
assert.equal(tools.blocks()[1].arguments, '{"file_path":"a.txt"}')
assert.equal(provider.requests[1].body.reasoning_effort, 'high')

await assert.rejects(() => assemble({ provider: 'fake', model: 'fake/model', messages: [user('x')] }), /HTTP 400/)

const info = await adapter.resolveModel('fake', 'fake/model')
assert.deepEqual([info.context.contextWindow, info.defaultMaxTokens, info.inputModalities, info.reasoning.defaultEffort], [5000, 777, ['text', 'image'], 'high'])
const unlisted = await adapter.resolveModel('fake', 'other')
assert.deepEqual([unlisted.context.contextWindow, unlisted.inputModalities], [1000, ['text']])
assert.deepEqual((await adapter.listModels('fake')).map(model => model.id), ['fake/model'])
console.log('llm-gm adapter: stream blocks, usage, finish, tool calls, thinking off, max tokens, error, model info')
