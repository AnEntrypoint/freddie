import { open, readFile, truncate } from '@freddie/freddie-runtime/fs-promises'
import { Buffer } from '@freddie/freddie-runtime/buffer'
import { StorageError } from './error.js'
import { writeAtomic } from './atomic.js'
import { parse, serialize } from './format.js'
import { replayJournal, journalHeader, journalLine } from './journal.js'

const COMPACT_MIN_JOURNAL_BYTES = 1 << 20
const COMPACT_AT_CLOSE_BYTES = 1 << 16

async function readIfPresent(path) {
  try {
    return await readFile(path, 'utf8')
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
    return undefined
  }
}

export async function openJsonUnit(descriptor, path, onClose) {
  const text = await readIfPresent(path)
  const state =
    text === undefined
      ? {
        version: descriptor.version,
        global: null,
        tables: new Map(descriptor.tables.map(table => [table, new Map()])),
      }
      : parse(text, descriptor)
  const journalPath = path.replace(/\.json$/, '.journal')
  const journal = await readIfPresent(journalPath)
  let journalBytes = 0
  if (journal !== undefined) {
    const replayed = replayJournal(journal, descriptor, state)
    journalBytes = replayed.validBytes
    if (replayed.validBytes < Buffer.byteLength(journal)) await truncate(journalPath, replayed.validBytes)
  }
  const unit = new JsonKvUnit(descriptor, path, journalPath, state, onClose)
  unit.snapshotBytes = text === undefined ? 0 : Buffer.byteLength(text)
  unit.journalBytes = journalBytes
  return unit
}

class JsonKvUnit {
  closed = false
  inFlight = new Set()
  queue = Promise.resolve()
  handle
  snapshotBytes = 0
  journalBytes = 0

  constructor(descriptor, path, journalPath, state, onClose) {
    this.descriptor = descriptor
    this.path = path
    this.journalPath = journalPath
    this.state = state
    this.onClose = onClose
  }

  async loadAll() {
    this.assertOpen()
    const tables = {}
    for (const [table, records] of this.state.tables) {
      tables[table] = Object.fromEntries(records)
    }
    return { tables, global: this.state.global }
  }

  async putRecord(table, key, value) {
    this.assertOpen()
    const records = this.records(table)
    const hadKey = records.has(key)
    const previous = records.get(key)
    records.set(key, value)
    await this.publish({ o: 'p', t: table, k: key, v: value }).catch((error) => {
      if (hadKey) records.set(key, previous)
      else records.delete(key)
      throw error
    })
  }

  async deleteRecord(table, key) {
    this.assertOpen()
    const records = this.records(table)
    if (!records.has(key)) return
    const previous = records.get(key)
    records.delete(key)
    await this.publish({ o: 'd', t: table, k: key }).catch((error) => {
      records.set(key, previous)
      throw error
    })
  }

  async setGlobal(value) {
    this.assertOpen()
    if (!this.descriptor.hasGlobal) {
      throw new Error(`unit '${this.descriptor.name}' does not declare a global slot`)
    }
    const previous = this.state.global
    this.state.global = value
    await this.publish({ o: 'g', v: value }).catch((error) => {
      this.state.global = previous
      throw error
    })
  }

  async close() {
    if (this.closed) {
      await Promise.allSettled(this.inFlight)
      return
    }
    this.closed = true
    await Promise.allSettled(this.inFlight)
    try {
      if (this.journalBytes >= COMPACT_AT_CLOSE_BYTES) await this.compact()
    } finally {
      await this.handle?.close()
      this.handle = undefined
      this.onClose()
    }
  }

  assertOpen() {
    if (this.closed) {
      throw new StorageError('closed', `unit '${this.descriptor.name}' is closed`)
    }
  }

  records(table) {
    const records = this.state.tables.get(table)
    if (!records) {
      throw new Error(`unit '${this.descriptor.name}' does not declare table '${table}'`)
    }
    return records
  }

  publish(op) {
    const write = this.queue.then(() => this.append(op))
    this.queue = write.catch(() => {})
    this.inFlight.add(write)
    write.catch(() => {}).finally(() => this.inFlight.delete(write))
    return write
  }

  async append(op) {
    const before = this.journalBytes
    const line = Buffer.from(`${before === 0 ? journalHeader(this.descriptor) : ''}${journalLine(op)}`)
    try {
      this.handle ??= await open(this.journalPath, 'a', 0o600)
      await this.handle.write(line)
      await this.handle.sync()
    } catch (error) {
      await truncate(this.journalPath, before).catch(() => {})
      throw error
    }
    this.journalBytes = before + line.length
    if (this.journalBytes > Math.max(COMPACT_MIN_JOURNAL_BYTES, this.snapshotBytes)) await this.compact()
  }

  async compact() {
    const text = serialize(this.descriptor.name, this.state)
    await writeAtomic(this.path, text)
    this.snapshotBytes = Buffer.byteLength(text)
    await this.handle?.close()
    this.handle = undefined
    await truncate(this.journalPath, 0)
    this.journalBytes = 0
  }
}
