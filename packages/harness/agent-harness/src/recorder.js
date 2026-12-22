import { FINISH_KINDS, MessageRecorder } from '@freddie/freddie-agent'
import { CallId, createToolResultMessage } from '@freddie/freddie-llm'

const UNANSWERED = 'The turn ended before this call had a result.'

function sum(left, right) {
  return Object.fromEntries([...new Set([...Object.keys(left), ...Object.keys(right)])].map(key => [key, (left[key] ?? 0) + (right[key] ?? 0)]))
}

export class TurnRecorder {
  pending = new Map()
  queue = []
  written = false
  ended = false
  counted

  constructor({ session, turn, step, source }) {
    this.session = session
    this.turn = turn
    this.step = step
    this.source = source
    this.recorder = new MessageRecorder(session, turn, step, source)
  }

  open() {
    if (this.ended) this.flush(FINISH_KINDS.stop)
    if (this.written) {
      this.session.append('step/end', { turn: this.turn, step: this.step })
      this.step += 1
      this.session.append('step/start', { turn: this.turn, step: this.step })
      this.recorder = new MessageRecorder(this.session, this.turn, this.step, this.source)
      this.written = false
    }
    return this.recorder
  }

  flush(finishKind) {
    if (this.counted !== undefined) this.recorder.usage(this.counted)
    if (this.recorder.flush(finishKind) !== undefined) {
      this.written = true
      this.counted = undefined
    }
    this.ended = false
  }

  inOrder(run) {
    this.queue.push({ run })
    this.drain()
  }

  drain() {
    for (;;) {
      const at = this.pending.size === 0 ? 0 : this.queue.findIndex(entry => this.pending.has(entry.result?.id))
      const [entry] = at < 0 ? [] : this.queue.splice(at, 1)
      if (entry === undefined) return
      if (entry.result === undefined) entry.run()
      else this.settle(entry.result)
    }
  }

  text(kind, delta) {
    this.inOrder(() => this.open().text(kind, delta))
  }

  message() {
    this.inOrder(() => { this.ended = !this.written })
  }

  usage(usage) {
    this.inOrder(() => { this.counted = this.counted === undefined ? usage : sum(this.counted, usage) })
  }

  calls(calls) {
    this.inOrder(() => {
      const recorder = this.open()
      for (const call of calls) recorder.toolCall(call.id, call.name, call.input)
      this.flush(FINISH_KINDS.toolCalls)
      for (const { id, name, input } of calls) {
        const event = this.session.append('tool/call', { turn: this.turn, step: this.step, callId: CallId(id), name, arguments: JSON.stringify(input ?? {}) })
        this.pending.set(id, event.seq)
      }
    })
  }

  result(result) {
    this.queue.push({ result })
    this.drain()
  }

  settle({ id, text, isError }) {
    const seq = this.pending.get(id)
    if (seq === undefined) return
    this.pending.delete(id)
    this.session.append('tool/result', {
      turn: this.turn,
      step: this.step,
      message: createToolResultMessage({ callId: CallId(id), content: [{ type: 'text', text }], isError }),
    }, { surfaceOp: 'append', sourceEventSeqs: [seq] })
  }

  settleAll() {
    while (this.pending.size > 0) {
      for (const id of this.pending.keys()) this.settle({ id, text: UNANSWERED, isError: true })
      this.drain()
    }
  }

  finish() {
    this.settleAll()
    if (!this.written) this.flush(FINISH_KINDS.stop)
  }

  interrupt() {
    this.settleAll()
    if (!this.written) this.recorder.interrupt()
  }
}
