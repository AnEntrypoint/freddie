export function thinkingOff(transport) {
  return (url, init) => {
    if (typeof init?.body !== 'string') return transport(url, init)
    const body = JSON.parse(init.body)
    if (body.reasoning_effort !== 'off') return transport(url, init)
    delete body.reasoning_effort
    return transport(url, { ...init, body: JSON.stringify({ ...body, thinking: { type: 'disabled' } }) })
  }
}

const idleError = (idleMs) => new Error(`the provider sent no data for ${Math.round(idleMs / 1000)} s; the connection was dropped`)

export function idleTimeout(transport, idleMs) {
  return async (url, init) => {
    const stalled = new AbortController()
    const signal = init?.signal === undefined || init.signal === null ? stalled.signal : AbortSignal.any([init.signal, stalled.signal])
    let timer
    let onIdle = () => stalled.abort(idleError(idleMs))
    const arm = () => {
      clearTimeout(timer)
      timer = setTimeout(() => onIdle(), idleMs)
    }
    arm()
    let response
    try {
      response = await transport(url, { ...init, signal })
    } catch (error) {
      clearTimeout(timer)
      throw error
    }
    if (response.body === null) {
      clearTimeout(timer)
      return response
    }
    const reader = response.body.getReader()
    const body = new ReadableStream({
      start(controller) {
        onIdle = () => {
          const error = idleError(idleMs)
          controller.error(error)
          stalled.abort(error)
        }
        arm()
      },
      async pull(controller) {
        const { done, value } = await reader.read()
        if (done) {
          clearTimeout(timer)
          controller.close()
          return
        }
        arm()
        controller.enqueue(value)
      },
      cancel(reason) {
        clearTimeout(timer)
        return reader.cancel(reason)
      },
    })
    return new Response(body, { status: response.status, statusText: response.statusText, headers: response.headers })
  }
}
