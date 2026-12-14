export function thinkingOff(transport) {
  return (url, init) => {
    if (typeof init?.body !== 'string') return transport(url, init)
    const body = JSON.parse(init.body)
    if (body.reasoning_effort !== 'off') return transport(url, init)
    delete body.reasoning_effort
    return transport(url, { ...init, body: JSON.stringify({ ...body, thinking: { type: 'disabled' } }) })
  }
}
