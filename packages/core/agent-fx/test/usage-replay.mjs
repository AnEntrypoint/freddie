import '@freddie/freddie-runtime/install-fx'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { FxEngine } from '../src/engine.js'
import { MessageRecorder } from '../src/recorder.js'

const here = dirname(fileURLToPath(import.meta.url))
const contract = JSON.parse(readFileSync(join(here, 'fx-contract-fixture.json'), 'utf8'))
const node = JSON.parse(readFileSync(join(here, 'fixtures', 'node-message-shapes.json'), 'utf8'))

const chunks = []
const events = []
const session = { append(type, data) { events.push({ type, data }); if (type === 'assistant/chunk') chunks.push(data.chunk); return { seq: events.length } } }
const engine = new FxEngine({})
const recorder = new MessageRecorder(session, 1, 1, { provider: 'p', model: 'm' })
for (const event of contract.events) engine.handle(recorder, event)
recorder.flush('stop')

const collapse = (types) => types.reduce((a, t) => { const k = /delta|chunks$/.test(t) ? 'delta' : t; if (!(k === 'delta' && a.at(-1) === 'delta')) a.push(k); return a }, [])
const ours = [collapse(chunks.map(c => c.type))]
const tail = (shape) => shape.slice(-2).join(',')
const report = { ours: ours[0], nodeMessageTails: node.messages.map(tail), oursTail: tail(ours[0]), usageBeforeFinish: tail(ours[0]) === 'usage,finish' }
const matches = node.messages.every(shape => tail(shape) === report.oursTail)
console.log(JSON.stringify({ ...report, matchesNodeTails: matches }))
if (!matches || !report.usageBeforeFinish) throw new Error('usage chunk does not close the message as in Node')
