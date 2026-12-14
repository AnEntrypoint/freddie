import { CallId, EMPTY_RESPONSE_CODE } from '@freddie/freddie-llm'

function finishOf(reply, blocks) {
  if (reply.stopReason === 'max_output_tokens') return { kind: 'max-tokens' }
  if (reply.stopReason === 'refused') return { kind: 'error', failure: { message: 'model refused the request', code: 'REFUSED' } }
  if (reply.toolCalls.length > 0) return { kind: 'tool-calls' }
  if (blocks === 0) return { kind: 'error', failure: { message: 'model returned a completed response with no content', code: EMPTY_RESPONSE_CODE } }
  return { kind: 'stop' }
}

export async function* streamReply(call, usageOf) {
  const queue = []
  let wake
  let settled = false
  let failure
  const push = (chunk) => {
    queue.push(chunk)
    wake?.()
  }
  const open = []
  let reasoning
  let text
  const delta = (kind, piece) => {
    let block = kind === 'reasoning' ? reasoning : text
    if (block === undefined) {
      block = { index: open.length, kind, text: '' }
      open.push(block)
      if (kind === 'reasoning') reasoning = block
      else text = block
      push({ type: 'block-start', index: block.index, blockType: kind })
    }
    block.text += piece
    push({ type: `${kind}-delta`, index: block.index, text: piece })
  }
  const done = call((event) => {
    if (event.type === 'reasoning_delta') delta('reasoning', event.delta)
    else if (event.type === 'text_delta') delta('text', event.delta)
  }).then((reply) => {
    for (const block of open) push({ type: 'block-end', index: block.index, block: { type: block.kind, text: block.text } })
    for (const toolCall of reply.toolCalls) {
      const index = open.length
      const args = JSON.stringify(toolCall.input)
      open.push({ index })
      push({ type: 'block-start', index, blockType: 'tool-call' })
      push({ type: 'tool-call-delta', index, id: CallId(toolCall.id), name: toolCall.name, argumentsDelta: args })
      push({ type: 'block-end', index, block: { type: 'tool-call', id: CallId(toolCall.id), name: toolCall.name, arguments: args } })
    }
    const usage = usageOf(reply.usage ?? {})
    if (usage.inputTokens + usage.outputTokens > 0) push({ type: 'usage', usage })
    push({ type: 'finish', reason: finishOf(reply, open.length) })
  }, (error) => {
    failure = { error }
  }).finally(() => {
    settled = true
    wake?.()
  })
  try {
    while (true) {
      while (queue.length > 0) yield queue.shift()
      if (settled) break
      await new Promise((resolve) => { wake = resolve })
    }
    await done
    if (failure !== undefined) throw failure.error
  } finally {
    wake = undefined
  }
}
