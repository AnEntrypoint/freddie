import '@freddie/freddie-runtime-node/install-node'
import assert from 'node:assert/strict'
import { resolveProvider } from 'gm-lib'
import { fakeSettings, scriptedProvider } from 'gm-lib/testing'
import { LlmError } from '@freddie/freddie-llm'
import { GmEngine } from '../src/engine.js'

const provider = resolveProvider({ ...fakeSettings(), retry: { baseMs: 1, maxMs: 2 } })
const request = { provider: 'fake', model: 'fake/model', system: 's', messages: [{ role: 'user', content: [{ type: 'text', text: 'go' }] }], tools: [{ name: 'read', description: 'r', parameters: { type: 'object' } }] }
const run = (transport, runToolCall = async () => ({ content: 'file body' })) => {
  const events = []
  const session = { append(type, data) { events.push({ type, data }); return { seq: events.length } } }
  const engine = new GmEngine({ routeFor: async () => ({ provider, apiKey: 'k' }), transport })
  return engine.step({ request, turn: 1, step: 1, session, signal: undefined, runToolCall, enterStep: async () => ({ kind: 'enter' }), headerFor: async () => ({ request }) })
}
const failing = (status, headers = {}) => {
  const requests = []
  return { requests, fetch: async (url, init) => { requests.push(url); return new Response('upstream said no', { status, headers }) } }
}

const limited = failing(429, { 'retry-after': '3', 'x-request-id': 'req_9' })
await assert.rejects(() => run(limited.fetch), (error) => {
  assert.ok(error instanceof LlmError)
  assert.equal(error.code, 'RATE_LIMIT')
  assert.deepEqual(error.failure, { message: error.message, code: 'RATE_LIMIT', status: 429, providerRetryAfterMs: 3000, requestId: 'req_9' })
  return true
})
assert.equal(limited.requests.length, 1, 'gm-lib did not retry; llm-retry owns it')

const down = failing(503)
await assert.rejects(() => run(down.fetch), error => error instanceof LlmError && error.code === 'SERVER' && error.failure.status === 503 && error.failure.providerRetryAfterMs === undefined)
assert.equal(down.requests.length, 1)

const unavailable = failing(501)
await assert.rejects(() => run(unavailable.fetch), error => !(error instanceof LlmError))
assert.equal(unavailable.requests.length, 1)

const forbidden = failing(401)
await assert.rejects(() => run(forbidden.fetch), error => !(error instanceof LlmError) && error.status === 401)

let attempts = 0
await assert.rejects(() => run(async () => { attempts++; throw new TypeError('fetch failed') }), error => error instanceof LlmError && error.code === 'TRANSPORT')
assert.equal(attempts, 1)

const second = scriptedProvider([{ text: 'reading', tools: [{ id: 'call_1', name: 'read', args: { file_path: 'a.txt' } }] }, { text: 'done' }])
let calls = 0
const result = await run(async (url, init) => {
  calls++
  if (calls === 2 || calls === 3) return new Response('busy', { status: 503 })
  return second.fetch(url, init)
})
assert.deepEqual(result, { kind: 'completed' })
assert.equal(calls, 4, 'after a tool call the loop cannot retry, so gm-lib still retries the second model request')

console.log('retry ownership: first request fails once with a classified LlmError (429 RATE_LIMIT with Retry-After and request id, 5xx SERVER, network TRANSPORT), non-retryable statuses stay plain, later model requests keep gm-lib retry')
