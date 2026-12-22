import { HarnessError, JsonRpc } from '@freddie/freddie-harness'

const CLIENT = { clientInfo: { name: 'freddie', title: 'Freddie', version: '1' }, capabilities: { experimentalApi: false, requestAttestation: false } }

const TOP_LEVEL_SOURCES = ['cli', 'vscode', 'exec', 'appServer']

const CALLS = {
  commandExecution: item => ({ name: 'shell', input: { command: item.command, cwd: item.cwd } }),
  fileChange: item => ({ name: 'apply_patch', input: { changes: item.changes.map(({ path, kind, diff }) => ({ path, kind: kind.type, diff })) } }),
  mcpToolCall: item => ({ name: `${item.server}.${item.tool}`, input: item.arguments }),
  dynamicToolCall: item => ({ name: item.tool, input: item.arguments }),
  collabAgentToolCall: item => ({ name: item.tool, input: { prompt: item.prompt } }),
  webSearch: item => ({ name: 'web_search', input: { query: item.query } }),
}

const RESULTS = {
  commandExecution: item => ({ text: `${item.aggregatedOutput ?? ''}\n[${item.status}${item.exitCode === null ? '' : `, exit code ${item.exitCode}`}]`.trim(), isError: item.status !== 'completed' }),
  fileChange: item => ({ text: `${item.status}: ${item.changes.map(change => change.path).join(', ')}`, isError: item.status !== 'completed' }),
  mcpToolCall: item => ({ text: item.error?.message ?? item.result?.content.map(block => block.text ?? `[${block.type}]`).join('\n') ?? '', isError: item.status !== 'completed' }),
  dynamicToolCall: item => ({ text: (item.contentItems ?? []).map(block => block.text ?? `[${block.type}]`).join('\n'), isError: item.success === false }),
  collabAgentToolCall: item => ({ text: Object.values(item.agentsStates).map(state => state.message ?? state.status).join('\n'), isError: item.status === 'failed' }),
  webSearch: () => ({ text: 'searched', isError: false }),
}

function usageOf(raw) {
  return {
    inputTokens: raw.inputTokens - raw.cachedInputTokens,
    outputTokens: raw.outputTokens,
    cacheReadTokens: raw.cachedInputTokens,
    reasoningTokens: raw.reasoningOutputTokens,
  }
}

class CodexTurn {
  started = new Set()
  done = Promise.withResolvers()

  constructor(sink) {
    this.sink = sink
    this.done.promise.catch(() => {})
  }

  call(item) {
    if (CALLS[item.type] === undefined || this.started.has(item.id)) return
    this.started.add(item.id)
    this.sink.calls([{ id: item.id, ...CALLS[item.type](item) }])
  }

  notified(method, params) {
    if (this.thread !== undefined && params.threadId !== undefined && params.threadId !== this.thread) return
    switch (method) {
      case 'item/agentMessage/delta':
        this.sink.text('text', params.delta)
        return
      case 'item/reasoning/summaryPartAdded':
        if (params.summaryIndex > 0) this.sink.text('reasoning', '\n\n')
        return
      case 'item/reasoning/summaryTextDelta':
      case 'item/reasoning/textDelta':
        this.sink.text('reasoning', params.delta)
        return
      case 'item/started':
        this.call(params.item)
        return
      case 'item/completed':
        this.call(params.item)
        if (params.item.type === 'agentMessage') this.sink.message()
        if (RESULTS[params.item.type] !== undefined) this.sink.result({ id: params.item.id, ...RESULTS[params.item.type](params.item) })
        return
      case 'thread/tokenUsage/updated':
        this.sink.usage(usageOf(params.tokenUsage.last))
        return
      case 'turn/completed':
        if (params.turn.status === 'completed') this.done.resolve()
        else this.done.reject(new HarnessError(`Codex ended its turn: ${params.turn.error?.message ?? params.turn.status}`, 'TURN_FAILED'))
        return
      default:
    }
  }

  async answer(method, params) {
    switch (method) {
      case 'item/commandExecution/requestApproval':
        return { decision: await this.sink.approve({ callId: params.itemId, toolName: 'shell', reason: [params.reason, params.command].filter(Boolean).join(': ') }) ? 'accept' : 'decline' }
      case 'item/fileChange/requestApproval':
        return { decision: await this.sink.approve({ callId: params.itemId, toolName: 'apply_patch', reason: params.reason ?? `write outside the workspace${params.grantRoot == null ? '' : ` in ${params.grantRoot}`}` }) ? 'accept' : 'decline' }
      default:
        throw new Error(`${method} is not supported`)
    }
  }
}

export class CodexHarness {
  name = 'codex'
  title = 'Codex'

  constructor(harnesses, config) {
    this.harnesses = harnesses
    this.command = config.command
    this.passEnv = config.passEnv
  }

  async connected({ dir, signal }, handlers, work) {
    const child = await this.harnesses.open(this, { dir, signal, args: ['app-server'] })
    try {
      const rpc = new JsonRpc(child, handlers)
      await rpc.request('initialize', CLIENT)
      rpc.notify('initialized')
      return await work(rpc)
    } finally {
      await child.close()
    }
  }

  run({ dir, id, model, prompt, sandbox, signal, sink }) {
    const turn = new CodexTurn(sink)
    const handlers = { answer: (method, params) => turn.answer(method, params), notified: (method, params) => turn.notified(method, params) }
    return this.connected({ dir, signal }, handlers, async (rpc) => {
      const settings = {
        cwd: dir,
        sandbox,
        approvalPolicy: sandbox === 'danger-full-access' ? 'never' : 'on-request',
        ...model === undefined ? {} : { model },
      }
      const { thread } = id === undefined
        ? await rpc.request('thread/start', settings)
        : await rpc.request('thread/resume', { threadId: id, ...settings })
      turn.thread = thread.id
      await rpc.request('turn/start', { threadId: thread.id, input: [{ type: 'text', text: prompt, text_elements: [] }] })
      sink.entered(thread.id)
      await Promise.race([turn.done.promise, rpc.finished])
      return { kind: 'completed' }
    })
  }

  sessions({ dir, limit, signal }) {
    const handlers = { answer: () => { throw new Error('no turn is running') }, notified: () => {} }
    return this.connected({ dir, signal }, handlers, async (rpc) => {
      const { data } = await rpc.request('thread/list', { cwd: dir, limit, sortKey: 'updated_at', sourceKinds: TOP_LEVEL_SOURCES })
      return data.map(thread => ({ id: thread.id, title: thread.name ?? thread.preview, at: new Date(thread.updatedAt * 1000).toISOString() }))
    })
  }
}
