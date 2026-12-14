import { functionSlot } from '@freddie/freddie-client-ui-slots'
import {
  SubagentReadOnlyComposer,
} from './SubagentReadOnlyComposer.js'
import { en, NS } from './locales.js'

export const inject = ['slots', 'locale']

function selectReadOnlySubagent({ subagent, running }) {
  if (subagent === undefined || subagent === null) return null
  if (subagent.address.mode === 'one-shot') return { reason: 'one-shot' }
  if (subagent.parentAvailable) return null
  const runningChildKeepsDefaultComposerForStop = running === true
  return runningChildKeepsDefaultComposerForStop ? null : { reason: 'parent-unavailable' }
}

export function apply(ctx) {
  ctx.effect(() => ctx.locale.register(NS, { en }), 'ui-subagent: dictionaries')
  ctx.slots.inject(
    'conversation.composer',
    () => ctx.slots.register({
      name: 'conversation.composer',
      priority: -10,
      locale: NS,
      select: selectReadOnlySubagent,
    }, functionSlot(SubagentReadOnlyComposer, { subscriptions: 'reads' })),
  )
}
