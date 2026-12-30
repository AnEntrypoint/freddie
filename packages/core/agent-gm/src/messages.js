const textOf = (blocks) => (blocks ?? []).filter(block => block.type === 'text').map(block => block.text).join('')

export const resultContentOf = (content) => {
  if (typeof content === 'string') return content
  if (!Array.isArray(content)) return JSON.stringify(content ?? null)
  if (content.every(block => block.type === 'text')) return content.map(block => block.text).join('')
  return content.map((block) => {
    if (block.type !== 'image') return { type: 'text', text: String(block.text ?? '') }
    if (block.data === undefined) return { type: 'text', text: '[picture]' }
    return { type: 'image', mediaType: block.mediaType ?? block.media_type, data: block.data }
  })
}

const base64Of = (bytes) => {
  let binary = ''
  for (let at = 0; at < bytes.length; at += 0x8000) binary += String.fromCharCode(...bytes.subarray(at, at + 0x8000))
  return btoa(binary)
}

const picturedBlock = async (block, readImage) => {
  if (block.type !== 'image' || block.attachment === undefined) return block
  const stored = await readImage(block.attachment)
  if (stored === undefined) return block
  return { type: 'image', mediaType: stored.ref.mediaType, data: base64Of(stored.data) }
}

export async function picturedContent(content, readImage) {
  if (!Array.isArray(content)) return content
  return Promise.all(content.map(block => picturedBlock(block, readImage)))
}

export async function picturedMessages(messages, readImage) {
  return Promise.all(messages.map(async message => ({
    ...message,
    content: await Promise.all(message.content.map(async block => (block.type === 'tool-result' ? { ...block, content: await picturedContent(block.content, readImage) } : block))),
  })))
}

const inputOf = (raw) => {
  try {
    return JSON.parse(raw || '{}')
  } catch {
    return { __invalid: raw }
  }
}

export function toGmMessages(messages, { annotate = false } = {}) {
  const out = []
  const names = new Map()
  for (const message of messages) {
    if (message.role === 'user') {
      const results = message.content.filter(block => block.type === 'tool-result')
      if (results.length === 0) out.push({ role: 'user', content: textOf(message.content) })
      for (const result of results) {
        out.push({
          role: 'tool',
          id: result.toolCallId,
          ...annotate ? { name: names.get(result.toolCallId), isError: result.isError === true } : {},
          content: resultContentOf(result.content),
        })
      }
    } else if (message.role === 'assistant') {
      const calls = message.content.filter(block => block.type === 'tool-call')
      for (const call of calls) names.set(call.id, call.name)
      out.push({
        role: 'assistant',
        text: textOf(message.content),
        reasoning: (message.content ?? []).filter(block => block.type === 'reasoning').map(block => block.text).join(''),
        toolCalls: calls.map(call => ({ id: call.id, name: call.name, input: inputOf(call.arguments) })),
      })
    }
  }
  return out
}

export function toGmTools(definitions) {
  return definitions.map(definition => ({ name: definition.name, description: definition.description, inputSchema: definition.parameters }))
}
