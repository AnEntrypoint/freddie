import '@freddie/freddie-runtime-node/install-node'
import { replay, compare, pieceCounts } from './recorder-replay.mjs'
import { MessageRecorder } from '../src/recorder.js'
const chunks = replay(MessageRecorder)
console.log(JSON.stringify({ chunkCount: chunks.length, types: chunks.reduce((a, c) => (a[c.type] = (a[c.type] || 0) + 1, a), {}), problems: compare(chunks), pieces: pieceCounts(chunks) }, null, 1))
