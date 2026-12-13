const textOf = (blocks) => (blocks ?? []).filter(block => block.type === 'text').map(block => block.text).join('')

const resultTextOf = (content) => {
  if (typeof content === 'string') return content
  if (Array.isArray(content)) return content.filter(block => block.type === 'text').map(block => block.text).join('')
  return JSON.stringify(content ?? null)
}

export function toGmMessages(messages) {
  const out = []
  for (const message of messages) {
    if (message.role === 'user') {
      const results = message.content.filter(block => block.type === 'tool-result')
      if (results.length === 0) out.push({ role: 'user', content: textOf(message.content) })
      for (const result of results) out.push({ role: 'tool', id: result.toolCallId, content: resultTextOf(result.content) })
    } else if (message.role === 'assistant') {
      const calls = message.content.filter(block => block.type === 'tool-call')
      out.push({
        role: 'assistant',
        text: textOf(message.content),
        toolCalls: calls.map(call => ({ id: call.id, name: call.name, input: JSON.parse(call.arguments || '{}') })),
      })
    }
  }
  return out
}

export function toGmTools(definitions) {
  return definitions.map(definition => ({ name: definition.name, description: definition.description, inputSchema: definition.parameters }))
}
