import z from '@freddie/schemastery'
import { readdirSync } from '@freddie/freddie-runtime/fs'
import { appendFile, open, mkdir, readFile, readdir, realpath, link, rm, stat, truncate } from '@freddie/freddie-runtime/fs-promises'
import { basename, dirname, join, resolve } from '@freddie/freddie-runtime/path'
import { performance } from '@freddie/freddie-runtime/perf-hooks'
import { scheduler } from '@freddie/freddie-runtime/timers-promises'
import { randomBytes } from '@freddie/freddie-runtime/crypto'
import {
  DEFAULT_PREPARED_SESSION_CACHE_SIZE, DEFAULT_WRITE_BATCH_MAX_DELAY_MS, MAX_WRITE_BATCH_DELAY_MS,
  SessionPersistence, SessionPersistenceRevision, PersistenceCoordinator, SessionFormatUnsupportedError,
} from '@freddie/freddie-session-persistence'
import {
  encodeSegment, eventLines, logPath, logSuffix, parseHeaderMeta, projectDir, scanLog, sessionDir,
  SessionLogScanner, toHeaderLine,
} from './format.js'
import {
  compressZstdFrame, createZstdFrameDecoder, decompressZstdFrame, decompressZstdPrefix, scanZstdFrames,
} from './zstd.js'
import { process } from '@freddie/freddie-runtime/process'
import { HEADER_INDEX_FILE, SessionHeaderIndex } from './header-index.js'
import { sealLog } from './seal.js'
import { Buffer } from '@freddie/freddie-runtime/buffer'
import { isENOENT } from '@freddie/freddie-values'

export { logSuffix } from './format.js'

const DEFAULT_PACK_CHUNKS = true
const DEFAULT_COMPRESSION = 'zstd'
const ZSTD_DECODE_YIELD_INTERVAL_MS = 500
const SNAPSHOT_STAT_CONCURRENCY = 64
const DEFAULT_SEAL_IDLE_MS = 60_000
const SEAL_SWEEP_PAUSE_MS = 50

function assertZstdHeaderFrame(plaintext) {
  if (plaintext.length === 0 || plaintext.indexOf(0x0A) !== plaintext.length - 1) {
    throw new Error('corrupt Zstandard session log: first frame is not exactly one header line')
  }
}

export const JsonlCompressionSchema = z.union([
  z.const('zstd'),
  z.const('none'),
]).default(DEFAULT_COMPRESSION)

function fileRevision(identity) {
  return SessionPersistenceRevision([
    identity.dev,
    identity.ino,
    identity.size,
    identity.mtimeNs,
    identity.ctimeNs,
  ].join(':'))
}

async function processStartTicks(pid) {
  try {
    const stat = await readFile(`/proc/${pid}/stat`, 'utf8')
    return stat.slice(stat.lastIndexOf(')') + 2).split(' ')[19]
  } catch {
    return undefined
  }
}

export class JsonlSessionPersistence extends SessionPersistence {
  supportsRawArtifacts = true

  static inject = ['sessions']

  static Config = z.object({
    root: z.string().required(),
    extraRoots: z.array(z.string()).default([]),
    packChunks: z.boolean().default(DEFAULT_PACK_CHUNKS),
    compression: JsonlCompressionSchema,
    preparedSessionCacheSize: z.number().step(1).min(1).default(DEFAULT_PREPARED_SESSION_CACHE_SIZE),
    writeBatchMaxDelayMs: z.number().step(1).min(1).max(MAX_WRITE_BATCH_DELAY_MS)
      .default(DEFAULT_WRITE_BATCH_MAX_DELAY_MS),
    sealIdleMs: z.number().step(1).min(0).max(MAX_WRITE_BATCH_DELAY_MS).default(DEFAULT_SEAL_IDLE_MS),
  })

  name = 'session-persistence-jsonl'

  root
  extraRoots
  packChunks
  compression
  coordinator
  rootEncodingCheck

  constructor(ctx, config) {
    super(ctx)
    this.config = config
    this.root = resolve(config.root)
    this.extraRoots = [...new Set((config.extraRoots ?? []).map(root => resolve(root)))]
      .filter(root => root !== this.root)
    const preparedSessionCacheSize = config.preparedSessionCacheSize
      ?? DEFAULT_PREPARED_SESSION_CACHE_SIZE
    const writeBatchMaxDelayMs = config.writeBatchMaxDelayMs
      ?? DEFAULT_WRITE_BATCH_MAX_DELAY_MS
    this.packChunks = config.packChunks ?? DEFAULT_PACK_CHUNKS
    this.compression = config.compression ?? DEFAULT_COMPRESSION
    this.sealIdleMs = config.sealIdleMs ?? DEFAULT_SEAL_IDLE_MS
    this.assertUsableRoot()
    this.coordinator = new PersistenceCoordinator(this.ctx, this, {
      preparedSessionCacheSize,
      writeBatchMaxDelayMs,
    })
    this.ctx.effect(() => () => {
      for (const timer of this.sealTimers.values()) clearTimeout(timer)
      this.sealTimers.clear()
      clearTimeout(this.sealSweep)
      this.sealSweep = undefined
    }, 'jsonlSessionPersistence.sealTimers()')
    this.ctx.effect(() => () => {
      if (this.writerLockPath === undefined) return
      const path = this.writerLockPath
      this.writerLockPath = undefined
      return rm(path, { force: true })
    }, 'jsonlSessionPersistence.writerLock()')
  }

  writerLockPath
  headerIndex
  sealIdleMs
  sealTimers = new Map()
  sealMarkCleared = new Set()
  sealSweep


  locate(meta) {
    return { kind: 'jsonl', path: logPath(this.root, meta.cwd, meta.id, this.compression) }
  }

  create(meta) {
    return this.coordinator.create(meta)
  }

  append(id, events) {
    return this.coordinator.append(id, events)
  }

  prepare(id, signal) {
    return this.coordinator.prepare(id, signal)
  }

  load(id) {
    return this.coordinator.load(id)
  }

  inspect(id, signal) {
    return this.coordinator.inspect(id, signal)
  }

  readFrom(id, fromSeq, signal) {
    return this.coordinator.readFrom(id, fromSeq, signal)
  }


  delete(id) {
    return this.coordinator.delete(id)
  }

  async deleteStored(id) {
    await this.ensureRootEncoding()
    const entry = this.headerIndex.byId(id)
    clearTimeout(this.sealTimers.get(id))
    this.sealTimers.delete(id)
    this.sealMarkCleared.delete(id)
    if (entry === undefined) return false
    await rm(join(this.root, entry.key), { recursive: true, force: true })
    this.headerIndex.drop([entry.key])
    return true
  }

  async loadStored(id, signal) {
    signal?.throwIfAborted()
    await this.ensureRootEncoding()
    signal?.throwIfAborted()
    const path = await this.findLog(id, signal)
    if (path === undefined) return undefined
    return this.readPrefix(path, id, signal)
  }

  async readStoredRevision(id, signal) {
    signal?.throwIfAborted()
    await this.ensureRootEncoding()
    signal?.throwIfAborted()
    const path = await this.findLog(id, signal)
    if (path === undefined) return undefined
    try {
      const identity = await stat(path, { bigint: true })
      signal?.throwIfAborted()
      return fileRevision(identity)
    } catch (error) {
      signal?.throwIfAborted()
      if (isENOENT(error)) return undefined
      throw error
    }
  }

  async readRaw(id, signal) {
    signal?.throwIfAborted()
    await this.ensureRootEncoding()
    signal?.throwIfAborted()
    const path = await this.findLog(id, signal)
    if (path === undefined) return undefined
    const { buffer } = await this.readStableFile(path, signal)
    let content
    if (this.compression === 'zstd') {
      const { frames } = scanZstdFrames(buffer)
      if (frames.length === 0) throw new Error('empty or header-less Zstandard session log')
      const decoder = createZstdFrameDecoder()
      const plaintexts = []
      for (const plaintext of decoder.decode(buffer, frames)) {
        signal?.throwIfAborted()
        plaintexts.push(Buffer.from(plaintext))
      }
      content = Buffer.concat(plaintexts).toString('utf8')
    } else {
      content = Buffer.from(buffer).toString('utf8')
    }
    const meta = parseHeaderMeta(content.split('\n', 1)[0])
    if (meta === undefined || meta.id !== id) {
      throw new Error(`corrupt session log: invalid header line in "${path}"`)
    }
    return { meta, filename: 'session.jsonl', content }
  }

  async readStableFile(path, signal) {
    for (;;) {
      signal?.throwIfAborted()
      const before = fileRevision(await stat(path, { bigint: true }))
      const buffer = await readFile(path, { signal })
      signal?.throwIfAborted()
      const after = fileRevision(await stat(path, { bigint: true }))
      if (before === after) return { buffer, revision: after }
    }
  }

  async readPrefix(path, expectedId, signal) {
    const { buffer, revision } = await this.readStableFile(path, signal)
    let prefix
    try {
      if (this.compression === 'zstd') {
        prefix = await this.readZstdPrefix(buffer, signal)
      } else {
        signal?.throwIfAborted()
        const { meta, events, committedBytes } = scanLog(buffer)
        signal?.throwIfAborted()
        prefix = {
          meta,
          events,
          ...committedBytes < buffer.byteLength
            ? { tornMarker: { truncateTo: committedBytes, recoveredEvents: [] } }
            : {},
        }
      }
    } catch (error) {
      if (error instanceof SessionFormatUnsupportedError && error.location === undefined) {
        throw new SessionFormatUnsupportedError(`${error.message} (raw log: ${path})`, { kind: 'jsonl', path })
      }
      throw error
    }
    signal?.throwIfAborted()
    await this.assertStoredIdentity(path, prefix.meta, expectedId, signal)
    signal?.throwIfAborted()
    return { ...prefix, revision }
  }

  async readZstdPrefix(buffer, signal) {
    signal?.throwIfAborted()
    const { frames, tornStart } = scanZstdFrames(buffer)
    signal?.throwIfAborted()
    if (frames.length === 0) throw new Error('empty or header-less Zstandard session log')

    const decoder = createZstdFrameDecoder()
    let yieldDeadline = performance.now() + ZSTD_DECODE_YIELD_INTERVAL_MS
    try {
      const decodedFrames = decoder.decode(buffer, frames)
      signal?.throwIfAborted()
      const headerFrame = decodedFrames.next()
      signal?.throwIfAborted()
      if (headerFrame.done) throw new Error('empty or header-less Zstandard session log')
      assertZstdHeaderFrame(headerFrame.value)
      const scanner = new SessionLogScanner(headerFrame.value)

      let remainingFrames = frames.length - 1
      for (const plaintext of decodedFrames) {
        signal?.throwIfAborted()
        scanner.write(plaintext)
        remainingFrames -= 1
        if (remainingFrames > 0 && performance.now() >= yieldDeadline) {
          await scheduler.yield()
          signal?.throwIfAborted()
          yieldDeadline = performance.now() + ZSTD_DECODE_YIELD_INTERVAL_MS
        }
      }
      signal?.throwIfAborted()
      const complete = scanner.checkpoint()
      if (complete.committedBytes !== complete.inputBytes) {
        throw new Error('corrupt Zstandard session log: complete frame contains a torn JSONL record')
      }
      if (tornStart === undefined) {
        const prefix = scanner.finish()
        return { meta: prefix.meta, events: prefix.events }
      }

      let recoveredPlaintext = Buffer.alloc(0)
      try {
        signal?.throwIfAborted()
        recoveredPlaintext = await decompressZstdPrefix(buffer.subarray(tornStart))
      } catch {
        if (signal?.aborted) signal.throwIfAborted()
      }
      signal?.throwIfAborted()
      scanner.write(recoveredPlaintext)
      const recoveredPrefix = scanner.finish()
      signal?.throwIfAborted()
      return {
        meta: recoveredPrefix.meta,
        events: recoveredPrefix.events,
        tornMarker: {
          truncateTo: tornStart,
          recoveredEvents: recoveredPrefix.events.slice(complete.eventCount),
        },
      }
    } catch (error) {
      if (signal?.aborted) signal.throwIfAborted()
      throw error
    } finally {
      decoder.close()
    }
  }

  async appendBatch(meta, events, isMaterialized) {
    await this.ensureRootEncoding()
    if (isMaterialized) {
      await this.appendLines(meta, events)
    } else {
      await this.materialize(meta, events)
    }
    this.scheduleSeal(meta.id)
  }

  scheduleSeal(id) {
    if (this.compression !== 'zstd' || this.sealIdleMs === 0) return
    clearTimeout(this.sealTimers.get(id))
    const timer = setTimeout(() => {
      this.sealTimers.delete(id)
      void this.sealSession(id)
    }, this.sealIdleMs)
    timer.unref?.()
    this.sealTimers.set(id, timer)
    const entry = this.headerIndex.byId(id)
    if (entry?.sealed !== undefined && !this.sealMarkCleared.has(id)) {
      this.sealMarkCleared.add(id)
      void this.headerIndex.add([{ ...entry, sealed: undefined }]).catch(this.warnIndex(id))
    }
  }

  warnIndex(id) {
    return error => this.ctx.logger.warn(`session header index update failed for "${id}": ${String(error.message ?? error)}`)
  }

  async sealSession(id) {
    try {
      await this.coordinator.serialize(id, async () => {
        const path = await this.findLog(id)
        const entry = this.headerIndex.byId(id)
        if (path === undefined || entry === undefined || this.sealTimers.has(id)) return
        const { size } = await sealLog(path, process.platform)
        await this.headerIndex.add([{ ...entry, sealed: size }])
        this.sealMarkCleared.delete(id)
      })
    } catch (error) {
      this.ctx.logger.warn(`${this.name}: sealing session "${id}" failed (the log is unchanged): ${String(error.message ?? error)}`)
    }
  }

  scheduleSealSweep() {
    if (this.compression !== 'zstd' || this.sealIdleMs === 0) return
    this.sealSweep = setTimeout(() => {
      this.sealSweep = undefined
      void this.sweepUnsealed()
    }, this.sealIdleMs)
    this.sealSweep.unref?.()
  }

  async sweepUnsealed() {
    const candidates = [...this.headerIndex.entries()].filter(entry => entry.sealed === undefined).map(entry => entry.header.id)
    for (const id of candidates) {
      if (this.sealTimers.has(id) || this.sealIdleMs === 0) continue
      const entry = this.headerIndex.byId(id)
      if (entry === undefined || entry.sealed !== undefined) continue
      const idle = await stat(join(this.root, entry.key, `session${logSuffix(entry.compression)}`))
        .then(info => Date.now() - info.mtimeMs >= this.sealIdleMs, () => false)
      if (idle) await this.sealSession(id)
      await scheduler.wait(SEAL_SWEEP_PAUSE_MS)
    }
  }

  async commitRepair(meta, tornMarker, closers) {
    if (tornMarker !== undefined) await this.repair(meta, tornMarker.truncateTo)
    const repairedEvents = [...(tornMarker?.recoveredEvents ?? []), ...closers]
    if (repairedEvents.length > 0) await this.appendLines(meta, repairedEvents)
  }

  async list(signal) {
    return (await this.listArtifacts(signal)).map(artifact => artifact.header)
  }

  async listForeign(root, signal) {
    signal?.throwIfAborted()
    const resolved = resolve(root)
    if (resolved === this.root) return this.list(signal)
    return (await this.listArtifactsAt(resolved, signal)).map(artifact => artifact.header)
  }

  async listSnapshots(signal) {
    const artifacts = await this.listArtifacts(signal)
    const snapshots = []
    for (let start = 0; start < artifacts.length; start += SNAPSHOT_STAT_CONCURRENCY) {
      signal?.throwIfAborted()
      const settled = await Promise.all(artifacts.slice(start, start + SNAPSHOT_STAT_CONCURRENCY).map(async (artifact) => {
        try {
          return { header: artifact.header, revision: fileRevision(await stat(artifact.path, { bigint: true })) }
        } catch (error) {
          if (isENOENT(error)) return undefined
          throw error
        }
      }))
      signal?.throwIfAborted()
      for (const snapshot of settled) if (snapshot !== undefined) snapshots.push(snapshot)
    }
    signal?.throwIfAborted()
    return snapshots
  }

  async listArtifacts(signal) {
    signal?.throwIfAborted()
    await this.ensureRootEncoding()
    signal?.throwIfAborted()
    return this.listArtifactsAt(this.root, signal)
  }

  async listArtifactsAt(root, signal) {
    signal?.throwIfAborted()
    if (root === this.root && this.headerIndex !== undefined) {
      return [...this.headerIndex.entries()].map(entry => ({
        header: entry.header,
        path: join(root, entry.key, `session${logSuffix(entry.compression)}`),
      }))
    }
    const artifacts = []
    const ids = new Set()
    for (const project of await this.listProjectDirsAt(root, signal)) {
      signal?.throwIfAborted()
      for (const dir of await this.listSessionDirs(project, signal)) {
        signal?.throwIfAborted()
        const opposite = join(dir, `session${logSuffix(this.oppositeCompression())}`)
        const oppositeExists = await this.exists(opposite)
        signal?.throwIfAborted()
        if (oppositeExists) throw this.encodingMismatch(opposite)
        const path = join(dir, `session${logSuffix(this.compression)}`)
        const pathExists = await this.exists(path)
        signal?.throwIfAborted()
        if (!pathExists) continue
        let first
        try {
          first = this.compression === 'zstd'
            ? await this.readFirstZstdLine(path, signal)
            : await this.readFirstLine(path, signal)
        } catch (error) {
          if (signal?.aborted) throw error
          this.ctx.logger.warn(`skipping unreadable session artifact "${path}": ${String(error.message ?? error)}`)
          continue
        }
        signal?.throwIfAborted()
        if (first === undefined) continue
        const meta = parseHeaderMeta(first)
        if (meta === undefined) continue
        await this.assertStoredIdentityAt(root, path, meta, undefined, signal)
        signal?.throwIfAborted()
        if (ids.has(meta.id)) {
          throw new Error(`duplicate JSONL session id "${meta.id}" appears in multiple project directories`)
        }
        ids.add(meta.id)
        artifacts.push({ header: meta, path })
      }
    }
    signal?.throwIfAborted()
    return artifacts
  }

  async materialize(meta, events) {
    const project = projectDir(this.root, meta.cwd)
    const dir = sessionDir(this.root, meta.cwd, meta.id)
    const finalPath = logPath(this.root, meta.cwd, meta.id, this.compression)
    await this.rejectOppositeArtifact(meta.cwd, meta.id)
    const content = await this.encodeMaterialization(meta, events)
    await mkdir(this.root, { recursive: true, mode: 0o700 })
    await this.syncDirPosix(dirname(this.root))
    await mkdir(project, { recursive: true, mode: 0o700 })
    await this.syncDirPosix(this.root)
    await mkdir(dir, { recursive: true, mode: 0o700 })
    await this.syncDirPosix(project)
    await this.rejectExistingLog(finalPath, meta.id)
    const tmp = await this.writeSyncedTempFile(finalPath, content)
    let linked = false
    try {
      await link(tmp, finalPath)
      linked = true
    } finally {
      if (!linked) await rm(tmp, { force: true })
    }
    await this.syncDirPosix(dir)
    try {
      await rm(tmp, { force: true })
    } catch {
    }
    const header = parseHeaderMeta(JSON.stringify(toHeaderLine(meta)))
    await this.headerIndex.add([{ key: `${basename(project)}/${basename(dir)}`, compression: this.compression, header }])
      .catch(error => this.ctx.logger.warn(`session header index append failed for "${meta.id}": ${String(error.message ?? error)}`))
  }

  async rejectExistingLog(finalPath, id) {
    if (await this.exists(finalPath)) {
      throw new Error(`refusing to materialize "${id}": a log already exists on disk (load/resume it instead)`)
    }
  }

  async writeSyncedTempFile(finalPath, content) {
    const tmp = `${finalPath}.${randomBytes(6).toString('hex')}.tmp`
    const handle = await open(tmp, 'wx', 0o600)
    try {
      await handle.writeFile(content)
      await handle.sync()
    } finally {
      await handle.close()
    }
    return tmp
  }

  async encodeMaterialization(meta, events) {
    const header = JSON.stringify(toHeaderLine(meta)) + '\n'
    const body = eventLines(events, this.packChunks) + '\n'
    if (this.compression === 'none') return header + body
    const headerFrame = await compressZstdFrame(header)
    const eventFrame = await compressZstdFrame(body)
    return Buffer.concat([headerFrame, eventFrame])
  }

  async encodeEventBatch(events) {
    const body = eventLines(events, this.packChunks) + '\n'
    return this.compression === 'zstd' ? compressZstdFrame(body) : body
  }

  async syncDirPosix(dir) {
    if (process.platform === 'win32') return
    const handle = await open(dir, 'r')
    try {
      await handle.sync()
    } finally {
      await handle.close()
    }
  }

  async appendLines(meta, events) {
    const content = await this.encodeEventBatch(events)
    const path = logPath(this.root, meta.cwd, meta.id, this.compression)
    const handle = await open(path, 'a')
    let closed = false
    const closeAppendHandle = async () => {
      if (closed) return
      closed = true
      await handle.close()
    }

    try {
      const { size: before } = await handle.stat()
      try {
        await appendFile(path, content)
        await handle.sync()
      } catch (error) {
        try {
          await closeAppendHandle()
          await this.rollbackAppend(path, before)
        } catch (rollbackError) {
          throw new AggregateError([error, rollbackError], `failed to roll back append to "${path}"`)
        }
        throw error
      }
    } finally {
      await closeAppendHandle()
    }
  }

  async rollbackAppend(path, size) {
    const handle = await open(path, 'r+')
    try {
      await handle.truncate(size)
      await handle.sync()
    } finally {
      await handle.close()
    }
  }

  async repair(meta, offset) {
    const path = logPath(this.root, meta.cwd, meta.id, this.compression)
    await truncate(path, offset)
    const handle = await open(path, 'r+')
    try {
      await handle.sync()
    } finally {
      await handle.close()
    }
  }

  async readFirstLine(path, signal) {
    signal?.throwIfAborted()
    const handle = await open(path, 'r')
    try {
      signal?.throwIfAborted()
      const chunks = []
      const buf = Buffer.alloc(8192)
      for (;;) {
        signal?.throwIfAborted()
        const { bytesRead } = await handle.read(buf, 0, buf.length, null)
        signal?.throwIfAborted()
        if (bytesRead === 0) return undefined
        const slice = buf.subarray(0, bytesRead)
        const nl = slice.indexOf(0x0a)
        if (nl !== -1) {
          chunks.push(slice.subarray(0, nl))
          signal?.throwIfAborted()
          return Buffer.concat(chunks).toString('utf8')
        }
        chunks.push(Buffer.from(slice))
      }
    } finally {
      await handle.close()
    }
  }

  async readFirstZstdLine(path, signal) {
    signal?.throwIfAborted()
    const handle = await open(path, 'r')
    try {
      signal?.throwIfAborted()
      let content = Buffer.alloc(0)
      const chunk = Buffer.alloc(8192)
      for (;;) {
        signal?.throwIfAborted()
        const { bytesRead } = await handle.read(chunk, 0, chunk.length, null)
        signal?.throwIfAborted()
        if (bytesRead === 0) return undefined
        signal?.throwIfAborted()
        content = Buffer.concat([content, chunk.subarray(0, bytesRead)])
        signal?.throwIfAborted()
        const first = scanZstdFrames(content, 1).frames[0]
        signal?.throwIfAborted()
        if (first === undefined) continue
        let plaintext
        try {
          signal?.throwIfAborted()
          plaintext = await decompressZstdFrame(content.subarray(first.start, first.end))
        } catch (error) {
          if (signal?.aborted) signal.throwIfAborted()
          throw new Error('corrupt Zstandard session log: header frame failed validation', { cause: error })
        }
        signal?.throwIfAborted()
        assertZstdHeaderFrame(plaintext)
        return plaintext.subarray(0, -1).toString('utf8')
      }
    } finally {
      await handle.close()
    }
  }

  async findLog(id, signal) {
    signal?.throwIfAborted()
    const entry = this.headerIndex.byId(id)
    if (entry === undefined) return undefined
    const path = join(this.root, entry.key, `session${logSuffix(entry.compression)}`)
    const present = await this.exists(path)
    signal?.throwIfAborted()
    return present ? path : undefined
  }

  assertUsableRoot() {
    try {
      readdirSync(this.root)
    } catch (error) {
      if (isENOENT(error)) return
      throw error
    }
  }

  async assertStoredIdentity(path, meta, expectedId, signal) {
    return this.assertStoredIdentityAt(this.root, path, meta, expectedId, signal)
  }

  async assertStoredIdentityAt(root, path, meta, expectedId, signal) {
    signal?.throwIfAborted()
    if (expectedId !== undefined && meta.id !== expectedId) {
      throw new Error(`corrupt session log "${path}": requested id "${expectedId}" does not match header id "${meta.id}"`)
    }
    let expectedPath
    try {
      expectedPath = logPath(root, meta.cwd, meta.id, this.compression)
    } catch (error) {
      throw new Error(`corrupt session log "${path}": header id cannot name a storage path`, { cause: error })
    }
    if (path !== expectedPath && !await this.sameFile(path, expectedPath, signal)) {
      throw new Error(`corrupt session log "${path}": header id "${meta.id}" and cwd identify "${expectedPath}"`)
    }
    signal?.throwIfAborted()
  }

  async sameFile(path, expectedPath, signal) {
    signal?.throwIfAborted()
    try {
      const [actual, expected] = await Promise.all([realpath(path), realpath(expectedPath)])
      signal?.throwIfAborted()
      return actual === expected
    } catch (error) {
      signal?.throwIfAborted()
      if (isENOENT(error)) return false
      throw error
    }
  }

  async listProjectDirs(signal) {
    return this.listProjectDirsAt(this.root, signal)
  }

  async listProjectDirsAt(root, signal) {
    try {
      signal?.throwIfAborted()
      const entries = await readdir(root, { withFileTypes: true })
      signal?.throwIfAborted()
      return entries.filter(e => e.isDirectory()).map(e => join(root, e.name))
    } catch (error) {
      if (isENOENT(error)) return []
      throw error
    }
  }

  async listSessionDirs(project, signal) {
    signal?.throwIfAborted()
    const entries = await readdir(project, { withFileTypes: true })
    signal?.throwIfAborted()
    const legacy = entries.find(entry =>
      entry.isFile() && (entry.name.endsWith('.jsonl') || entry.name.endsWith('.jsonl.zstd')))
    if (legacy !== undefined) throw this.legacyLayout(join(project, legacy.name))
    return entries.filter(entry => entry.isDirectory()).map(entry => join(project, entry.name))
  }

  ensureRootEncoding() {
    this.rootEncodingCheck ??= this.checkRootEncoding().catch(error => {
      this.rootEncodingCheck = undefined
      throw error
    })
    return this.rootEncodingCheck
  }

  async checkRootEncoding() {
    await this.claimWriterLock()
    this.headerIndex = await SessionHeaderIndex.open(join(this.root, HEADER_INDEX_FILE), this.ctx.logger)
    await this.reconcileHeaderIndex()
    this.scheduleSealSweep()
  }

  async reconcileHeaderIndex() {
    const index = this.headerIndex
    const present = new Set()
    const fresh = []
    const owners = new Map()
    for (const project of await this.listProjectDirs()) {
      for (const dir of await this.listSessionDirs(project)) {
        const key = `${basename(project)}/${basename(dir)}`
        let entry = index.byKey(key)
        if (entry !== undefined && entry.compression !== this.compression) {
          throw this.encodingMismatch(join(dir, `session${logSuffix(entry.compression)}`))
        }
        if (entry === undefined) {
          entry = await this.readIndexEntry(dir, key)
          if (entry === undefined) continue
          fresh.push(entry)
        }
        const owner = owners.get(entry.header.id)
        if (owner !== undefined) throw new Error(`duplicate JSONL session id "${entry.header.id}" appears in multiple project directories`)
        owners.set(entry.header.id, key)
        present.add(key)
      }
    }
    const gone = [...index.entries()].map(entry => entry.key).filter(key => !present.has(key))
    index.drop(gone)
    await index.add(fresh)
    if (gone.length > 0 || index.needsCompaction()) await index.compact()
  }

  async readIndexEntry(dir, key) {
    const opposite = join(dir, `session${logSuffix(this.oppositeCompression())}`)
    if (await this.exists(opposite)) throw this.encodingMismatch(opposite)
    const path = join(dir, `session${logSuffix(this.compression)}`)
    if (!await this.exists(path)) return undefined
    let first
    try {
      first = this.compression === 'zstd' ? await this.readFirstZstdLine(path) : await this.readFirstLine(path)
    } catch (error) {
      this.ctx.logger.warn(`skipping unreadable session artifact "${path}": ${String(error.message ?? error)}`)
      return undefined
    }
    if (first === undefined) return undefined
    const header = parseHeaderMeta(first)
    if (header === undefined) return undefined
    await this.assertStoredIdentityAt(this.root, path, header)
    return { key, compression: this.compression, header }
  }

  async claimWriterLock() {
    const lockPath = join(this.root, '.writer.lock')
    const record = async () => JSON.stringify({
      pid: process.pid,
      since: Date.now(),
      start: await processStartTicks(process.pid),
    })
    await mkdir(this.root, { recursive: true })
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        const handle = await open(lockPath, 'wx')
        try {
          await handle.writeFile(await record())
        } finally {
          await handle.close()
        }
        this.writerLockPath = lockPath
        return
      } catch (error) {
        if (error.code !== 'EEXIST') throw error
        const holder = await this.readWriterLock(lockPath)
        if (holder !== undefined && await this.holderIsLive(holder)) {
          throw new Error(
            `session store at "${this.root}" is already held by pid ${holder.pid}. `
            + 'Two processes writing one store corrupt its session logs; stop the other one first.',
          )
        }
        await rm(lockPath, { force: true })
      }
    }
    throw new Error(`could not claim the session-store writer lock at "${lockPath}"`)
  }

  async readWriterLock(lockPath) {
    try {
      const parsed = JSON.parse(await readFile(lockPath, 'utf8'))
      return typeof parsed?.pid === 'number' ? parsed : undefined
    } catch {
      return undefined
    }
  }

  processAlive(pid) {
    try {
      process.kill(pid, 0)
      return true
    } catch (error) {
      return error.code === 'EPERM'
    }
  }

  async holderIsLive(holder) {
    if (!this.processAlive(holder.pid)) return false
    if (holder.start === undefined) return true
    const start = await processStartTicks(holder.pid)
    return start === undefined || start === holder.start
  }

  async rejectLegacyFlatArtifact(project, id, signal) {
    signal?.throwIfAborted()
    const encoded = encodeSegment(id)
    for (const compression of ['zstd', 'none']) {
      const path = join(project, encoded + logSuffix(compression))
      const artifactExists = await this.exists(path)
      signal?.throwIfAborted()
      if (artifactExists) throw this.legacyLayout(path)
    }
  }

  async rejectOppositeArtifact(cwd, id) {
    const path = logPath(this.root, cwd, id, this.oppositeCompression())
    if (await this.exists(path)) throw this.encodingMismatch(path)
  }

  oppositeCompression() {
    return this.compression === 'zstd' ? 'none' : 'zstd'
  }

  encodingMismatch(path) {
    return new Error(
      `session artifact ${JSON.stringify(path)} uses ${logSuffix(this.oppositeCompression())}, `
      + `but this backend is configured for compression ${JSON.stringify(this.compression)}; `
      + 'use a separate root or select the matching compression mode',
    )
  }

  legacyLayout(path) {
    return new Error(
      `session artifact ${JSON.stringify(path)} uses the unsupported flat-file layout; `
      + 'use a separate root or move it into a project/session directory before loading',
    )
  }

  async exists(path) {
    try {
      const handle = await open(path, 'r')
      await handle.close()
      return true
    } catch (error) {
      if (isENOENT(error)) return false
      throw error
    }
  }
}

export default JsonlSessionPersistence
