import { BlockAssembler, CallId, createAssistantMessage } from '@freddie/freddie-llm'

const FINISH_KINDS = { stop: 'stop', toolCalls: 'tool-calls', maxTokens: 'max-tokens' }

const DELTA_TYPES = { text: 'text-delta', reasoning: 'reasoning-delta' }

function closedBlock(block) {
  if (block.type === 'tool-call') return { type: 'tool-call', id: CallId(block.id), name: block.name, arguments: block.arguments }
  return { type: block.type, text: block.text }
}

export class MessageRecorder {
  blocks = []
  unclaimed = []
  announced = new Set()
  started = new Set()
  open
  pendingUsage
  chunkSeqs = []
  assembler = new BlockAssembler()

  constructor(session, turn, step, source) {
    this.session = session
    this.turn = turn
    this.step = step
    this.source = source
  }

  emit(chunk) {
    this.chunkSeqs.push(this.session.append('assistant/chunk', { turn: this.turn, step: this.step, chunk }).seq)
    this.assembler.push(chunk)
  }

  openBlock(block) {
    this.closeOpen()
    const index = this.blocks.length
    this.blocks.push(block)
    this.open = index
    this.emit({ type: 'block-start', index, blockType: block.type })
    return index
  }

  closeOpen() {
    if (this.open === undefined) return
    this.emit({ type: 'block-end', index: this.open, block: closedBlock(this.blocks[this.open]) })
    this.open = undefined
  }

  text(kind, text) {
    const current = this.open === undefined ? undefined : this.blocks[this.open]
    const index = current?.type === kind ? this.open : this.openBlock({ type: kind, text: '' })
    this.blocks[index].text += text
    this.emit({ type: DELTA_TYPES[kind], index, text })
  }

  toolInputDelta(id, name, delta) {
    const current = this.open === undefined ? undefined : this.blocks[this.open]
    const index = current?.type === 'tool-call' && current.id === id
      ? this.open
      : this.openBlock({ type: 'tool-call', id, name, arguments: '' })
    this.blocks[index].arguments += delta
    this.announced.add(id)
    this.emit({ type: 'tool-call-delta', index, id, name, argumentsDelta: delta })
  }

  toolCall(id, name, input) {
    if (this.started.has(id)) return
    this.started.add(id)
    const streamed = this.blocks.findIndex(block => block.type === 'tool-call' && block.id === id)
    if (streamed >= 0) {
      const block = this.blocks[streamed]
      if (this.open === streamed) this.closeOpen()
      this.unclaimed.push(block)
      return
    }
    this.announced.add(id)
    const block = { type: 'tool-call', id, name, arguments: JSON.stringify(input ?? {}) }
    const index = this.openBlock(block)
    this.emit({ type: 'tool-call-delta', index, id, name, argumentsDelta: block.arguments })
    this.closeOpen()
    this.unclaimed.push(block)
  }

  adopt(callId) {
    if (this.blocks.some(block => block.type === 'tool-call' && block.id === callId)) return
    const streamed = this.blocks.find(block => block.type === 'tool-call' && String(block.id).startsWith('index_'))
    if (streamed !== undefined) streamed.id = callId
  }

  claim(executionId, name) {
    const at = this.unclaimed.findIndex(block => block.id === executionId)
    const index = at >= 0 ? at : this.unclaimed.findIndex(block => block.name === name)
    if (index < 0) throw new Error(`engine executed tool "${name}" (${executionId}) without a tool_start for it`)
    return this.unclaimed.splice(index, 1)[0]
  }

  usage(value) {
    this.pendingUsage = value
  }

  interrupt() {
    const content = this.assembler.interruptedBlocks()
    if (content.length === 0) return
    const message = createAssistantMessage({ content, source: this.source })
    this.session.append('assistant/message', { turn: this.turn, step: this.step, message, interrupted: true }, { surfaceOp: 'append', sourceEventSeqs: this.chunkSeqs })
  }

  flush(finishKind) {
    if (this.blocks.length === 0) return undefined
    this.closeOpen()
    if (this.pendingUsage !== undefined) this.emit({ type: 'usage', usage: this.pendingUsage })
    this.emit({ type: 'finish', reason: { kind: finishKind } })
    const message = createAssistantMessage({ content: this.assembler.blocks(), source: this.source })
    this.session.append('assistant/message', { turn: this.turn, step: this.step, message }, { surfaceOp: 'append', sourceEventSeqs: this.chunkSeqs })
    this.blocks = []
    this.open = undefined
    this.pendingUsage = undefined
    this.chunkSeqs = []
    this.assembler = new BlockAssembler()
    return message
  }
}

export { FINISH_KINDS }
