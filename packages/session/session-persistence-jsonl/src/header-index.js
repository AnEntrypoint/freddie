import { appendFile, readFile, rename, rm, truncate, writeFile } from '@freddie/freddie-runtime/fs-promises'
import { Buffer } from '@freddie/freddie-runtime/buffer'
import { isENOENT } from '@freddie/freddie-values'
import { compressZstdFrame, decompressZstdFrame, scanZstdFrames } from './zstd.js'

export const HEADER_INDEX_FILE = '.header-index.zstd'
const COMPACT_AFTER_FRAMES = 32
const DECODE_CONCURRENCY = 64

function parseRecord(line) {
  let record
  try {
    record = JSON.parse(line)
  } catch {
    return undefined
  }
  if (typeof record?.k !== 'string' || (record.c !== 'zstd' && record.c !== 'none')) return undefined
  if (typeof record.h?.id !== 'string') return undefined
  if (record.s !== undefined && !Number.isSafeInteger(record.s)) return undefined
  return record
}

function encodeRecords(entries) {
  return Buffer.from(entries.map(entry => JSON.stringify({ k: entry.key, c: entry.compression, h: entry.header, ...entry.sealed === undefined ? {} : { s: entry.sealed } })).join('\n') + '\n')
}

export class SessionHeaderIndex {
  #path
  #byKey = new Map()
  #byId = new Map()
  #frames = 0

  constructor(path) {
    this.#path = path
  }

  static async open(path, logger) {
    const index = new SessionHeaderIndex(path)
    await index.#load(logger)
    return index
  }

  async #load(logger) {
    let bytes
    try {
      bytes = await readFile(this.#path)
    } catch (error) {
      if (isENOENT(error)) return
      throw error
    }
    try {
      const { frames, tornStart } = scanZstdFrames(bytes)
      for (let start = 0; start < frames.length; start += DECODE_CONCURRENCY) {
        const texts = await Promise.all(frames.slice(start, start + DECODE_CONCURRENCY)
          .map(async frame => (await decompressZstdFrame(bytes.subarray(frame.start, frame.end))).toString('utf8')))
        for (const text of texts) {
          for (const line of text.split('\n')) {
            if (line.length === 0) continue
            const record = parseRecord(line)
            if (record !== undefined) this.#put({ key: record.k, compression: record.c, header: record.h, sealed: record.s })
          }
        }
      }
      this.#frames = frames.length
      if (tornStart !== undefined) await truncate(this.#path, tornStart)
    } catch (error) {
      logger?.warn(`discarding unreadable session header index "${this.#path}": ${String(error.message ?? error)}`)
      this.#byKey.clear()
      this.#byId.clear()
      this.#frames = 0
      await rm(this.#path, { force: true })
    }
  }

  #put(entry) {
    const previous = this.#byKey.get(entry.key)
    if (previous !== undefined && this.#byId.get(previous.header.id) === entry.key) this.#byId.delete(previous.header.id)
    this.#byKey.set(entry.key, entry)
    this.#byId.set(entry.header.id, entry.key)
  }

  get size() {
    return this.#byKey.size
  }

  entries() {
    return this.#byKey.values()
  }

  byKey(key) {
    return this.#byKey.get(key)
  }

  byId(id) {
    const key = this.#byId.get(id)
    return key === undefined ? undefined : this.#byKey.get(key)
  }

  async add(entries) {
    if (entries.length === 0) return
    for (const entry of entries) this.#put(entry)
    await appendFile(this.#path, await compressZstdFrame(encodeRecords(entries)))
    this.#frames += 1
  }

  drop(keys) {
    for (const key of keys) {
      const entry = this.#byKey.get(key)
      if (entry === undefined) continue
      this.#byKey.delete(key)
      if (this.#byId.get(entry.header.id) === key) this.#byId.delete(entry.header.id)
    }
  }

  needsCompaction() {
    return this.#frames > COMPACT_AFTER_FRAMES
  }

  async compact() {
    const live = [...this.#byKey.values()]
    const tmp = `${this.#path}.tmp`
    await writeFile(tmp, live.length === 0 ? Buffer.alloc(0) : await compressZstdFrame(encodeRecords(live)), { mode: 0o600 })
    await rename(tmp, this.#path)
    this.#frames = live.length === 0 ? 0 : 1
  }
}
