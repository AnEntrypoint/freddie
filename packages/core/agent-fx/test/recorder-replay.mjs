import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { FINISH_KINDS, MessageRecorder } from '../src/recorder.js'

const here = dirname(fileURLToPath(import.meta.url))
const reference = JSON.parse(readFileSync(join(here, 'fixtures', 'node-recorded-reply.json'), 'utf8'))
const source = { provider: 'deepseek-official', model: 'syn:small:text' }

export function replay(RecorderClass) {
  const events = []
  const session = { append(type, data, options) { events.push({ type, data, options }); return { seq: events.length } } }
  for (const step of reference.steps) {
    const recorder = new RecorderClass(session, reference.turn, step.step, source)
    for (const block of step.blocks) {
      if (block.kind === 'tool-call') {
        recorder.toolCall(block.id, block.name, JSON.parse(block.arguments))
        recorder.flush(FINISH_KINDS.toolCalls)
        recorder.claim(block.id, block.name)
      } else {
        for (const delta of block.deltas) recorder.text(block.kind, delta)
      }
    }
    recorder.flush(FINISH_KINDS.stop)
  }
  return events.filter(event => event.type === 'assistant/chunk').map(event => event.data.chunk)
}

function messagesOf(chunks) {
  const messages = []
  let current = []
  for (const chunk of chunks) {
    current.push(chunk)
    if (chunk.type === 'finish') {
      messages.push(current)
      current = []
    }
  }
  return messages
}

export function compare(chunks) {
  const problems = []
  const expected = reference.steps.flatMap(step => step.blocks.map(block => ({ step: step.step, block })))
  const messages = messagesOf(chunks)
  if (messages.length !== expected.length) problems.push({ messages: messages.length, expectedMessages: expected.length })
  expected.forEach(({ step, block }, position) => {
    const message = messages[position] ?? []
    if (block.kind === 'tool-call') {
      const delta = message.find(chunk => chunk.type === 'tool-call-delta')
      const same = delta !== undefined
        && delta.id === block.id
        && delta.name === block.name
        && JSON.stringify(JSON.parse(delta.argumentsDelta)) === JSON.stringify(JSON.parse(block.arguments))
      if (!same) problems.push({ step, kind: 'tool-call', id: block.id, got: delta ?? null })
      return
    }
    const got = message.filter(chunk => chunk.type === (block.kind === 'text' ? 'text-delta' : 'reasoning-delta')).map(chunk => chunk.text)
    if (JSON.stringify(got) !== JSON.stringify(block.deltas)) problems.push({ step, kind: block.kind, expected: block.deltas, got })
  })
  const starts = chunks.filter(chunk => chunk.type === 'block-start').length
  const ends = chunks.filter(chunk => chunk.type === 'block-end').length
  if (starts !== ends) problems.push({ blockStarts: starts, blockEnds: ends })
  return problems
}

export function pieceCounts(chunks) {
  const pieces = chunks.filter(chunk => chunk.type === 'tool-call-delta').map(chunk => 1)
  return { emittedToolPieces: pieces.length, referenceToolPieces: reference.steps.flatMap(step => step.blocks).filter(block => block.kind === 'tool-call').map(block => block.pieces) }
}
