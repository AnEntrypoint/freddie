import '@freddie/freddie-runtime/install-fx'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { headerEquals } from '@freddie/freddie-session'

const here = dirname(fileURLToPath(import.meta.url))
const recorded = JSON.parse(readFileSync(join(here, 'fixtures', 'recorded-request-headers.json'), 'utf8'))

function writesOf(headers) {
  let logged
  const writes = []
  for (const header of headers) {
    if (logged === undefined || !headerEquals(logged, header)) {
      writes.push(logged === undefined ? 'initial' : 'change')
      logged = header
    }
  }
  return writes
}

const report = {
  nodeRecorded: recorded.node.recordedWrites,
  nodeReplayed: writesOf(recorded.node.headers),
  fxRecorded: recorded.fx.recordedWrites,
  fxReplayed: writesOf(recorded.fx.headers),
}
report.nodeMatches = JSON.stringify(report.nodeRecorded) === JSON.stringify(report.nodeReplayed)
console.log(JSON.stringify(report))
