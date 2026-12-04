import { EventSourceParserStream } from 'eventsource-parser/stream'
import { LlmError } from '@freddie/freddie-llm'

export const DONE = '[DONE]'

const DONE_TAIL = /data: \[DONE\]\r?\n?$/

function terminateTrailingDone() {
  let tail = ''
  return new TransformStream({
    transform(chunk, controller) {
      tail = (tail + chunk).slice(-DONE_TAIL_WINDOW)
      controller.enqueue(chunk)
    },
    flush(controller) {
      if (DONE_TAIL.test(tail)) controller.enqueue('\n\n')
    },
  })
}

const DONE_TAIL_WINDOW = 64

export async function* parseSse(stream, onComment) {
  const events = stream
    .pipeThrough(new TextDecoderStream())
    .pipeThrough(terminateTrailingDone())
    .pipeThrough(new EventSourceParserStream({ onComment }))
  for await (const { data } of events) {
    yield data
    if (data === DONE) return
  }
  throw new LlmError('SSE stream ended without [DONE]', 'STREAM_CLOSED')
}
