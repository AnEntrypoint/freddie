import { open, readFile, rename, rm } from '@freddie/freddie-runtime/fs-promises'
import { createHash, randomBytes } from '@freddie/freddie-runtime/crypto'
import { Buffer } from '@freddie/freddie-runtime/buffer'
import { dirname } from '@freddie/freddie-runtime/path'
import { compressZstdSegment, decompressZstdFrame, scanZstdFrames } from './zstd.js'

const SEGMENT_MAX_PLAINTEXT_BYTES = 16 * 1024 * 1024
const MIN_SAVING_RATIO = 0.95

const digest = buffer => createHash('sha256').update(buffer).digest('hex')

async function syncDirectory(path, platform) {
  if (platform === 'win32') return
  const handle = await open(path, 'r')
  try {
    await handle.sync()
  } finally {
    await handle.close()
  }
}

export async function sealLog(path, platform) {
  const bytes = await readFile(path)
  const { frames, tornStart } = scanZstdFrames(bytes)
  if (tornStart !== undefined || frames.length <= 2) return { size: bytes.length, rewritten: false }
  const header = bytes.subarray(frames[0].start, frames[0].end)
  const plaintexts = []
  for (const frame of frames.slice(1)) plaintexts.push(await decompressZstdFrame(bytes.subarray(frame.start, frame.end)))
  const sealed = []
  let group = []
  let groupBytes = 0
  const closeGroup = async () => {
    if (group.length > 0) sealed.push(await compressZstdSegment(Buffer.concat(group)))
    group = []
    groupBytes = 0
  }
  for (const plaintext of plaintexts) {
    if (groupBytes > 0 && groupBytes + plaintext.length > SEGMENT_MAX_PLAINTEXT_BYTES) await closeGroup()
    group.push(plaintext)
    groupBytes += plaintext.length
  }
  await closeGroup()
  const next = Buffer.concat([header, ...sealed])
  if (next.length >= bytes.length * MIN_SAVING_RATIO) return { size: bytes.length, rewritten: false }
  const check = scanZstdFrames(next)
  const expected = digest(Buffer.concat(plaintexts))
  const roundTrip = []
  for (const frame of check.frames.slice(1)) roundTrip.push(await decompressZstdFrame(next.subarray(frame.start, frame.end)))
  if (check.tornStart !== undefined || digest(Buffer.concat(roundTrip)) !== expected) {
    throw new Error(`sealing "${path}" would change its content; the log was left as written`)
  }
  const tmp = `${path}.${randomBytes(6).toString('hex')}.seal`
  try {
    const handle = await open(tmp, 'wx', 0o600)
    try {
      await handle.writeFile(next)
      await handle.sync()
    } finally {
      await handle.close()
    }
    await rename(tmp, path)
  } catch (error) {
    await rm(tmp, { force: true })
    throw error
  }
  await syncDirectory(dirname(path), platform)
  return { size: next.length, rewritten: true, before: bytes.length }
}
