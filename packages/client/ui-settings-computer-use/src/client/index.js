import { CardForm, flagField, integerField, textField } from '@freddie/freddie-client-ui-settings-plugins/client'
import { ComputerUseCard } from './ComputerUseCard.js'
import { en } from './locales.js'

const NS = 'settings.computerUse'
const COMPUTER_USE_NS = 'computer-use'
const FIELDS = [textField('provider'), textField('model'), textField('decider'), textField('deciderKeyEnv'), textField('mode'), flagField('autoStart'), textField('command'), integerField('port', 1)]

export const inject = ['slots', 'locale', 'settingsScope']

export function apply(ctx) {
  ctx.effect(() => ctx.locale.register(NS, { en }), 'ui-settings-computer-use: copy dictionaries')
  const form = new CardForm(ctx.settingsScope.bind({ namespace: COMPUTER_USE_NS }), FIELDS)
  const store = form.bind(() => ({
    ...form.shell(),
    fields: Object.fromEntries(FIELDS.map(({ field }) => [field, form.field(field)])),
  }))
  ctx.slots.inject('settings.plugin.item', () => ctx.slots.register({
    name: 'settings.plugin.item',
    key: COMPUTER_USE_NS,
    locale: NS,
    inject: () => ({ hooks: { computerUseCard: store }, ...form.actions() }),
  }, ComputerUseCard))
}
