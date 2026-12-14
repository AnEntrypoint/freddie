import { LlmError } from '@freddie/freddie-llm'

const RATE_LIMIT_STATUS = 429
const NOT_RETRYABLE_SERVER_STATUSES = new Set([501, 505])

const retryAfterMs = (response) => {
  const raw = response.headers.get('retry-after')?.trim() ?? ''
  if (!/^\d+$/.test(raw)) return undefined
  const ms = Number(raw) * 1000
  return ms > 0 && Number.isFinite(ms) ? ms : undefined
}

export class AttemptProbe {
  #last
  #retryAfterMs

  fetch(transport) {
    return async (url, init) => {
      const response = await transport(url, init)
      this.#retryAfterMs = retryAfterMs(response)
      return response
    }
  }

  onEvent = (event) => {
    if (event.type === 'transport.start') {
      this.#last = undefined
      this.#retryAfterMs = undefined
    } else if (event.type === 'transport.response') {
      this.#last = { transport: false, status: event.status, requestId: event.requestId }
    } else if (event.type === 'transport.error') {
      this.#last = { transport: true }
    }
  }

  classify(error) {
    const last = this.#last
    if (last === undefined || error instanceof LlmError) return error
    if (last.transport) return new LlmError(error.message, 'TRANSPORT', { cause: error })
    const { status, requestId } = last
    const code = status === RATE_LIMIT_STATUS
      ? 'RATE_LIMIT'
      : status >= 500 && status <= 599 && !NOT_RETRYABLE_SERVER_STATUSES.has(status) ? 'SERVER' : undefined
    if (code === undefined) return error
    return new LlmError(error.message, code, {
      status,
      cause: error,
      ...this.#retryAfterMs === undefined ? {} : { providerRetryAfterMs: this.#retryAfterMs },
      ...typeof requestId === 'string' && requestId.length > 0 ? { requestId } : {},
    })
  }
}
