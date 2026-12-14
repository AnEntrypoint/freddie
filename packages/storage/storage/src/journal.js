import { StorageError } from './error.js'
import { Buffer } from '@freddie/freddie-runtime/buffer'

export function journalHeader(descriptor) {
  return `${JSON.stringify({ unit: { name: descriptor.name, version: descriptor.version } })}\n`
}

export function journalLine(op) {
  return `${JSON.stringify(op)}\n`
}

function malformed(descriptor, reason) {
  return new StorageError('malformed-medium', `unit '${descriptor.name}': journal ${reason}`)
}

function parseLine(descriptor, line) {
  try {
    return JSON.parse(line)
  } catch (cause) {
    throw new StorageError('malformed-medium', `unit '${descriptor.name}': journal line is not valid JSON`, { cause })
  }
}

function apply(descriptor, state, op) {
  if (op.o === 'g') {
    state.global = op.v
    return
  }
  const records = state.tables.get(op.t)
  if (records === undefined) throw malformed(descriptor, `names table '${op.t}' the unit does not declare`)
  if (op.o === 'p') records.set(op.k, op.v)
  else if (op.o === 'd') records.delete(op.k)
  else throw malformed(descriptor, `holds unknown operation '${op.o}'`)
}

export function replayJournal(text, descriptor, state) {
  const complete = text.slice(0, text.lastIndexOf('\n') + 1)
  const lines = complete.split('\n').slice(0, -1)
  if (lines.length > 0) {
    const header = parseLine(descriptor, lines[0])
    if (header.unit?.name !== descriptor.name) throw malformed(descriptor, 'belongs to a different unit')
    if (header.unit.version !== descriptor.version) {
      throw new StorageError('version-mismatch', `unit '${descriptor.name}': journal version ${header.unit.version} != expected ${descriptor.version}`)
    }
    for (const line of lines.slice(1)) apply(descriptor, state, parseLine(descriptor, line))
  }
  return { validBytes: Buffer.byteLength(complete) }
}
