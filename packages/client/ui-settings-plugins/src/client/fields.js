import { createElement as h, Fragment } from '@freddie/webjsx'
import css from './fields.css.js'

export function ValueField(props) {
  return (
    h('div', {class: css.field ?? ''},
      h('div', {class: css.head ?? ''},
        h('label', {class: css.label ?? '', for: props.id}, props.label),
        props.overridden
          ? (
            h('span', {class: css.badges ?? ''},
              h('span', {class: css.badge ?? ''}, props.overriddenLabel),
              h('button', {
                type: 'button',
                class: css.reset ?? '',
                disabled: props.disabled,
                onclick: props.onReset,
              },
                props.resetLabel,
              ),
            )
          )
          : null,
      ),
      props.options === undefined
        ? h('input', {
          id: props.id,
          class: props.invalid ? css.inputInvalid ?? '' : css.input ?? '',
          type: 'text',
          inputmode: props.numeric === true ? 'numeric' : undefined,
          'aria-invalid': props.invalid ? true : undefined,
          value: props.text,
          placeholder: props.placeholder ?? '',
          disabled: props.disabled,
          oninput: (event) => { props.onEdit((event.target).value) },
        })
        : h('select', {
          id: props.id,
          class: css.input ?? '',
          disabled: props.disabled,
          onchange: (event) => { props.onEdit(event.target.value) },
        },
          props.options.map(({ value, label }) => h('option', { value, selected: value === props.text }, label)),
        ),
      h('p', {class: props.invalid ? css.invalid ?? '' : css.hint ?? ''},
        props.invalid ? props.invalidLabel : props.hint,
      ),
    )
  )
}
