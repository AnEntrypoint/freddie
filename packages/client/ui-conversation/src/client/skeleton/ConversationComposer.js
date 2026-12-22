import { applyDiff, createElement as h } from '@freddie/webjsx'
import clsx from 'clsx'
import { HeroShell, WorkspaceChip, workspaceLabel } from './EmptyHero.js'
import css from './ConversationRoot.css.js'
import { defineElement } from '@freddie/freddie-client-ui-primitives'

const EMPTY_PENDING = []

function sameKey(previous, next) {
  return previous !== null
    && previous.length === next.length
    && next.every((value, index) => Object.is(value, previous[index]))
}

class FreddieConversationComposer extends HTMLElement {
  #props = null
  #pickerOpen = false
  #pendingWorkspaceId
  #pickerAnchor = { current: null }
  #renderedKey = null

  #renderedOnce = false
  #preselected = false

  setProps(props) {
    this.#props = props
    this.#syncPendingWorkspace()
    this.#render(true)
  }

  connectedCallback() {
    if (this.#renderedOnce) this.#render()
  }

  #syncPendingWorkspace() {
    if (this.#props === null || this.#pendingWorkspaceId === undefined) return
    const { sessionId, useWorkspaces } = this.#props
    const workspaces = useWorkspaces(s => s)
    const sessionWorkspace = sessionId === undefined
      ? undefined
      : workspaces.items.find(workspace => workspace.sessionIds.includes(sessionId))
    const pendingWorkspace = workspaces.items.find(
      workspace => workspace.workspaceId === this.#pendingWorkspaceId,
    )
    if (sessionWorkspace?.workspaceId === this.#pendingWorkspaceId
      || (workspaces.phase === 'ready' && pendingWorkspace === undefined)) {
      this.#pendingWorkspaceId = undefined
    }
  }

  #pickWorkspace(workspaceId) {
    const { selectWorkspace } = this.#props
    this.#pickerOpen = false
    this.#pendingWorkspaceId = workspaceId
    this.#render()
    void selectWorkspace(workspaceId).catch(() => {
      if (this.#pendingWorkspaceId === workspaceId) this.#pendingWorkspaceId = undefined
      this.#render()
    })
  }

  #preselectOnlyWorkspace({ hero, sessionId, workspaces }) {
    if (this.#preselected || !hero || sessionId !== undefined || workspaces.phase !== 'ready' || workspaces.items.length !== 1) return
    this.#preselected = true
    queueMicrotask(() => {
      if (this.isConnected && this.#props.sessionId === undefined && this.#pendingWorkspaceId === undefined) this.#pickWorkspace(workspaces.items[0].workspaceId)
    })
  }

  #render(skipWhenUnchanged = false) {
    if (this.#props === null) return
    const {
      hero, sessionId, useComposer, useSessions, useWorkspaces, useInput, useComposerBlock,
      renderSlot, renderSlotChain, selectWorkspace, t,
    } = this.#props

    const facts = useComposer(s => ({
      pending: s.pending ?? EMPTY_PENDING,
      subagent: s.subagent,
      running: s.running,
    }))
    const inputState = useInput(s => s)
    const cwd = useSessions(s => sessionId === undefined ? undefined : s.byId[sessionId]?.cwd)
    const workspaces = useWorkspaces(s => s)
    const composerBlock = useComposerBlock(block => block)

    const pickerOpen = this.#pickerOpen
    const pendingWorkspaceId = this.#pendingWorkspaceId
    const pickerAnchor = this.#pickerAnchor

    const sessionWorkspace = sessionId === undefined
      ? undefined
      : workspaces.items.find(workspace => workspace.sessionIds.includes(sessionId))
    const pendingWorkspace = workspaces.items.find(
      workspace => workspace.workspaceId === pendingWorkspaceId,
    )

    const chipTitle = pendingWorkspace?.title
      ?? (sessionId === undefined
        ? undefined
        : sessionWorkspace?.title
          ?? (workspaces.phase === 'ready' || cwd === undefined || cwd === ''
            ? undefined
            : workspaceLabel(cwd)))

    const hasSession = facts !== undefined
    const renderKey = [
      hero, sessionId, hasSession, facts?.pending, facts?.subagent, facts?.running, inputState,
      composerBlock, chipTitle, sessionWorkspace?.workspaceId, pickerOpen, pendingWorkspaceId,
      t, selectWorkspace, renderSlot, renderSlotChain,
    ]
    if (skipWhenUnchanged && sameKey(this.#renderedKey, renderKey)) return

    const zone = hasSession && inputState !== undefined ? { input: inputState } : undefined

    const heroWorkspaceRow = h(
      'div',
      { class: css.heroWorkspaceRow ?? '' },
      WorkspaceChip({
        buttonRef: pickerAnchor,
        label: chipTitle,
        menuOpen: pickerOpen,
        onClick: () => { this.#pickerOpen = !this.#pickerOpen; this.#render() },
        t,
      }),
      renderSlot('conversation.hero.workspace', {
        open: pickerOpen,
        anchorRef: pickerAnchor,
        selectedId: pendingWorkspaceId ?? sessionWorkspace?.workspaceId,
        onPick: workspaceId => this.#pickWorkspace(workspaceId),
        onClose: () => { this.#pickerOpen = false; this.#render() },
      }),
      renderSlot('conversation.hero.agentPreset', {}),
    )

    const inert = sessionId === undefined || (hero && chipTitle === undefined)
    const blocked = !inert && composerBlock !== undefined
    const inputBar = renderSlot('conversation.composer.bar', {
      variant: hero ? 'hero' : 'composer',
      ...(inert
        ? {
          disabled: true,
          placeholder: t('placeholder.workspace'),
          workspacePickerOpen: pickerOpen,
          onRequestWorkspace: () => { this.#pickerOpen = true; this.#render() },
        }
        : blocked
          ? { blocked: composerBlock, placeholder: composerBlock.reason }
          : hero ? { placeholder: t('placeholder.hero') } : {}),
      overlay: renderSlot('conversation.input.overlay', {}),
      leftItems: zone === undefined ? null : renderSlot('conversation.input.left', zone),
      rightItems: zone === undefined ? null : renderSlot('conversation.input.right', zone),
      footer: !hero && zone !== undefined ? renderSlot('conversation.composer.dock', zone) : null,
    })

    const composerBar = h(
      'div',
      { class: clsx(css.composerStack, hero && css.composerHero) },
      hero && HeroShell({}),
      hero && heroWorkspaceRow,
      zone !== undefined && renderSlot('conversation.input.dock', zone),
      inputBar,
    )

    const composer = renderSlotChain(
      'conversation.composer',
      { interactions: facts?.pending ?? EMPTY_PENDING, subagent: facts?.subagent, running: facts?.running },
      { fallback: composerBar, overlay: true, fallbackSubscriptions: 'reads' },
    )

    applyDiff(this, composer)
    this.#renderedKey = renderKey
    this.#renderedOnce = true
    this.#preselectOnlyWorkspace({ hero, sessionId, workspaces })
  }
}

defineElement('freddie-conversation-composer', FreddieConversationComposer)

export function ConversationComposer(props) {
  const el = document.createElement('freddie-conversation-composer')
  el.setProps(props)
  return el
}
