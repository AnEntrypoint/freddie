import { createElement as h, Fragment } from '@freddie/webjsx'
import { ValueField } from './fields.js'
import './PluginCard.js'

export function BashCard(props) {
  const { t } = props
  const state = props.useBashCard(snapshot => snapshot)
  const disabled = !state.writable
  return h('freddie-plugin-card', {
    cardProps: {
      t,
      titleKey: 'bashTitle',
      descriptionKey: 'bashDescription',
      state,
      onSave: props.save,
      onDiscard: props.discard,
      children: [
        h(ValueField, {
          id: 'plugin-config-bash-timeout',
          label: t('bashTimeoutMs'),
          hint: t('bashTimeoutMsHint'),
          overriddenLabel: t('overridden'),
          resetLabel: t('reset'),
          invalidLabel: t('invalidNumber'),
          numeric: true,
          disabled,
          ...state.timeoutMs,
          onEdit: (text) => { props.edit('timeoutMs', text) },
          onReset: () => { props.resetField('timeoutMs') },
        }),
        h(ValueField, {
          id: 'plugin-config-bash-output',
          label: t('bashMaxOutputBytes'),
          hint: t('bashMaxOutputBytesHint'),
          overriddenLabel: t('overridden'),
          resetLabel: t('reset'),
          invalidLabel: t('invalidNumber'),
          numeric: true,
          disabled,
          ...state.maxOutputBytes,
          onEdit: (text) => { props.edit('maxOutputBytes', text) },
          onReset: () => { props.resetField('maxOutputBytes') },
        }),
      ],
    },
  })
}
