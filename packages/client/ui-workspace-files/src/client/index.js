import { webjsxSlot } from '@freddie/freddie-client-ui-slots'
import './WorkspaceFilesView.js'
import { createFileReveal } from './reveal.js'

export const inject = ['slots', 'remote', 'remote.workspaceFiles']

export function apply(ctx) {
  const reveal = createFileReveal()
  ctx.provide('workspaceFilesReveal', reveal)
  ctx.slots.inject('conversation.view', () => ctx.slots.register({
    name: 'conversation.view',
    id: 'workspace-files',
    order: 8,
    label: 'Files',
    inject: sessionId => ({
      sessionId,
      list: request => ctx.remote.workspaceFiles.list({ sessionId, ...request }),
      read: request => ctx.remote.workspaceFiles.read({ sessionId, ...request }),
      readBytes: request => ctx.remote.workspaceFiles.readBytes({ sessionId, ...request }),
      stat: request => ctx.remote.workspaceFiles.stat({ sessionId, ...request }),
      reveal: { take: () => reveal.take(sessionId), subscribe: listener => reveal.subscribe(sessionId, listener) },
    }),
  }, webjsxSlot('freddie-workspace-files-view')))
}
