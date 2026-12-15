import { finalAssistantOutput } from '@freddie/freddie-subagent'
import { SUPERAGENT_PEER_EVENT, isRootPrompt, textOf } from './projection.js'

export function exitCodeOf(end) {
  return end?.data.reason.kind === 'completed' ? 0 : 1
}

export function reasonOf(end) {
  const reason = end?.data.reason
  if (reason === undefined || reason.kind === 'completed') return ''
  const detail = reason.error?.message
  return detail === undefined ? `turn ended: ${reason.kind}` : `turn ended: ${reason.kind}: ${detail}`
}

export function replyOf(events) {
  return textOf(finalAssistantOutput(events) ?? []).trim()
}

export function journalOf(events, root) {
  const entries = []
  let turn
  for (const event of events) {
    if (event.type === SUPERAGENT_PEER_EVENT) {
      entries.push({ at: new Date(event.time).toISOString(), kind: 'start', name: event.data.name, dir: event.data.dir })
    } else if (event.type === 'turn/start') {
      turn = { from: event, prompt: undefined, events: [] }
    } else if (turn !== undefined) {
      turn.events.push(event)
      if (event.type === 'user/message' && turn.prompt === undefined && isRootPrompt(event.data, root)) {
        turn.prompt = textOf(event.data.content)
      } else if (event.type === 'turn/end') {
        if (turn.prompt !== undefined) {
          entries.push({ at: new Date(event.time).toISOString(), kind: 'turn', prompt: turn.prompt, exitCode: exitCodeOf(event), text: replyOf(turn.events), stderr: reasonOf(event) })
        }
        turn = undefined
      }
    }
  }
  return entries
}
