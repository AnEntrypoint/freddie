
import { Service } from '@freddie/cordis'
import z from '@freddie/schemastery'
import { freezeMessage } from '@freddie/freddie-llm'
import { codePointLength, DEFAULTS, PRUNE_MARKER, resolveConfig } from './config.js'

export { codePointLength, DEFAULTS, PRUNE_MARKER, resolveConfig } from './config.js'

class ToolResultPruner extends Service {
  static inject = ['tokenMeter']

  static Config = z.object({
    thresholdChars: z.number().step(1).min(1).default(DEFAULTS.thresholdChars),
    headChars: z.number().step(1).min(0).default(DEFAULTS.headChars),
    tailChars: z.number().step(1).min(0).default(DEFAULTS.tailChars),
  })

  config

  constructor(ctx, config = {}) {
    super(ctx, 'toolResultPruner')
    this.config = resolveConfig(config)
  }

  measureContent(blocks) {
    let chars = 0
    for (const block of blocks) {
      if (block.type === 'text') chars += codePointLength(block.text)
    }
    return chars
  }

  lineSpan(blocks, start, end) {
    const points = Array.from(blocks.filter(block => block.type === 'text').map(block => block.text).join(''))
    const headBreak = points.lastIndexOf('\n', start - 1)
    const tailBreak = points.indexOf('\n', end)
    return {
      removedStart: start > 0 && headBreak >= 0 ? headBreak + 1 : start,
      removedEnd: tailBreak >= 0 && tailBreak + 1 < points.length ? tailBreak + 1 : end,
    }
  }

  pruneContent(blocks) {
    const totalChars = this.measureContent(blocks)
    if (totalChars <= this.config.thresholdChars) return null

    const { removedStart, removedEnd } = this.lineSpan(blocks, this.config.headChars, totalChars - this.config.tailChars)
    const pruned = []
    let consumed = 0
    let markerInserted = false

    for (const block of blocks) {
      if (block.type !== 'text') {
        pruned.push(block)
        continue
      }

      const points = Array.from(block.text)
      const blockStart = consumed
      const blockEnd = blockStart + points.length
      const headEnd = Math.min(points.length, Math.max(0, removedStart - blockStart))
      const tailStart = Math.min(points.length, Math.max(0, removedEnd - blockStart))
      const intersectsRemoved = blockStart < removedEnd && blockEnd > removedStart
      const marker = intersectsRemoved && !markerInserted ? PRUNE_MARKER : ''
      if (marker.length > 0) markerInserted = true
      const text = points.slice(0, headEnd).join('')
        + marker
        + points.slice(tailStart).join('')
      if (text.length > 0) pruned.push({ ...block, text })
      consumed = blockEnd
    }

    if (!markerInserted) throw new Error('tool-result prune: failed to locate the removed text span')
    const charsAfter = this.measureContent(pruned)
    if (charsAfter > this.config.thresholdChars || charsAfter >= totalChars) {
      throw new Error('tool-result prune: replacement must be smaller and within threshold')
    }
    return pruned
  }

  pruneSession(session) {
    const candidates = []
    for (const seq of [...session.surface.nodes]) {
      const event = session.events[seq]
      if (event?.type === 'tool/result') candidates.push({ seq, event })
    }

    const pruned = []
    let charsRemoved = 0
    for (const { seq, event } of candidates) {
      const result = event.data.message.content[0]
      const content = this.pruneContent(result.content)
      if (content === null) continue
      const charsBefore = this.measureContent(result.content)
      const charsAfter = this.measureContent(content)
      const message = freezeMessage({
        ...event.data.message,
        content: [{
          ...result,
          content,
        }],
      })
      session.append('compaction/prune', {
        shadowedRange: { start: seq, end: seq },
        shadowedSeqs: [seq],
        shadowedTokenCount: this.ctx.tokenMeter.estimateMessage(event.data.message),
      })
      const replacement = session.append('tool/result', {
        ...event.data,
        message,
      }, {
        surfaceOp: { op: 'replace', start: seq, end: seq },
        sourceEventSeqs: [seq],
      })
      pruned.push({
        originalSeq: seq,
        replacementSeq: replacement.seq,
        callId: event.data.message.source.callId,
        charsBefore,
        charsAfter,
      })
      charsRemoved += charsBefore - charsAfter
    }
    return { pruned, charsRemoved }
  }
}

export default ToolResultPruner
