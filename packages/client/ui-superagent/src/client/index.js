import z from '@freddie/schemastery'
import { createSnapshotStore } from '@freddie/freddie-client-runtime/client'
import { webjsxSlot } from '@freddie/freddie-client-ui-slots'
import './SuperagentTree.js'
import { en } from './locales.js'
import { pickRootWorkspace } from './tree.js'

const NS = 'superagent'

export const name = 'ui-superagent'

export const inject = ['slots', 'sessions', 'workspaces', 'locale', 'connection']

export const Config = z.object({
  rootPreset: z.string().default('superagent'),
})

export function apply(ctx, config) {
  const { api } = ctx.get('connection')
  const roster = createSnapshotStore({ available: false })
  const loadRoster = async () => {
    let available = false
    try {
      const response = await api.agentPresets.list({})
      available = response.result.ok
        && response.result.value.presets.some(preset => preset.id === config.rootPreset && preset.broken === undefined)
    } catch {
      available = false
    }
    roster.set({ available })
  }
  void loadRoster()
  ctx.effect(() => ctx.on('connection/reset', () => { void loadRoster() }), 'ui-superagent: roster refresh')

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
        hooks: { superagentRoster: roster },
        rootPreset: config.rootPreset,
        startRoot,
        open: (sessionId) => { ctx.sessions.open(sessionId) },
        archiveSession: async (sessionId) => { await ctx.workspaces.archiveSession(sessionId) },
        unarchiveSession: async (sessionId) => { await ctx.workspaces.unarchiveSession(sessionId) },
        deleteSession: async (sessionId) => { await ctx.workspaces.deleteSession(sessionId, { cascade: true }) },
      }),
    },
    webjsxSlot('freddie-superagent-tree'),
  ))
}
