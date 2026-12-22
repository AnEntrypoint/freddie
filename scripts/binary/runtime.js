import { installRuntime } from '@freddie/freddie-runtime/runtime'
import { nodeRuntime } from '../../packages/util/runtime-node/src/node.js'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { getRawAsset, isSea } from 'node:sea'
import { fileURLToPath } from 'node:url'
import { Worker } from 'node:worker_threads'
import files from 'virtual:freddie-vfs'
import workers from 'virtual:freddie-workers'
import { createVfs } from './vfs.js'

const vfs = createVfs(files, isSea() ? key => Buffer.from(getRawAsset(key)) : key => readFileSync(join(__dirname, key)))

class EmbeddedWorker extends Worker {
  constructor(filename, options) {
    const key = vfs.keyOf(filename instanceof URL ? fileURLToPath(filename) : filename)
    if (key === undefined) return super(filename, options)
    if (workers[key] === undefined) throw new Error(`freddie binary: no worker bundled for ${key}`)
    super(workers[key], { ...options, eval: true })
  }
}

installRuntime({
  ...nodeRuntime,
  fs: vfs.fs(nodeRuntime.fs),
  fsPromises: vfs.fsPromises(nodeRuntime.fsPromises),
  workerThreads: { ...nodeRuntime.workerThreads, Worker: EmbeddedWorker },
})
