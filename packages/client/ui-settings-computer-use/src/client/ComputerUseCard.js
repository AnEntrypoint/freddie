import { createElement as h } from '@freddie/webjsx'
import { ValueField } from '@freddie/freddie-client-ui-settings-plugins/client'

const MODES = ['', 'background', 'guide', 'dry-run']
const FLAGS = ['true', 'false']

export function ComputerUseCard(props) {
  const { t } = props
  const state = props.useComputerUseCard(snapshot => snapshot)
  const field = (name, extra) => h(ValueField, {
    id: `plugin-config-computer-use-${name}`,
    label: t(name),
    hint: t(`${name}Hint`),
    invalidLabel: t(`${name}Invalid`),
    overriddenLabel: t('overridden'),
    resetLabel: t('reset'),
    disabled: !state.writable,
    ...state.fields[name],
    onEdit: (text) => { props.edit(name, text) },
    onReset: () => { props.resetField(name) },
    ...extra,
  })
  const choices = (name, values) => ({ options: values.map(value => ({ value, label: t(`${name}.${value || 'any'}`) })) })
  return h('freddie-plugin-card', {
    cardProps: {
      t,
      titleKey: 'title',
      descriptionKey: 'description',
      state,
      onSave: props.save,
      onDiscard: props.discard,
      children: [
        field('model', { placeholder: t('modelPlaceholder') }),
        field('provider', { placeholder: t('providerPlaceholder') }),
        field('mode', choices('mode', MODES)),
        field('decider'),
        field('deciderKeyEnv', { placeholder: 'OPENAI_API_KEY' }),
        field('autoStart', choices('autoStart', FLAGS)),
        field('command'),
        field('port', { numeric: true }),
      ],
    },
  })
}
