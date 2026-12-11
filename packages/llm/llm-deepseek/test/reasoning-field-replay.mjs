import '@freddie/freddie-runtime-node/install-node'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { DONE } from '../src/sse.js'
import { translate } from '../src/translate.js'

const here = dirname(fileURLToPath(import.meta.url))
const recorded = readFileSync(join(here, 'fixtures', 'reasoning-field-recorded.sse'), 'utf8')

async function* payloadsOf(text) {
  for (const line of text.split('\n')) {
    if (!line.startsWith('data:')) continue
    const data = line.slice(5).trim()
    if (data === DONE) { yield DONE; continue }
    yield data
  }
}

const events = []
for await (const event of translate(payloadsOf(recorded))) events.push(event)
const count = (type) => events.filter(event => event.type === type).length
const reasoningText = events.filter(event => event.type === 'reasoning-delta').map(event => event.text).join('')
const report = { reasoningDeltas: count('reasoning-delta'), textDeltas: count('text-delta'), finish: events.filter(event => event.type === 'finish').map(event => event.reason.kind), reasoningPreview: reasoningText.slice(0, 60) }
console.log(JSON.stringify(report))
if (report.reasoningDeltas === 0) throw new Error('the recorded reasoning field produced no reasoning-delta')
