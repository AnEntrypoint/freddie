import { attributionHeaders, LlmError } from '@freddie/freddie-llm'

export async function discoverModels(request, { baseURL, apiKey }) {
  let response
  try {
    response = await fetch(`${baseURL.replace(/\/+$/u, '')}/models`, {
      method: 'GET',
      headers: { ...attributionHeaders(), authorization: `Bearer ${apiKey}`, accept: 'application/json' },
      ...request.signal === undefined ? {} : { signal: request.signal },
    })
  } catch (error) {
    if (request.signal?.aborted) throw error
    throw new LlmError(`model listing from ${baseURL} failed`, 'TRANSPORT', { cause: error })
  }
  if (!response.ok) {
    throw new LlmError(
      `model listing from ${baseURL} failed (HTTP ${response.status})`,
      response.status === 401 || response.status === 403 ? 'AUTH' : response.status >= 500 ? 'SERVER' : 'INVALID_REQUEST',
      { status: response.status },
    )
  }
  const body = await response.json()
  const listed = Array.isArray(body?.data) ? body.data : Array.isArray(body) ? body : []
  return listed.flatMap((entry) => {
    const id = typeof entry?.id === 'string' ? entry.id : ''
    if (id.length === 0) return []
    return [{ id, ...typeof entry.name === 'string' && entry.name.length > 0 ? { name: entry.name } : {} }]
  })
}
