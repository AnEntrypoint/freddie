const textOf = (blocks) => (blocks ?? []).filter(block => block.type === 'text').map(block => block.text).join('')

const resultContentOf = (content) => {
  if (typeof content === 'string') return content
  if (!Array.isArray(content)) return JSON.stringify(content ?? null)
  if (content.every(block => block.type === 'text')) return content.map(block => block.text).join('')
  return content.map(block => (block.type === 'image' ? { type: 'image', mediaType: block.mediaType ?? block.media_type, data: block.data } : { type: 'text', text: String(block.text ?? '') }))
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
