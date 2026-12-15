import { applyDiff, createElement as h } from '@freddie/webjsx'
import clsx from 'clsx'
import {
  IconAgentPresetOutline16, IconPlusOutline16, IconTriangleRightFill14, StateDot,
  defineElement,
} from '@freddie/freddie-client-ui-primitives'
import { deriveSuperagentTree, withoutArchived } from './tree.js'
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
      },
        this.#chevron(node.id, node.children.length > 0, expanded, t),
        h(StateDot, { state: dotState(node) }),
        h('span', { class: css.subagentTitle, title: node.title }, node.title),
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
        'data-node-id': project.id,
        'aria-selected': String(selected),
        tabindex: '0',
        title: project.dir,
        onclick: () => { open(project.id) },
      },
        this.#chevron(project.id, expandable, expanded, t),
        h(StateDot, { state: dotState(project) }),
        h('span', { class: css.name }, project.name),
        project.runningSubagents > 0
          ? h('span', { class: css.badge }, t('counts.running', { n: project.runningSubagents }))
          : expandable
            ? h('span', { class: css.badgeQuiet }, subagentCount(project, t))
            : null,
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
      },
        this.#chevron(root.id, root.projects.length > 0, expanded, t),
        h(StateDot, { state: dotState(root) }),
        h('span', { class: css.stack },
          h('span', { class: css.name }, root.title ?? t('root.untitled')),
          h('span', { class: css.meta }, rootSummary(root, t)),
        ),
      ),
      expanded ? root.projects.flatMap(project => this.#peerRow(project, currentId, open, t)) : null,
    )
  }

  #render() {
    const props = this.#props
    if (props === null) return
    const { useSessions, useSuperagentRoster, useWorkspaces, open, t, wide } = props
    const available = useSuperagentRoster(state => state.available)
    this.hidden = !available
    if (!available) return
    const list = useSessions(state => state)
    const archivedSessionIds = useWorkspaces(state => state.archivedSessionIds)
    const roots = deriveSuperagentTree(withoutArchived(list, archivedSessionIds), props.rootPreset)
    const vdom = h('div', { class: css.root, 'data-superagent-tree': '' },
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
      this.#error === null ? null : h('div', { class: css.error, role: 'alert' }, this.#error),
      roots.length === 0
        ? h('div', { class: css.empty }, this.#starting ? t('root.starting') : t('empty'))
        : h('div', { class: css.tree, role: 'tree' }, roots.map(root => this.#rootRow(root, list.current, open, t))),
    )
    applyDiff(this, vdom)
  }
}

defineElement('freddie-superagent-tree', FreddieSuperagentTree)
