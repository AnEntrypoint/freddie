import { LlmError } from '@freddie/freddie-llm'
import { headerEquals } from '@freddie/freddie-session'
import { MessageRecorder, FINISH_KINDS } from './recorder.js'
import { toFxTools } from './tools.js'

function usageOf(usage) {
  return {
    inputTokens: usage.inputTokens,
    outputTokens: usage.outputTokens,
    ...usage.cacheReadTokens === undefined ? {} : { cacheReadTokens: usage.cacheReadTokens },
    ...usage.cacheWriteTokens === undefined ? {} : { cacheWriteTokens: usage.cacheWriteTokens },
    ...usage.reasoningTokens === undefined ? {} : { reasoningTokens: usage.reasoningTokens },
  }
}

export function shouldLogHeader(logged, header) {
  return logged === undefined || !headerEquals(logged, header)
}

const textOf = message => message.content.filter(block => block.type === 'text').map(block => block.text).join('\n\n')
const isPlainUser = message => message.role === 'user' && message.content.every(block => block.type !== 'tool-result')

const PROVIDER_STATUS = /^provider answered (\d{3})\b/

function classifyFailure(error) {
  if (!(error instanceof LlmError) || error.failure?.code !== 'UNKNOWN') return error
  const status = Number(PROVIDER_STATUS.exec(error.message)?.[1])
  const code = status === 429 ? 'RATE_LIMIT' : status >= 500 && status <= 599 ? 'SERVER' : undefined
  if (code === undefined) return error
  return new LlmError(error.message, code, { ...error.failure, code })
}

export function splitPrompt(messages) {
  const last = messages.at(-1)
  if (last === undefined || !isPlainUser(last)) throw new Error('fx engine: the conversation does not end in a user message, so there is nothing to prompt with')
  let start = messages.length - 1
  while (start > 0 && isPlainUser(messages[start - 1])) start -= 1
  return { context: messages.slice(0, start), input: messages.slice(start).map(textOf).join('\n\n') }
}

export class FxEngine {
  constructor({ createAgent, providerFor }) {
    this.createAgent = createAgent
    this.providerFor = providerFor
  }

  async step({ request, header, turn, step, session, signal, runToolCall, compact }) {
    const source = { provider: request.provider, model: request.model }
    let recorder = new MessageRecorder(session, turn, step, source)
    const stop = new AbortController()
    const forward = () => stop.abort(signal.reason)
    signal.addEventListener('abort', forward, { once: true })
    let concluded = false
    const tools = toFxTools(request.tools ?? [], async (name, input, context) => {
      recorder.flush(FINISH_KINDS.toolCalls)
      const call = recorder.claim(context?.executionId, name)
      const outcome = await runToolCall(call, signal)
      if (outcome.concluded) {
        concluded = true
        stop.abort()
      }
      return { content: outcome.content, isError: outcome.isError }
    })
    const agent = this.createAgent({
      instructions: request.system,
      tools,
      nativeTools: false,
      model: request.model,
      maxTokens: request.maxTokens,
      reasoningEffort: request.reasoningEffort,
      hooks: { beforeStep: async ({ step: fxStep }) => { if (fxStep === 0) return undefined; session.append('step/end', { turn, step: step + fxStep - 1 }); const replace = await compact(); if (shouldLogHeader(session.requestHeader(), header)) session.append('request/header', { header, reason: 'change' }); return replace === undefined ? undefined : { replace } } },
      ...this.providerFor === undefined ? {} : { customProvider: this.providerFor(request.provider) },
    })
    const { context, input } = splitPrompt(request.messages)
    const turnHandle = agent.session(request.sessionId, { context, instructions: request.system }).prompt(input, { signal: stop.signal })
    try {
      for await (const event of turnHandle) {
        if (event.type === 'step_start' && event.step > 0) {
          recorder.flush(FINISH_KINDS.toolCalls)
          session.append('step/start', { turn, step: step + event.step })
          recorder = new MessageRecorder(session, turn, step + event.step, source)
        }
        this.handle(recorder, event)
      }
      const result = await turnHandle.result
      if (result.stopReason === 'error') throw new LlmError(result.error?.message ?? 'fx agent turn failed', 'UNKNOWN', { message: result.error?.message ?? 'fx agent turn failed', code: 'UNKNOWN' })
      recorder.flush(result.stopReason === 'max_output_tokens' ? FINISH_KINDS.maxTokens : FINISH_KINDS.stop)
      if (result.stopReason === 'max_output_tokens') return { kind: 'max-tokens' }
      return { kind: 'completed' }
    } catch (error) {
      if (concluded && stop.signal.aborted && !signal.aborted) {
        recorder.flush(FINISH_KINDS.stop)
        return { kind: 'completed' }
      }
      throw classifyFailure(error)
    } finally {
      signal.removeEventListener('abort', forward)
    }
  }

  handle(recorder, event) {
    switch (event.type) {
      case 'text_delta': return recorder.text('text', event.text)
      case 'reasoning_delta': return recorder.text('reasoning', event.text)
      case 'usage': return recorder.usage(usageOf(event.usage))
      case 'tool_start': return recorder.toolCall(event.id, event.name, event.input)
      default: return undefined
    }
  }
}
