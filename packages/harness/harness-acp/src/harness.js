import { HarnessError, JsonRpc } from '@freddie/freddie-harness'

const PROTOCOL_VERSION = 1

const CLIENT = {
  protocolVersion: PROTOCOL_VERSION,
  clientCapabilities: { fs: { readTextFile: false, writeTextFile: false }, terminal: false },
  clientInfo: { name: 'freddie', title: 'Freddie', version: '1' },
}

const ENDINGS = { end_turn: 'completed', max_tokens: 'max-tokens' }

function textOf(block) {
  switch (block.type) {
    case 'content':
      return block.content.text ?? `[${block.content.type}]`
    case 'diff':
      return `changed ${block.path}`
    default:
      return `[${block.type}]`
  }
}

function resultOf(call) {
  const text = (call.content ?? []).map(textOf).join('\n')
  if (text !== '') return text
  return typeof call.rawOutput === 'string' ? call.rawOutput : JSON.stringify(call.rawOutput ?? {})
}

class AcpTurn {
  replaying = true
  calls = new Map()

  constructor(sink) {
    this.sink = sink
  }

  notified(method, params) {
    if (this.replaying || method !== 'session/update') return
    const { update } = params
    switch (update.sessionUpdate) {
      case 'agent_message_chunk':
        this.sink.text('text', update.content.text ?? `[${update.content.type}]`)
        return
      case 'agent_thought_chunk':
        this.sink.text('reasoning', update.content.text ?? '')
        return
      case 'tool_call':
      case 'tool_call_update':
        this.progress(update)
        return
      default:
    }
  }

  progress(update) {
    const known = this.calls.get(update.toolCallId) ?? { name: update.name ?? update.title ?? update.kind, announced: false }
    const call = { ...known, ...Object.fromEntries(Object.entries(update).filter(([key, value]) => key !== 'name' && value != null)) }
    this.calls.set(update.toolCallId, call)
    if (call.status !== undefined && call.status !== 'pending') this.announce(update.toolCallId)
    if (call.status === 'completed' || call.status === 'failed') this.sink.result({ id: update.toolCallId, text: resultOf(call), isError: call.status === 'failed' })
  }

  announce(id) {
    const call = this.calls.get(id)
    if (call.announced) return
    call.announced = true
    this.sink.calls([{ id, name: call.name, input: call.rawInput ?? { title: call.title } }])
  }

  async answer(method, params) {
    if (method !== 'session/request_permission') throw new Error(`${method} is not supported`)
    const { toolCall, options } = params
    this.progress(toolCall)
    this.announce(toolCall.toolCallId)
    const { name, title, rawInput } = this.calls.get(toolCall.toolCallId)
    const allowed = await this.sink.approve({ callId: toolCall.toolCallId, toolName: name, reason: rawInput === undefined ? title : JSON.stringify(rawInput) })
    const option = options.find(candidate => candidate.kind === (allowed ? 'allow_once' : 'reject_once'))
    return { outcome: option === undefined ? { outcome: 'cancelled' } : { outcome: 'selected', optionId: option.optionId } }
  }
}

export class AcpHarness {
  constructor(harnesses, config) {
    this.harnesses = harnesses
    this.name = config.name
    this.title = config.title
    this.command = config.command
    this.passEnv = config.passEnv
    this.sandboxEnv = config.sandboxEnv
  }

  async connected({ dir, signal, env }, handlers, work) {
    const child = await this.harnesses.open(this, { dir, signal, env, args: [] })
    try {
      const rpc = new JsonRpc(child, handlers)
      const { protocolVersion, agentCapabilities = {} } = await rpc.request('initialize', CLIENT)
      if (protocolVersion !== PROTOCOL_VERSION) throw new HarnessError(`${this.title} speaks version ${protocolVersion} of the Agent Client Protocol, not ${PROTOCOL_VERSION}`, 'PROTOCOL')
      return await work(rpc, agentCapabilities)
    } finally {
      await child.close()
    }
  }

  async opened(rpc, capabilities, dir, id) {
    const place = { cwd: dir, mcpServers: [] }
    if (id === undefined) return rpc.request('session/new', place)
    if (capabilities.sessionCapabilities?.resume != null) return { ...await rpc.request('session/resume', { sessionId: id, ...place }), sessionId: id }
    if (capabilities.loadSession === true) return { ...await rpc.request('session/load', { sessionId: id, ...place }), sessionId: id }
    throw new HarnessError(`${this.title} cannot continue a saved conversation`, 'NO_RESUME')
  }

  async choose(rpc, { sessionId, configOptions }, model) {
    const option = configOptions?.find(candidate => candidate.category === 'model')
    if (option === undefined) throw new HarnessError(`${this.title} offers no choice of model; leave the model of its plugin row empty`, 'NO_MODEL_CHOICE')
    await rpc.request('session/set_config_option', { sessionId, configId: option.id, value: model })
  }

  run({ dir, id, model, prompt, sandbox, signal, sink }) {
    const turn = new AcpTurn(sink)
    const handlers = { answer: (method, params) => turn.answer(method, params), notified: (method, params) => turn.notified(method, params) }
    return this.connected({ dir, signal, env: this.sandboxEnv[sandbox] }, handlers, async (rpc, capabilities) => {
      const session = await this.opened(rpc, capabilities, dir, id)
      if (model !== undefined) await this.choose(rpc, session, model)
      turn.replaying = false
      sink.entered(session.sessionId)
      const { stopReason } = await rpc.request('session/prompt', { sessionId: session.sessionId, prompt: [{ type: 'text', text: prompt }] })
      const kind = ENDINGS[stopReason]
      if (kind === undefined) throw new HarnessError(`${this.title} ended its turn: ${stopReason}`, 'TURN_FAILED')
      return { kind }
    })
  }

  sessions({ dir, limit, signal }) {
    const handlers = { answer: () => { throw new Error('no turn is running') }, notified: () => {} }
    return this.connected({ dir, signal }, handlers, async (rpc, capabilities) => {
      if (capabilities.sessionCapabilities?.list == null) throw new HarnessError(`${this.title} cannot list its saved conversations`, 'NO_LIST')
      const { sessions } = await rpc.request('session/list', { cwd: dir })
      return sessions.slice(0, limit).map(session => ({ id: session.sessionId, title: session.title ?? session.sessionId, ...session.updatedAt == null ? {} : { at: session.updatedAt } }))
    })
  }
}
