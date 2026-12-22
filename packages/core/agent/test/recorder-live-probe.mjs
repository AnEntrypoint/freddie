import '@freddie/freddie-runtime-node/install-node'
import { MessageRecorder } from '../src/recorder.js'
function liveDeltas(RecorderClass) {
  const events = []
  const session = { append(type, data) { events.push({ type, data }); return { seq: events.length } } }
  const recorder = new RecorderClass(session, 1, 1, { provider: 'p', model: 'm' })
  recorder.text('text', 'Hel')
  recorder.text('text', 'lo')
  const beforeFlush = events.filter(event => event.type === 'assistant/chunk').map(event => event.data.chunk.type)
  recorder.flush('stop')
  return beforeFlush
}
console.log(JSON.stringify({ beforeFlush: liveDeltas(MessageRecorder) }))
