import z from '@freddie/schemastery'
import { webjsxSlot } from '@freddie/freddie-client-ui-slots'
import './SuperagentTree.js'
import { en } from './locales.js'
import { pickRootWorkspace } from './tree.js'

const NS = 'superagent'

export const name = 'ui-superagent'

export const inject = ['slots', 'sessions', 'workspaces', 'locale']

export const Config = z.object({
  rootPreset: z.string().default('superagent'),
})

export function apply(ctx, config) {
  ctx.effect(() => ctx.locale.register(NS, { en }), 'ui-superagent: dictionaries')

  const startRoot = async () => {
    const { items, recentWorkspaceId } = ctx.workspaces.list.getSnapshot()
    const workspaceId = pickRootWorkspace(ctx.sessions.list.getSnapshot(), items, config.rootPreset, recentWorkspaceId)
    if (workspaceId === undefined) {
      ctx.workspaces.startSession()
      return
    }
    ctx.sessions.open(await ctx.sessions.create({ workspaceId, agentPreset: config.rootPreset }))
  }

  ctx.slots.inject('sidebar.superagent', () => ctx.slots.register(
    {
      name: 'sidebar.superagent',
      locale: NS,
      inject: () => ({
        rootPreset: config.rootPreset,
        startRoot,
        open: (sessionId) => { ctx.sessions.open(sessionId) },
      }),
    },
    webjsxSlot('freddie-superagent-tree'),
  ))
}
