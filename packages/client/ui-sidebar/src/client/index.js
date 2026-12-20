import { webjsxSlot } from '@freddie/freddie-client-ui-slots'
import './SidebarRoot.js'
import { en } from './locales.js'

const NS = 'sidebar'

const COMMAND_REGIONS = ['page', 'editable']

const everyWebProfile = binding => ({ 'web:macos': binding, 'web:windows': binding, 'web:linux': binding })

export const inject = ['slots', 'layout', 'sessions', 'workspaces', 'locale']

export function apply(ctx) {
  ctx.effect(() => ctx.locale.register(NS, { en }), 'ui-sidebar: dictionaries')

  const injectProps = () => ({
    startSession: (workspaceId) => { ctx.workspaces.startSession(workspaceId) },
    toggleSidebar: () => { ctx.layout.toggleSidebar() },
  })
  ctx.effect(
    () => ctx.slots.register({
      name: 'sidebar',
      locale: NS,
      children: {
        'sidebar.brand.mark': { kind: 'single', scope: 'root' },
        'sidebar.brand.name': { kind: 'single', scope: 'root' },
        'sidebar.superagent': { kind: 'single', scope: 'root' },
        'sidebar.workspaces': { kind: 'single', scope: 'root' },
        'sidebar.settings': { kind: 'single', scope: 'root' },
        'sidebar.footer.action': { kind: 'list', scope: 'root' },
      },
      inject: injectProps,
    }, webjsxSlot('freddie-sidebar-root')),
    'ui-sidebar: slot registration',
  )

  const t = ctx.locale.bind(NS)
  ctx.inject(['shortcuts'], (scope) => {
    scope.effect(() => scope.shortcuts.register({
      id: 'session.new',
      label: () => t('session.new.label'),
      aliases: ['new chat', 'new conversation'],
      defaults: everyWebProfile({ code: 'KeyO', modifiers: ['primary', 'shift'] }),
      regions: COMMAND_REGIONS,
      resolve: () => ({ status: 'handled', run: () => { ctx.workspaces.startSession() } }),
    }), 'ui-sidebar: new session shortcut')
    scope.effect(() => scope.shortcuts.register({
      id: 'sidebar.left.toggle',
      label: () => t('toggle.command'),
      aliases: ['collapse sidebar', 'open sidebar', 'hide sidebar', 'show sidebar'],
      defaults: everyWebProfile({ code: 'KeyS', modifiers: ['primary', 'shift'] }),
      regions: COMMAND_REGIONS,
      resolve: () => ({ status: 'handled', run: () => { ctx.layout.toggleSidebar() } }),
    }), 'ui-sidebar: toggle shortcut')
  })
}
