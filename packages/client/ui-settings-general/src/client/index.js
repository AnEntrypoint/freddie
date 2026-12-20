import { resolveSlotLabel, webjsxSlot } from '@freddie/freddie-client-ui-slots'
import { createSnapshotStore } from '@freddie/freddie-client-runtime/client'
import './SettingsRoot.js'
import { CloseLabel, HeaderContent, TriggerContent } from './chrome.js'
import { GeneralSection } from './GeneralSection.js'
import './SettingsDocumentAction.js'
import { SettingsDocumentStore } from './settings-document-store.js'
import { en } from './locales.js'

export { SettingsDocumentStore } from './settings-document-store.js'

const NS = 'settings'

const everyWebProfile = binding => ({ 'web:macos': binding, 'web:windows': binding, 'web:linux': binding })

export const inject = ['slots', 'locale', 'connection', 'settingsScope']

export function apply(ctx) {
  ctx.effect(() => ctx.locale.register(NS, { en }), 'ui-settings-general: dictionaries')

  const t = ctx.locale.bind(NS)
  const connection = ctx.get('connection')
  const documentController = connection.isLoopback
    ? new SettingsDocumentStore(connection.api, ctx.settingsScope.describe())
    : undefined
  const documentInjected = documentController === undefined
    ? undefined
    : () => ({
      controller: documentController,
      hooks: { snapshot: documentController.store },
    })
  ctx.effect(() => () => { documentController?.dispose() }, 'ui-settings-general: document action directory')
  const openRequests = createSnapshotStore(0)
  let rowsVersion = -1
  let rowsRevision = -1
  let rows = []
  let onboardingVersion = -1
  let onboardingSteps = []
  const shellInjected = () => ({
    hooks: {
      openRequests,
      sections: {
        getSnapshot: () => {
          const version = ctx.slots.getVersion('settings.section')
          const revision = ctx.locale.getSnapshot().revision
          if (version !== rowsVersion || revision !== rowsRevision) {
            rowsVersion = version
            rowsRevision = revision
            rows = ctx.slots.entries('settings.section')
              .map(e => ({
                id: e.options.id ?? '',
                order: e.options.order ?? 0,
                label: resolveSlotLabel(e.options.label) ?? '',
              }))
              .sort((a, b) => a.order - b.order)
          }
          return rows
        },
        subscribe: (listener) => {
          const offLedger = ctx.slots.subscribe('settings.section', listener)
          const offLocale = ctx.locale.subscribe(listener)
          return () => {
            offLedger()
            offLocale()
          }
        },
      },
      onboardingSteps: {
        getSnapshot: () => {
          const version = ctx.slots.getVersion('settings.onboarding')
          if (version !== onboardingVersion) {
            onboardingVersion = version
            onboardingSteps = ctx.slots.entries('settings.onboarding')
              .map(e => ({
                id: e.options.id ?? '',
                order: e.options.order ?? 0,
              }))
              .sort((a, b) => a.order - b.order)
          }
          return onboardingSteps
        },
        subscribe: listener => ctx.slots.subscribe('settings.onboarding', listener),
      },
    },
  })
  ctx.slots.inject('sidebar.settings', () => ctx.slots.register({
    name: 'sidebar.settings',
    children: {
      'settings.trigger': { kind: 'single', scope: 'root' },
      'settings.header': { kind: 'single', scope: 'root' },
      'settings.action': { kind: 'list', scope: 'root' },
      'settings.close': { kind: 'single', scope: 'root' },
      'settings.section': { kind: 'list', scope: 'root' },
      'settings.onboarding': { kind: 'list', scope: 'root' },
    },
    inject: shellInjected,
  }, webjsxSlot('freddie-settings-root')))

  ctx.inject(['shortcuts'], (scope) => {
    scope.effect(() => scope.shortcuts.register({
      id: 'settings.open',
      label: () => t('command.open'),
      aliases: ['preferences', 'options', 'configuration'],
      defaults: everyWebProfile({ code: 'Comma', modifiers: ['primary'] }),
      regions: ['page', 'editable'],
      resolve: () => ({ status: 'handled', run: () => { openRequests.set(openRequests.getSnapshot() + 1) } }),
    }), 'ui-settings-general: open shortcut')
  })

  ctx.slots.inject('settings.trigger', () =>
    ctx.slots.register({ name: 'settings.trigger', locale: NS }, TriggerContent))
  ctx.slots.inject('settings.header', () =>
    ctx.slots.register({ name: 'settings.header', locale: NS }, HeaderContent))
  if (documentInjected !== undefined) {
    ctx.slots.inject('settings.action', () => ctx.slots.register({
      name: 'settings.action',
      id: 'open-document',
      order: 0,
      locale: NS,
      inject: documentInjected,
    }, webjsxSlot('freddie-settings-document-action')))
  }
  ctx.slots.inject('settings.close', () =>
    ctx.slots.register({ name: 'settings.close', locale: NS }, CloseLabel))
  ctx.slots.inject('settings.section', () => ctx.slots.register({
    name: 'settings.section',
    id: 'general',
    order: 0,
    label: () => t('general.nav'),
    locale: NS,
    children: { 'settings.general.item': { kind: 'list', scope: 'root' } },
  }, GeneralSection))
}
