import { applyDiff, createElement as h } from '@freddie/webjsx'
import clsx from 'clsx'
import {
  IconAgentPresetOutline16, IconArchiveOutline20, IconEllipsisOutline16, IconPlusOutline16,
  IconTrashOutline16, IconTriangleRightFill14, StateDot, defineElement, renderConfirmModal, renderMenu,
} from '@freddie/freddie-client-ui-primitives'
import { ownedSessionDescendants } from '@freddie/freddie-client-runtime/client'
import { deriveSuperagentArchived, deriveSuperagentTree } from './tree.js'
import css from './SuperagentTree.css.js'

function dotState(node) {
  if (node.pendingInteraction !== undefined) return 'warning'
  if (node.running) return 'ongoing'
  return node.errored ? 'error' : 'done'
}

function statusLabel(node, t) {
  if (node.pendingInteraction !== undefined) return t('status.waiting')
  if (node.running) return t('status.running')
  return node.errored ? t('status.errored') : t('status.idle')
}

function plural(t, key, n) {
  return t(`${key}.${n === 1 ? 'one' : 'other'}`, { n })
}

function subagentCount(project, t) {
  return project.retiredSubagents === 0
    ? plural(t, 'counts.subagent', project.subagents.length)
    : t('counts.subagentSplit', { open: project.openSubagents, done: project.retiredSubagents })
}

function rootSummary(root, t) {
  const parts = [plural(t, 'counts.project', root.projects.length)]
  const running = root.runningProjects + root.runningSubagents
  if (running > 0) parts.push(t('counts.running', { n: running }))
  return parts.join(' · ')
}

class FreddieSuperagentTree extends HTMLElement {
  #props = null
  #collapsed = new Set()
  #starting = false
  #error = null
  #menus = new Map()
  #liveMenus = new Set()
  #menuOpenId = null
  #archivedOpen = false
  #deleteTarget = null
  #deleting = false
  #deleteError = null
  #deleteModal = null

  setProps(props) {
    this.#props = props
    this.#render()
  }

  connectedCallback() {
    this.#render()
  }

  #toggle(id) {
    if (this.#collapsed.has(id)) this.#collapsed.delete(id)
    else this.#collapsed.add(id)
    this.#render()
  }

  async #startRoot() {
    if (this.#starting) return
    this.#starting = true
    this.#error = null
    this.#render()
    try {
      await this.#props.startRoot()
    } catch (error) {
      this.#error = this.#props.t('root.failed', { message: String(error?.message ?? error) })
    } finally {
      this.#starting = false
      this.#render()
    }
  }

  #busy(id) {
    const { byId } = this.#props.useSessions(state => state)
    return byId[id]?.running === true || ownedSessionDescendants(byId, id).some(summary => summary.running)
  }

  #actions(id, name, t, archived = false) {
    const open = this.#menuOpenId === id
    const busy = this.#busy(id)
    const archiveItem = archived
      ? { id: 'unarchive', label: t('menu.unarchive'), icon: h(IconArchiveOutline20, { size: 16 }) }
      : { id: 'archive', label: t('menu.archive'), icon: h(IconArchiveOutline20, { size: 16 }) }
    const menu = renderMenu(this.#menus.get(id) ?? null, {
      open,
      onClose: () => {
        if (this.#menuOpenId !== id) return
        this.#menuOpenId = null
        this.#render()
      },
      items: [
        archiveItem,
        {
          id: 'delete',
          label: busy ? t('menu.deleteBusy') : t('menu.delete'),
          icon: h(IconTrashOutline16),
          danger: true,
          disabled: busy,
        },
      ],
      onSelect: (action) => {
        this.#menuOpenId = null
        if (action === 'delete') this.#requestDelete(id, name)
        else this.#changeArchive(id, action === 'archive')
        this.#render()
      },
      portal: true,
      closeOnPointerLeave: true,
      anchor: h('button', {
        type: 'button',
        class: css.iconButton,
        'aria-label': t('actions.aria', { name }),
        'aria-haspopup': 'menu',
        'aria-expanded': String(open),
        'data-superagent-actions': id,
        onclick: (event) => {
          event.stopPropagation()
          this.#menuOpenId = open ? null : id
          this.#render()
        },
      }, h(IconEllipsisOutline16)),
    })
    this.#menus.set(id, menu)
    this.#liveMenus.add(id)
    return h('span', { class: clsx(css.rowActions, open && css.rowActionsOpen) }, menu)
  }

  #changeArchive(id, archive) {
    const props = this.#props
    const change = archive ? props.archiveSession(id) : props.unarchiveSession(id)
    change.catch((reason) => { console.warn(`session ${archive ? 'archive' : 'unarchive'} rejected:`, reason) })
  }

  #requestDelete(id, name) {
    const { byId } = this.#props.useSessions(state => state)
    this.#deleteTarget = { id, name, childCount: ownedSessionDescendants(byId, id).length }
    this.#deleteError = null
  }

  #closeDelete() {
    if (this.#deleting) return
    this.#deleteTarget = null
    this.#deleteError = null
    this.#render()
  }

  #confirmDelete() {
    const props = this.#props
    const target = this.#deleteTarget
    if (target === null || this.#deleting) return
    this.#deleting = true
    this.#deleteError = null
    this.#render()
    props.deleteSession(target.id).then(() => {
      this.#deleting = false
      this.#deleteTarget = null
      this.#render()
    }).catch((reason) => {
      this.#deleting = false
      this.#deleteError = reason?.code === 'session-running'
        ? props.t('delete.running')
        : String(reason?.message ?? reason)
      this.#render()
    })
  }

  #rowKeydown(open, id) {
    return (event) => {
      if (event.target !== event.currentTarget || (event.key !== 'Enter' && event.key !== ' ')) return
      event.preventDefault()
      open(id)
    }
  }

  #chevron(id, expandable, expanded, t) {
    if (!expandable) return h('span', { class: css.chevronSpacer })
    return h('button', {
      type: 'button',
      class: clsx(css.chevron, expanded && css.chevronOpen),
      'aria-label': expanded ? t('node.collapse') : t('node.expand'),
      'aria-expanded': String(expanded),
      onclick: (event) => { event.stopPropagation(); this.#toggle(id) },
    }, h(IconTriangleRightFill14, { size: 10 }))
  }

  #subagentRow(node, depth, currentId, open, t) {
    const expanded = !this.#collapsed.has(node.id)
    return [
      h('div', {
        key: node.id,
        class: clsx(css.row, css.subagentRow, node.retired && css.subagentRetired, currentId === node.id && css.selected),
        style: `--depth: ${depth}`,
        role: 'treeitem',
        'data-superagent-node': 'subagent',
        ...node.retired ? { 'data-retired': 'true' } : {},
        'data-node-id': node.id,
        'aria-selected': String(currentId === node.id),
        tabindex: '0',
        onclick: () => { open(node.id) },
        onkeydown: this.#rowKeydown(open, node.id),
      },
        this.#chevron(node.id, node.children.length > 0, expanded, t),
        h(StateDot, { state: dotState(node) }),
        h('span', { class: css.subagentTitle, title: node.title }, node.title),
        this.#actions(node.id, node.title, t),
      ),
      ...(expanded ? node.children.flatMap(child => this.#subagentRow(child, depth + 1, currentId, open, t)) : []),
    ]
  }

  #peerRow(project, currentId, open, t) {
    const expanded = !this.#collapsed.has(project.id)
    const expandable = project.subagents.length > 0
    const selected = currentId === project.id
    return [
      h('div', {
        key: project.id,
        class: clsx(css.row, selected && css.selected),
        style: '--depth: 1',
        role: 'treeitem',
        'data-superagent-node': 'project',
        'data-superagent-backend': project.backend,
        'data-node-id': project.id,
        'aria-selected': String(selected),
        tabindex: '0',
        title: project.dir,
        onclick: () => { open(project.id) },
        onkeydown: this.#rowKeydown(open, project.id),
      },
        this.#chevron(project.id, expandable, expanded, t),
        h(StateDot, { state: dotState(project) }),
        h('span', { class: css.name }, project.name),
        h('span', { class: css.badgeQuiet, title: t('peer.backend', { backend: project.backend }) }, project.backend),
        project.runningSubagents > 0
          ? h('span', { class: css.badge }, t('counts.running', { n: project.runningSubagents }))
          : expandable
            ? h('span', { class: css.badgeQuiet }, subagentCount(project, t))
            : null,
        this.#actions(project.id, project.name, t),
      ),
      h('div', {
        key: `${project.id}:lines`,
        class: css.lines,
        style: '--depth: 1',
        'data-superagent-lines': project.id,
      },
        h('div', { class: css.line, title: project.lastPrompt ?? '' },
          h('span', { class: css.lineLabel }, t('peer.prompt')),
          h('span', { class: css.lineText }, project.lastPrompt ?? t('peer.noPrompt')),
        ),
        project.reply === undefined || project.reply === '' ? null : h('div', { class: clsx(css.line, project.running && css.lineLive), title: project.reply },
          h('span', { class: css.lineLabel }, t('peer.reply')),
          h('span', { class: css.lineText }, project.reply),
        ),
      ),
      ...(expandable && expanded
        ? project.subagents.flatMap(node => this.#subagentRow(node, 2, currentId, open, t))
        : []),
    ]
  }

  #rootRow(root, currentId, open, t) {
    const expanded = !this.#collapsed.has(root.id)
    const selected = currentId === root.id
    return h('div', { key: root.id, class: css.rootGroup, 'data-superagent-root': root.id },
      h('div', {
        class: clsx(css.row, css.rootRow, selected && css.selected),
        role: 'treeitem',
        'aria-selected': String(selected),
        'aria-expanded': String(expanded),
        'data-superagent-node': 'root',
        'data-node-id': root.id,
        tabindex: '0',
        onclick: () => { open(root.id) },
        onkeydown: this.#rowKeydown(open, root.id),
      },
        this.#chevron(root.id, root.projects.length > 0, expanded, t),
        h(StateDot, { state: dotState(root) }),
        h('span', { class: css.stack },
          h('span', { class: css.name }, root.title ?? t('root.untitled')),
          h('span', { class: css.meta }, rootSummary(root, t)),
        ),
        this.#actions(root.id, root.title ?? t('root.untitled'), t),
      ),
      expanded ? root.projects.flatMap(project => this.#peerRow(project, currentId, open, t)) : null,
    )
  }

  #archivedSection(archived, currentId, open, t) {
    if (archived.length === 0) return null
    const expanded = this.#archivedOpen
    return h('div', { class: css.archived, role: 'group', 'aria-label': t('archived.aria'), 'data-superagent-archived': '' },
      h('button', {
        type: 'button',
        class: css.archivedToggle,
        'aria-expanded': String(expanded),
        onclick: () => { this.#archivedOpen = !this.#archivedOpen; this.#render() },
      },
        h('span', { class: clsx(css.chevron, expanded && css.chevronOpen) }, h(IconTriangleRightFill14, { size: 10 })),
        t('archived.toggle', { n: archived.length }),
      ),
      expanded
        ? archived.map((entry) => {
          const name = entry.title ?? t('root.untitled')
          return h('div', {
            key: entry.id,
            class: clsx(css.row, css.archivedRow, currentId === entry.id && css.selected),
            style: '--depth: 1',
            role: 'treeitem',
            'data-superagent-node': `archived-${entry.kind}`,
            'data-node-id': entry.id,
            'aria-selected': String(currentId === entry.id),
            tabindex: '0',
            onclick: () => { open(entry.id) },
            onkeydown: this.#rowKeydown(open, entry.id),
          },
            h('span', { class: css.archivedKind }, t(`archived.kind.${entry.kind}`)),
            h('span', { class: css.subagentTitle, title: name }, name),
            this.#actions(entry.id, name, t, true),
          )
        })
        : null,
    )
  }

  #render() {
    const props = this.#props
    if (props === null) return
    const { useSessions, useWorkspaces, useSuperagentRoster, open, t, wide } = props
    const available = useSuperagentRoster(state => state.available)
    this.hidden = !available
    if (!available) return
    const list = useSessions(state => state)
    const archivedSessionIds = useWorkspaces(state => state.archivedSessionIds)
    const roots = deriveSuperagentTree(list, props.rootPreset, archivedSessionIds)
    const archived = deriveSuperagentArchived(list, props.rootPreset, archivedSessionIds)
    this.#liveMenus = new Set()
    const vdom = h('div', { class: clsx(css.root, !wide && css.rail), 'data-superagent-tree': '' },
      h('div', { class: css.header },
        h(IconAgentPresetOutline16, { size: 14, className: css.headerIcon }),
        wide && h('span', { class: css.headerLabel }, t('section.title')),
        h('button', {
          type: 'button',
          class: css.add,
          disabled: this.#starting,
          'aria-label': t('root.new'),
          title: t('root.new'),
          'data-superagent-new-root': '',
          onclick: () => { void this.#startRoot() },
        }, h(IconPlusOutline16, { size: 14 })),
      ),
      wide && this.#error !== null ? h('div', { class: css.error, role: 'alert' }, this.#error) : null,
      !wide ? null : roots.length === 0
        ? h('div', { class: css.empty }, this.#starting ? t('root.starting') : t('empty'))
        : h('div', { class: css.tree, role: 'tree' }, roots.map(root => this.#rootRow(root, list.current, open, t))),
      wide ? this.#archivedSection(archived, list.current, open, t) : null,
    )
    applyDiff(this, vdom)
    for (const id of this.#menus.keys()) {
      if (!this.#liveMenus.has(id)) this.#menus.delete(id)
    }
    const target = this.#deleteTarget
    this.#deleteModal = renderConfirmModal(this.#deleteModal, {
      open: target !== null,
      onClose: () => { this.#closeDelete() },
      onConfirm: () => { this.#confirmDelete() },
      closeLabel: t('close'),
      title: t('delete.title'),
      ...(target === null
        ? {}
        : {
          description: target.childCount === 0
            ? t('delete.desc', { name: target.name })
            : t(`delete.descChildren.${target.childCount === 1 ? 'one' : 'other'}`, { name: target.name, n: target.childCount }),
        }),
      cancelLabel: t('cancel'),
      confirmLabel: t('delete.title'),
      pending: this.#deleting,
      pendingLabel: t('delete.pending'),
      error: this.#deleteError,
    })
  }
}

defineElement('freddie-superagent-tree', FreddieSuperagentTree)
