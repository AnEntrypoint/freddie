import { randomUUID } from 'node:crypto'
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline'

const [, , harness, ...args] = process.argv
const store = harness === 'claude' ? join(homedir(), '.claude/projects', process.cwd().replace(/[^a-zA-Z0-9]/g, '-')) : join(homedir(), `stub-${harness}`, encodeURIComponent(process.cwd()))
mkdirSync(store, { recursive: true })

const sleep = ms => new Promise(done => setTimeout(done, ms))
const write = message => process.stdout.write(`${JSON.stringify(message)}\n`)
const fileOf = id => join(store, `${id}.jsonl`)
const promptsOf = id => readFileSync(fileOf(id), 'utf8').trim().split('\n').map(line => JSON.parse(line).message.content)

function remember(id, prompt) {
  appendFileSync(fileOf(id), `${JSON.stringify({ type: 'user', message: { role: 'user', content: prompt } })}\n`)
  return promptsOf(id).length
}

function partsOf(prompt, count) {
  if (prompt.includes('SLOW')) return Array.from({ length: 40 }, (_, at) => `slow ${at} `)
  return ['Echo ', `${count}: `, prompt]
}

const wanting = new Map()
let lastAsked = 0
function ask(message) {
  const answer = Promise.withResolvers()
  const id = `ask-${lastAsked += 1}`
  wanting.set(id, answer.resolve)
  write(message(id))
  return answer.promise
}

async function claude(prompt) {
  const id = args.includes('--resume') ? args[args.indexOf('--resume') + 1] : randomUUID()
  if (args.includes('--resume') && !existsSync(fileOf(id))) {
    process.stderr.write(`No conversation found with session ID: ${id}\n`)
    process.exit(1)
  }
  const count = remember(id, prompt)
  const event = body => write({ type: 'stream_event', event: body, session_id: id, parent_tool_use_id: null })
  const say = async (parts, usage) => {
    event({ type: 'message_start', message: { usage: { input_tokens: 10, output_tokens: 1 } } })
    event({ type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } })
    for (const text of parts) {
      event({ type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text } })
      if (prompt.includes('SLOW')) await sleep(200)
    }
    event({ type: 'content_block_stop', index: 0 })
    usage()
    event({ type: 'message_delta', delta: {}, usage: { output_tokens: 5 } })
    event({ type: 'message_stop' })
  }
  write({ type: 'system', subtype: 'init', session_id: id })
  const command = /RUN: (.*)/.exec(prompt)?.[1]
  if (command === undefined) {
    await say(partsOf(prompt, count), () => {})
  } else {
    const call = randomUUID()
    const input = { command }
    await say(['Running it.'], () => write({ type: 'assistant', message: { content: [{ type: 'tool_use', id: call, name: 'Bash', input }] }, parent_tool_use_id: null }))
    const { response } = prompt.includes('ASK') ? await ask(request_id => ({ type: 'control_request', request_id, request: { subtype: 'can_use_tool', tool_name: 'Bash', input, tool_use_id: call } })) : { response: { behavior: 'allow' } }
    const refused = response.behavior !== 'allow'
    write({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: call, content: refused ? response.message : `ran ${command}`, is_error: refused }] }, parent_tool_use_id: null })
    await say([refused ? 'It was refused.' : `Result was: ran ${command}`], () => {})
  }
  write({ type: 'result', subtype: 'success', is_error: false, result: '', session_id: id })
}

async function codex(id, prompt) {
  const count = remember(id, prompt)
  const notify = (method, params) => write({ method, params: { threadId: id, turnId: 't', ...params } })
  const say = async (parts) => {
    const itemId = randomUUID()
    for (const delta of parts) {
      notify('item/agentMessage/delta', { itemId, delta })
      if (prompt.includes('SLOW')) await sleep(200)
    }
    notify('item/completed', { item: { type: 'agentMessage', id: itemId, text: parts.join('') } })
  }
  const command = /RUN: (.*)/.exec(prompt)?.[1]
  if (command === undefined) {
    await say(partsOf(prompt, count))
  } else {
    const item = { type: 'commandExecution', id: randomUUID(), command, cwd: process.cwd(), status: 'inProgress', aggregatedOutput: null, exitCode: null }
    await say(['Running it.'])
    notify('item/started', { item })
    notify('item/completed', { item: { ...item, status: 'completed', aggregatedOutput: `ran ${command}`, exitCode: 0 } })
    await say([`Result was: ran ${command}`])
  }
  notify('thread/tokenUsage/updated', { tokenUsage: { last: { inputTokens: 20, cachedInputTokens: 6, outputTokens: 9, reasoningOutputTokens: 2 } } })
  notify('turn/completed', { turn: { id: 't', status: 'completed', error: null } })
}

async function opencode(id, prompt) {
  const count = remember(id, prompt)
  const update = body => write({ jsonrpc: '2.0', method: 'session/update', params: { sessionId: id, update: body } })
  const say = async (parts) => {
    for (const text of parts) {
      update({ sessionUpdate: 'agent_message_chunk', content: { type: 'text', text } })
      if (prompt.includes('SLOW')) await sleep(200)
    }
  }
  const command = /RUN: (.*)/.exec(prompt)?.[1]
  if (command === undefined) return say(partsOf(prompt, count))
  const toolCallId = randomUUID()
  await say(['Running it.'])
  update({ sessionUpdate: 'tool_call', toolCallId, title: 'bash', kind: 'execute', status: 'pending', rawInput: {} })
  update({ sessionUpdate: 'tool_call_update', toolCallId, title: command, status: 'in_progress', rawInput: { command } })
  update({ sessionUpdate: 'tool_call_update', toolCallId, status: 'completed', content: [{ type: 'content', content: { type: 'text', text: `ran ${command}` } }] })
  return say([`Result was: ran ${command}`])
}

const saved = () => readdirSync(store).map(name => ({ id: name.slice(0, -'.jsonl'.length), title: promptsOf(name.slice(0, -'.jsonl'.length))[0] }))

const METHODS = {
  'initialize': () => ({ protocolVersion: 1, agentCapabilities: { sessionCapabilities: { list: {}, resume: {} } } }),
  'thread/start': () => ({ thread: { id: randomUUID() } }),
  'thread/resume': ({ threadId }) => ({ thread: { id: threadId } }),
  'thread/list': () => ({ data: saved().map(({ id, title }) => ({ id, name: null, preview: title, updatedAt: 1 })) }),
  'turn/start': ({ threadId, input }) => {
    void codex(threadId, input[0].text)
    return { turn: { id: 't' } }
  },
  'session/new': () => ({ sessionId: randomUUID() }),
  'session/resume': () => ({}),
  'session/list': () => ({ sessions: saved().map(({ id, title }) => ({ sessionId: id, cwd: process.cwd(), title })) }),
  'session/prompt': async ({ sessionId, prompt }) => {
    await opencode(sessionId, prompt[0].text)
    return { stopReason: 'end_turn' }
  },
}

for await (const line of createInterface({ input: process.stdin })) {
  const message = JSON.parse(line)
  if (message.type === 'control_response') wanting.get(message.response.request_id)(message.response)
  else if (message.type === 'user') void claude(message.message.content[0].text)
  else if (message.id !== undefined) void Promise.resolve(METHODS[message.method](message.params)).then(result => write({ jsonrpc: '2.0', id: message.id, result }))
}
