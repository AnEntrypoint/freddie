import { Inbox, agentEvents, assembleContextFor } from '@freddie/freddie-agent'
import {
  LlmError,
  assertNever,
  boundContextSummary,
  createUserMessage,
  deepFreeze,
  errorChain,
  markAgentLoopRequest,
} from '@freddie/freddie-llm'
import { createScope } from '@freddie/freddie-scope'
import { canonicalHeader, headerEquals } from '@freddie/freddie-session'
import { joinContextSections, renderContextSections, renderPrompt } from '@freddie/freddie-system-prompt'
import { RuntimeContextProjection } from './runtime-context.js'
import { executeToolCalls } from './tool-calls.js'

function containAtDriverBoundary(_error) {}

function requestProposal(header) {
  if (header.adapterDefaults === undefined) return header.config
  const proposal = { ...header.config }
  if (header.adapterDefaults.reasoningEffort === true) delete proposal.reasoningEffort
  if (header.adapterDefaults.maxTokens === true) delete proposal.maxTokens
  return proposal
}

function stoppedTurnText(cause) {
  switch (cause.kind) {
    case 'user':
      return 'The user stopped your previous turn before it finished.'
    case 'parent':
      return 'The agent that started you stopped your previous turn before it finished.'
    case 'hook':
      return `A harness policy stopped your previous turn before it finished: ${cause.reason}.`
    case 'disposed':
      return undefined
    default:
      return assertNever(cause, 'AgentCancelCause')
  }
}

function stoppedTurnNotice(cause) {
  const stopped = stoppedTurnText(cause)
  if (stopped === undefined) return undefined
  return createUserMessage({
    content: [{
      type: 'text',
      text: `${stopped} Its unfinished work was not completed: do not resume or redo it unless you are asked to again. Act on the messages that follow.`,
    }],
    source: {
      kind: 'plugin',
      plugin: 'agent-loop',
      form: 'notice',
      summary: boundContextSummary('previous turn stopped'),
    },
  })
}

const ENGINE_COMMIT_TYPES = new Set(['assistant/chunk', 'assistant/message', 'tool/call', 'tool/result'])

export class ReactLoopAgent {
  inbox
  phase
  activityDone = Promise.resolve()

  scope
  ctx

  dispatch

  requestHeaderLogged = false
  runtimeContext

  constructor(
    loopCtx,
    id,
    options,
    session,
  ) {
    this.loopCtx = loopCtx
    this.id = id
    this.options = options
    this.session = session
    this.dispatch = agentEvents(loopCtx, this)
    this.inbox = new Inbox(session, {
      inserted: (message) => { this.dispatch.emit('agent/inbox/inserted', { message }) },
      discarded: (message) => { this.dispatch.emit('agent/inbox/discarded', { message }) },
      claimed: (message, turn) => { this.dispatch.emit('agent/inbox/claimed', { message, turn }) },
    })
    const lastTurn = session.events.findLast(event => event.type === 'turn/start')?.data.turn ?? 0
    this.phase = { kind: 'idle', lastTurn }
    this.scope = createScope(loopCtx, this)
    this.ctx = this.scope.ctx.extend({ agent: this })
    this.runtimeContext = new RuntimeContextProjection(this.ctx, session)
  }

  get status() {
    return this.phase.kind === 'idle' || this.phase.kind === 'maintenance' ? 'idle' : 'running'
  }

  setPhase(next) {
    const previousStatus = this.status
    this.phase = next
    const status = this.status
    if (status !== previousStatus) {
      this.dispatch.emit('agent/status', { status })
    }
  }

  send(message, target, wakeup) {
    const wakingAfterAbort = wakeup && this.phase.kind !== 'idle' && this.phase.abort.signal.aborted
    const resolvedTarget = wakingAfterAbort ? 'next-turn' : target
    this.inbox.splice(resolvedTarget, Infinity, 0, [message])
    if (wakeup) this.wakeDriver(wakingAfterAbort)
  }

  followup(input) {
    this.send(input, 'next-turn', true)
  }

  steer(input) {
    this.send(input, 'next-step', true)
  }

  inject(input) {
    this.send(input, 'next-step', false)
  }

  cancel(cause, options = {}) {
    if (!options.keepInbox) {
      this.inbox.clear()
      if (this.phase.kind !== 'idle') this.phase.wakeRequested = false
    }
    if (this.phase.kind !== 'idle') this.phase.abort.abort(cause)
  }

  runMaintenance(job) {
    if (this.phase.kind !== 'idle') throw new Error(`agent "${this.id}" already has active work`)
    const done = Promise.withResolvers()
    const maintenance = {
      kind: 'maintenance',
      abort: new AbortController(),
      lastTurn: this.phase.lastTurn,
      wakeRequested: false,
    }
    this.setPhase(maintenance)
    this.activityDone = done.promise
    return (async () => {
      try {
        return await job(maintenance.abort.signal)
      } finally {
        this.setPhase({ kind: 'idle', lastTurn: maintenance.lastTurn })
        if (maintenance.wakeRequested && this.inbox.hasPending) this.wakeDriver()
        done.resolve()
      }
    })()
  }

  wakeDriver(wakeAfterAbort = false) {
    if (this.phase.kind !== 'idle') {
      const reason = this.phase.abort.signal.reason
      if (reason?.kind !== 'disposed' && (this.phase.kind === 'maintenance' || wakeAfterAbort)) {
        this.phase.wakeRequested = true
      }
      return
    }
    const driver = Promise.withResolvers()
    this.activityDone = driver.promise
    this.setPhase({
      kind: 'running',
      abort: new AbortController(),
      turn: this.phase.lastTurn,
      step: 0,
      wakeRequested: false,
    })
    this.loopCtx.agents.withInitiator(this, () => this.kick()).then(driver.resolve, driver.reject)
  }

  async whenIdle() {
    let activity
    do {
      await (activity = this.activityDone)
    } while (activity !== this.activityDone)
  }

  throwError(error) {
    const turn = this.phase.kind === 'running' ? this.phase.turn : this.phase.lastTurn
    const step = this.phase.kind === 'running' ? this.phase.step : 0
    this.dispatch.emit('agent/error', { turn, step, error })
    throw error
  }

  async kick() {
    try {
      while (await this.turn()) {}
    } catch (error) {
      containAtDriverBoundary(error)
    } finally {
      if (this.phase.kind === 'running') {
        const { turn, wakeRequested } = this.phase
        this.setPhase({ kind: 'idle', lastTurn: turn })
        if (wakeRequested && this.inbox.hasPending) this.wakeDriver()
      }
    }
  }

  engine() {
    return this.dispatch.waterfall('agent/engine', {}, () => Promise.resolve(this.loopCtx.agentEngine))
  }

  async preStep(target, position) {
    if (this.phase.kind !== 'running') throw new Error(`agent "${this.id}": pre-step outside running phase`)
    const signal = this.phase.abort.signal
    const claimed = this.inbox.claim(target, position.turn)
    const engine = await this.engine()
    signal.throwIfAborted()
    let assembly
    let context
    if (engine.route === undefined) {
      assembly = await this.loopCtx.systemPrompt.assemble(assembleContextFor(this, signal))
      signal.throwIfAborted()
      const sections = renderContextSections(assembly)
      context = this.runtimeContext.project(joinContextSections(sections), sections)
    }
    const decision = await this.dispatch.waterfall(
      'agent/pre-step', { messages: claimed, ...position, signal },
      () => Promise.resolve({
        kind: 'enter',
        messages: context === undefined ? claimed : [...claimed, context],
      }),
    )
    signal.throwIfAborted()
    return decision.kind === 'reject' ? decision : { ...decision, assembly, engine }
  }

  async turn() {
    if (this.phase.kind !== 'running') {
      this.throwError(new Error(`agent "${this.id}": turn without driver reservation`))
    }
    const phase = this.phase
    const { signal } = phase.abort
    signal.throwIfAborted()
    const turn = phase.turn + 1
    try {
      this.session.append('turn/start', { turn })
    } catch (error) {
      this.throwError(error)
    }
    phase.turn = turn
    let turnEnds = null
    let target = 'next-turn'
    try {
      while (true) {
        signal.throwIfAborted()
        const step = phase.step + 1
        const decision = await this.preStep(target, { turn, step })
        if (decision.kind === 'reject') {
          turnEnds = { kind: 'blocked' }
          return false
        }
        if (turnEnds && decision.messages.length === 0) break
        if (phase.step === 0 && decision.messages.length === 0) {
          turnEnds = { kind: 'completed' }
          return false
        }
        signal.throwIfAborted()
        this.session.append('step/start', { turn, step })
        phase.step = step
        try {
          for (const message of decision.messages) {
            this.session.append('user/message', message, { surfaceOp: 'append' })
          }
          const stepEnd = await this.step(decision)
          if (turnEnds === null || turnEnds.kind !== 'max-tokens') turnEnds = stepEnd
        } finally {
          phase.step = this.closeOpenStep(turn)
        }
        signal.throwIfAborted()
        if (turnEnds && this.inbox.nextStep.length === 0) {
          await this.dispatch.serial('agent/turn-stopping', { turn, signal })
          signal.throwIfAborted()
        }
        if (turnEnds && this.inbox.nextStep.length === 0) break
        target = 'next-step'
      }
    } catch (error) {
      if (signal.aborted) {
        turnEnds = { kind: 'aborted', reason: { ...signal.reason } }
        throw error
      }
      turnEnds = {
        kind: 'error',
        error: error instanceof LlmError
          ? error.failure
          : { message: errorChain(error), code: 'UNKNOWN' },
      }
      this.throwError(error)
    } finally {
      try {
        this.session.append('turn/end', { turn, reason: turnEnds })
      } catch (error) {
        this.throwError(error)
      }
      const notice = turnEnds?.kind === 'aborted' ? stoppedTurnNotice(turnEnds.reason) : undefined
      if (notice !== undefined) this.inbox.splice('next-step', 0, 0, [notice])
    }
    if (!this.inbox.hasPending) return false
    phase.abort = new AbortController()
    phase.wakeRequested = false
    phase.step = 0
    return true
  }

  closeOpenStep(turn) {
    const { events } = this.session
    for (let index = events.length - 1; ; index--) {
      const { type, data } = events[index]
      if (type === 'step/end' && data.turn === turn) return data.step
      if (type === 'step/start' && data.turn === turn) {
        this.session.append('step/end', { turn, step: data.step })
        return data.step
      }
    }
  }

  async step({ assembly, engine }) {
    if (this.phase.kind !== 'running') throw new Error(`agent "${this.id}": step outside running phase`)
    const { turn, step, abort: { signal } } = this.phase
    signal.throwIfAborted()
    const system = assembly === undefined ? '' : renderPrompt(assembly)
    while (true) {
      const { request } = await this.buildRequest(turn, step, assembly?.tools ?? [], system, this.session.deriveMessages(), signal, engine.route)
      const committed = this.session.events.length
      try {
        return await engine.step({
          agent: this,
          request,
          turn,
          step,
          signal,
          session: this.session,
          runToolCall: (block, callSignal, callStep) => this.loopCtx.agents.withInitiator(this, () => this.runEngineToolCall(turn, callStep, block, callSignal)),
          enterStep: nextStep => this.loopCtx.agents.withInitiator(this, () => this.enterEngineStep(turn, nextStep)),
          headerFor: fxStep => this.loopCtx.agents.withInitiator(this, async () => {
            const next = await this.loopCtx.systemPrompt.assemble(assembleContextFor(this, signal))
            signal.throwIfAborted()
            return this.buildRequest(turn, step + fxStep, next.tools, renderPrompt(next), this.session.deriveMessages(), signal)
          }),
        })
      } catch (error) {
        const committedHere = this.session.events.slice(committed).some(event => ENGINE_COMMIT_TYPES.has(event.type) && event.data.turn === turn && event.data.step === step)
        if (signal.aborted || !(error instanceof LlmError) || committedHere) throw error
        const action = await this.dispatch.waterfall(
          'agent/request-error', {
            turn,
            step,
            provider: request.provider,
            failure: error.failure,
            retryPolicy: this.loopCtx.llm.retryPolicyOf(request.provider),
            signal,
          },
          () => Promise.resolve(undefined),
        )
        signal.throwIfAborted()
        if (action?.kind !== 'retry') throw error
      }
    }
  }

  async enterEngineStep(turn, step) {
    const decision = await this.preStep('next-step', { turn, step })
    if (decision.kind === 'reject') return decision
    for (const message of decision.messages) {
      this.session.append('user/message', message, { surfaceOp: 'append' })
    }
    return { kind: 'enter', messages: this.session.deriveMessages() }
  }

  async runEngineToolCall(turn, step, block, signal) {
    const { concluded } = await executeToolCalls(
      this.loopCtx, turn, step, [block], signal,
      context => this.inbox.splice('next-step', this.inbox.nextStep.length, 0, [context]),
    )
    const result = this.session.events.findLast(event => event.type === 'tool/result' && event.data.message.content[0].toolCallId === block.id)
    const part = result.data.message.content[0]
    return { content: part.content, isError: part.isError === true, concluded }
  }

  async buildRequest(
    turn,
    step,
    tools,
    system,
    boundaryMessages,
    signal,
    route,
  ) {
    const { session } = this
    const { config, preparedCall } = route === undefined ? await this.modelCall(turn, step, signal) : { config: route }

    const header = canonicalHeader({
      config,
      ...preparedCall === undefined ? {} : { adapterDefaults: preparedCall.adapterDefaults },
      ...system ? { system } : {},
      ...tools.length > 0 ? { tools } : {},
    })
    const baseline = this.session.requestHeader()
    if (!this.requestHeaderLogged) {
      this.session.append('request/header', { header, reason: baseline === undefined ? 'initial' : 'resume' })
      this.requestHeaderLogged = true
    } else if (baseline === undefined || !headerEquals(baseline, header)) {
      this.session.append('request/header', { header, reason: 'change' })
    }

    const contextWindow = preparedCall?.context?.contextWindow
    const requestContext = {
      provider: config.provider,
      model: config.model,
      ...contextWindow === undefined ? {} : { contextWindow },
    }
    const previousContext = session.requestContext()
    if (previousContext?.provider !== requestContext.provider
      || previousContext.model !== requestContext.model
      || previousContext.contextWindow !== requestContext.contextWindow) {
      session.append('request/context', requestContext)
    }
    signal.throwIfAborted()

    const request = markAgentLoopRequest(deepFreeze({
      ...header.config,
      messages: boundaryMessages,
      ...header.system !== undefined ? { system: header.system } : {},
      ...header.tools !== undefined ? { tools: header.tools } : {},
      sessionId: this.session.id,
      signal,
    }))
    return { request, header, ...preparedCall === undefined ? {} : { preparedCall } }
  }

  async modelCall(turn, step, signal) {
    const persistedHeader = this.session.requestHeader()
    const persistedConfig = persistedHeader?.config
    const route = { provider: this.options.provider ?? '', model: this.options.model ?? '' }
    const reasoningEffort = persistedConfig?.provider === route.provider
      && persistedConfig.model === route.model
      && persistedHeader?.adapterDefaults?.reasoningEffort !== true
      ? persistedConfig.reasoningEffort
      : undefined
    const maxTokens = this.options.maxTokens
    const seedConfig = deepFreeze(structuredClone(
      this.requestHeaderLogged
        ? requestProposal(persistedHeader)
        : {
          ...route,
          ...reasoningEffort === undefined ? {} : { reasoningEffort },
          ...maxTokens === undefined ? {} : { maxTokens },
        },
    ))
    const proposedConfig = await this.dispatch.waterfall(
      'agent/request', { turn, step, signal },
      () => Promise.resolve(seedConfig),
    )
    signal.throwIfAborted()
    if (!proposedConfig.provider || !proposedConfig.model) {
      throw new Error('No model is selected: choose a provider and model in the model settings before sending (embedders set AgentOptions.provider and AgentOptions.model, or supply both through the agent/request waterfall)')
    }
    try {
      const preparedCall = await this.loopCtx.llm.prepareCall(proposedConfig, signal)
      signal.throwIfAborted()
      return { config: preparedCall.config, preparedCall }
    } catch (error) {
      if (!(error instanceof LlmError) || error.code !== 'NO_ADAPTER') throw error
      return { config: proposedConfig }
    }
  }
}
