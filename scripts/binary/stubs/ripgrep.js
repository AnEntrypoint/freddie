import { chmodSync, existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { getRawAsset, isSea } from 'node:sea'

function extract() {
  const exe = process.platform === 'win32' ? 'rg.exe' : 'rg'
  if (!isSea()) return exe
  let bytes
  try {
    bytes = new Uint8Array(getRawAsset('rg'))
  } catch {
    return exe
  }
  const dir = join(tmpdir(), `freddie-rg-${bytes.byteLength}`)
  const target = join(dir, exe)
  if (existsSync(target) && statSync(target).size === bytes.byteLength) return target
  mkdirSync(dir, { recursive: true })
  writeFileSync(target, bytes)
  chmodSync(target, 0o755)
  return target
}

export const rgPath = extract()
