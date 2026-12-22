import { boundContextSummary } from '@freddie/freddie-llm'

export const SUPERAGENT_PEER_EVENT = 'superagent/peer'
export const SUPERAGENT_PEER_VERSION = 1
export const INTERNAL_BACKEND = 'freddie'

export function isRootPrompt(message, root) {
  const { source } = message
  return source.kind === 'coordinator' && source.form === 'relay' && source.senderSessionId === root
}

export function textOf(content) {
  return content.filter(block => block.type === 'text').map(block => block.text).join('')
}

export function summarize(text) {
  return boundContextSummary(text.replace(/\s+/g, ' ').trim())
}

export const superagentPeerProjection = {
  key: 'superagent',
  init: () => null,
  apply: (state, event) => {
    if (event.type === SUPERAGENT_PEER_EVENT) {
      const { root, name, dir, backend = INTERNAL_BACKEND } = event.data
      return { root, name, dir, backend, prompts: 0, lastPrompt: null, lastPromptAt: null, reply: null }
    }
    if (state === null) return state
    if (event.type === 'user/message' && isRootPrompt(event.data, state.root)) {
      return { ...state, prompts: state.prompts + 1, lastPrompt: summarize(textOf(event.data.content)), lastPromptAt: event.time }
    }
    if (event.type === 'assistant/message') {
      const reply = summarize(textOf(event.data.message.content))
      return reply === '' || reply === state.reply ? state : { ...state, reply }
    }
    return state
  },
  wire: { view: state => state },
  stateVersion: 2,
}
