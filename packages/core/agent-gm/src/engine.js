import { callModel } from 'gm-lib'
import { FINISH_KINDS, MessageRecorder } from '@freddie/freddie-agent'
import { CONTEXT_WINDOW_EXCEEDED_CODE, LlmError, isContextWindowExceededError } from '@freddie/freddie-llm'
import { picturedContent, picturedMessages, resultContentOf, toGmMessages, toGmTools } from './messages.js'
import { AttemptProbe } from './failure.js'

export const usageOf = (raw) => {
  const cacheRead = raw.cacheReadTokens
  return {
    inputTokens: raw.inputTokens ?? 0,
    outputTokens: raw.outputTokens ?? 0,
    ...cacheRead === undefined ? {} : { cacheReadTokens: cacheRead },
    ...raw.cacheWriteTokens === undefined ? {} : { cacheWriteTokens: raw.cacheWriteTokens },
    ...raw.reasoningTokens === undefined ? {} : { reasoningTokens: raw.reasoningTokens },
  }
}

const finishKindOf = (stopReason) => (stopReason === 'max_output_tokens' ? FINISH_KINDS.maxTokens : FINISH_KINDS.stop)

export class GmEngine {
  constructor({ routeFor, transport, readImage = async () => undefined }) {
    this.routeFor = routeFor
    this.transport = transport
    this.readImage = readImage
    this.ownedAttempts = new WeakMap()
  }

  ownedAttempt(session, turn, step) {
    const last = this.ownedAttempts.get(session)
    const count = last?.turn === turn && last.step === step ? last.count + 1 : 1
    this.ownedAttempts.set(session, { turn, step, count })
    return count
  }

  async call(params) {
    try {
      return await callModel({ fetch: this.transport, ...params })
    } catch (error) {
      if (error.status === 400 && !params.signal?.aborted && isContextWindowExceededError(error.message)) {
        throw new LlmError(error.message, CONTEXT_WINDOW_EXCEEDED_CODE, { status: 400, cause: error })
      }
      throw error
    }
  }

  async step({ request, turn, step, session, signal, runToolCall, enterStep, headerFor }) {
    const source = { provider: request.provider, model: request.model }
    const { provider, apiKey } = await this.routeFor(request.provider, request.model)
    let tools = toGmTools(request.tools ?? [])
    let current = request
    const messages = toGmMessages(await picturedMessages(request.messages, this.readImage))
    let recorder = new MessageRecorder(session, turn, step, source)
    for (let modelStep = 0; ; modelStep++) {
      if (modelStep > 0) {
        session.append('step/end', { turn, step: step + modelStep - 1 })
        session.append('step/start', { turn, step: step + modelStep })
        const entered = await enterStep(step + modelStep)
        if (entered.kind === 'reject') return { kind: 'blocked' }
        current = (await headerFor(modelStep)).request
        tools = toGmTools(current.tools ?? [])
        recorder = new MessageRecorder(session, turn, step + modelStep, source)
        if (entered.messages !== undefined) messages.splice(0, messages.length, ...toGmMessages(await picturedMessages(entered.messages, this.readImage)))
      }
      const owned = modelStep === 0
      const probe = new AttemptProbe()
      const reply = await this.call({
        provider: owned ? { ...provider, retry: { ...provider.retry, attempts: 1, priorAttempts: this.ownedAttempt(session, turn, step) - 1 } } : provider,
        apiKey,
        ...owned ? { fetch: probe.fetch(this.transport), onEvent: probe.onEvent } : {},
        system: current.system,
        messages,
        tools,
        effort: current.reasoningEffort,
        signal,
        onDelta: (delta) => {
          if (delta.type === 'reasoning_delta') recorder.text('reasoning', delta.delta)
          else if (delta.type === 'text_delta') recorder.text('text', delta.delta)
          else if (delta.type === 'tool_args_delta') recorder.toolInputDelta(delta.id ?? `index_${delta.index}`, delta.name, delta.delta)
        },
      }).catch((error) => {
        if (signal?.aborted) {
          recorder.interrupt()
          throw error
        }
        throw owned ? probe.classify(error) : error
      })
      recorder.usage(usageOf(reply.usage))
      if (reply.toolCalls.length === 0) {
        recorder.flush(finishKindOf(reply.stopReason))
        return reply.stopReason === 'max_output_tokens' ? { kind: 'max-tokens' } : { kind: 'completed' }
      }
      messages.push({ role: 'assistant', text: reply.text, reasoning: reply.reasoning, toolCalls: reply.toolCalls })
      for (const call of reply.toolCalls) {
        recorder.adopt(call.id)
        recorder.toolCall(call.id, call.name, call.input)
      }
      recorder.flush(FINISH_KINDS.toolCalls)
      let concluded = false
      for (const call of reply.toolCalls) {
        const claimed = recorder.claim(call.id, call.name)
        const outcome = await runToolCall(claimed, signal, step + modelStep)
        messages.push({ role: 'tool', id: call.id, content: resultContentOf(await picturedContent(outcome.content ?? [], this.readImage)) })
        if (outcome.concluded) concluded = true
      }
      if (concluded) return { kind: 'completed' }
    }
  }
}
