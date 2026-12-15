import { createElement as h } from '@freddie/webjsx'
import { Button } from './Button.js'
import { renderModal } from './Modal.js'
import css from './Modal.css.js'

export function renderConfirmModal(el, {
  open, onClose, onConfirm, closeLabel, title, description, cancelLabel, confirmLabel,
  pending = false, pendingLabel, error = null,
}) {
  return renderModal(el, {
    open,
    onClose,
    closeLabel,
    title,
    ...(description === undefined ? {} : { description }),
    footer: [
      h(Button, { variant: 'outline', disabled: pending, onclick: onClose }, cancelLabel),
      h(Button, { variant: 'danger', disabled: pending, onclick: onConfirm }, confirmLabel),
    ],
    children: [
      ...(pending ? [h('div', { class: css.status ?? '', role: 'status' }, pendingLabel)] : []),
      ...(error === null ? [] : [h('div', { class: css.error ?? '', role: 'alert' }, error)]),
    ],
  })
}
