import { applyDiff, createElement as h } from '@freddie/webjsx'
import clsx from 'clsx'
import {
  Button, IconCloseFill14, IconPersonalizationOutline16,
  IconProjectAddOutline16, IconSearchOutline16, IconTriangleRightFill14, renderMenu,
  renderConfirmModal, renderModal, renderTooltip,
  defineElement,
} from '@freddie/freddie-client-ui-primitives'
import { ownedSessionDescendants } from '@freddie/freddie-client-runtime/client'
import { deriveArchived, deriveFlat, deriveGroups, deriveSearchResults, UNGROUPED_KEY } from './tree.js'
import {
  FreddieProjectRowItem, FreddieSessionNodeItem, SearchResultItem, searchResultElementId,
} from './rows/Rows.js'

function deleteDescription(target, t) {
  if (target.kind === 'workspace') return t('delete.desc', { name: target.title })
  return target.childCount === 0
    ? t('delete.session.desc', { name: target.title })
    : t(`delete.session.descChildren.${target.childCount === 1 ? 'one' : 'other'}`, { name: target.title, n: target.childCount })
}

function cachedRowItem(cache, tag, rowId, props) {
  let el = cache.get(rowId)
  if (el === undefined) {
    el = document.createElement(tag)
    cache.set(rowId, el)
  }
  el.setProps(props)
  return el
}

function pruneRowCache(cache, liveIds) {
  if (cache.size === liveIds.size) return
  const live = liveIds instanceof Set ? liveIds : new Set(liveIds)
  for (const id of cache.keys()) {
    if (!live.has(id)) cache.delete(id)
  }
}

function ProjectRowItem(cache, rowId, props) {
  return cachedRowItem(cache, 'freddie-project-row-item', rowId, props)
}

function SessionNodeItem(cache, rowId, props) {
  return cachedRowItem(cache, 'freddie-session-node-item', rowId, props)
}

function sessionRowMarker(drag, accountKey, id) {
  return drag !== null && drag.accountKey === accountKey && drag.over?.id === id ? drag.over.half : null
}

function repaintSessionRow(cache, rows, drag, id) {
  const row = rows.get(id)
  if (row === undefined) return
  SessionNodeItem(cache, id, {
    ...row.props,
    drag: { ...row.props.drag, marker: sessionRowMarker(drag, row.accountKey, id) },
  })
}
import { FLAT_SESSION_ORDER_KEY } from './stores.js'
import { renderWorkspacePickFlow } from './WorkspacePicker.js'
import css from './WorkspaceBrowser.css.js'

const EXPAND_SLIDE_MS = 300
const SEARCH_DEBOUNCE_MS = 250
const SEARCH_QUERY_MAX_CODE_UNITS = 500
const COLLAPSED_SESSION_LIMIT = 5

function sanitizeSearchQuery(value) {
  const withoutNul = value.replaceAll('\0', '')
  if (withoutNul.length <= SEARCH_QUERY_MAX_CODE_UNITS) return withoutNul
  let end = SEARCH_QUERY_MAX_CODE_UNITS
  const last = withoutNul.charCodeAt(end - 1)
  const next = withoutNul.charCodeAt(end)
  if (last >= 0xD800 && last <= 0xDBFF && next >= 0xDC00 && next <= 0xDFFF) end--
  return withoutNul.slice(0, end)
}

function toggled(list, key) {
  return list.includes(key) ? list.filter(k => k !== key) : [...list, key]
}

function bindNativeDragAcceptance() {
  const acceptDrag = (event) => {
    event.preventDefault()
    if (event.dataTransfer !== null) event.dataTransfer.dropEffect = 'move'
  }
  const acceptDrop = (event) => { event.preventDefault() }
  document.addEventListener('dragover', acceptDrag)
  document.addEventListener('drop', acceptDrop)
  return () => {
    document.removeEventListener('dragover', acceptDrag)
    document.removeEventListener('drop', acceptDrop)
  }
}

class NativeDragAcceptance {
  #unbind = null
  #active = false

  sync(active) {
    if (active === this.#active) return
    this.#active = active
    this.#unbind?.()
    this.#unbind = active ? bindNativeDragAcceptance() : null
  }

  teardown() {
    this.#unbind?.()
    this.#unbind = null
  }
}

function reconciledSessionOrder(sessionIds, stored) {
  if (stored === undefined) return [...sessionIds]
  const byId = new Map(sessionIds.map(id => [id, id]))
  const ordered = []
  const included = new Set()
  for (const key of stored) {
    const id = byId.get(key)
    if (id === undefined || included.has(key)) continue
    ordered.push(id)
    included.add(key)
  }
  for (const id of sessionIds) {
    if (included.has(id)) continue
    ordered.push(id)
  }
  return ordered
}

function compareSessionRecency(a, b, byId) {
  const aUpdatedAt = byId[a]?.updatedAt ?? Number.NEGATIVE_INFINITY
  const bUpdatedAt = byId[b]?.updatedAt ?? Number.NEGATIVE_INFINITY
  if (aUpdatedAt !== bUpdatedAt) return bUpdatedAt - aUpdatedAt
  return a < b ? -1 : 1
}

function nextSessionOrderAccount({
  sessionIds, previousOrder, previousUpdatedAt, list, orderBy, sortByRecency,
}) {
  let order = reconciledSessionOrder(sessionIds, previousOrder)
  if (sortByRecency) {
    order.sort((a, b) => compareSessionRecency(a, b, list.byId))
  } else if (orderBy === 'updated') {
    const promoted = sessionIds
      .filter((id) => {
        const session = list.byId[id]
        return session !== undefined
          && (previousUpdatedAt[id] === undefined || session.updatedAt > previousUpdatedAt[id])
      })
      .sort((a, b) => compareSessionRecency(a, b, list.byId))
    if (promoted.length > 0) {
      const promotedIds = new Set(promoted)
      order = [...promoted, ...order.filter(id => !promotedIds.has(id))]
    }
  }
  const updatedAt = {}
  for (const id of sessionIds) {
    const session = list.byId[id]
    if (session !== undefined) updatedAt[id] = session.updatedAt
  }
  const orderChanged = previousOrder === undefined
    || order.length !== previousOrder.length
    || order.some((id, index) => id !== previousOrder[index])
  const timestampsChanged = Object.keys(updatedAt).length !== Object.keys(previousUpdatedAt).length
    || Object.entries(updatedAt).some(([id, timestamp]) => previousUpdatedAt[id] !== timestamp)
  return { order, updatedAt, changed: orderChanged || timestampsChanged }
}

class FreddieViewOptionsMenu extends HTMLElement {
  #props = null
  #open = false
  #menu = null
  #tooltipEl = null

  setProps(props) {
    this.#props = props
    this.#render()
  }

  connectedCallback() {
    this.#render()
  }

  #render() {
    const props = this.#props
    if (props === null) return
    const { groupBy, orderBy, onGroupPick, onOrderPick, t } = props
    const open = this.#open
    this.#menu = renderMenu(this.#menu, {
      open,
      onClose: () => { this.#open = false; this.#render() },
      items: [
        { type: 'label', id: 'group-by', text: t('groupBy.label') },
        { id: 'workspace', label: t('groupBy.workspace') },
        { id: 'flat', label: t('groupBy.flat') },
        { type: 'separator', id: 'order-by-separator' },
        { type: 'label', id: 'order-by', text: t('orderBy.label') },
        { id: 'manual', label: t('orderBy.manual') },
        { id: 'updated', label: t('orderBy.updated') },
      ],
      selectedIds: [groupBy, orderBy],
      onSelect: (id) => {
        if (id === 'workspace' || id === 'flat') onGroupPick(id)
        else if (id === 'manual' || id === 'updated') onOrderPick(id)
        this.#open = false
        this.#render()
      },
      align: 'end',
      dense: true,
      portal: true,
      anchor: (
        this.#tooltipEl = renderTooltip(this.#tooltipEl, {
          label: t('viewOptions.label'), side: 'bottom', delayMs: 500,
          children: [
            h('button', {
              type: 'button',
              class: clsx(css.iconButton, css.wide),
              'aria-label': t('viewOptions.label'),
              onclick: () => { this.#open = !this.#open; this.#render() },
            },
              h(IconPersonalizationOutline16),
            ),
          ],
        })
      ),
    })
  }
}

defineElement('freddie-view-options-menu', FreddieViewOptionsMenu)

function ViewOptionsMenu(props) {
  const el = document.createElement('freddie-view-options-menu')
  el.setProps(props)
  return el
}

function releasedInsideList(host, event) {
  const list = host.querySelector('[role="tree"]')
  if (list === null) return false
  const { left, right, top, bottom } = list.getBoundingClientRect()
  return event.clientX >= left && event.clientX <= right && event.clientY >= top && event.clientY <= bottom
}

function workspaceGroupHalf(e) {
  const rect = e.currentTarget.getBoundingClientRect()
  return e.clientY < rect.top + rect.height / 2 ? 'before' : 'after'
}

const SEARCH_RESULTS_ID = 'freddie-session-search-results'

class FreddieSessionTree extends HTMLElement {
  #props = null
  #expandedSessionGroups = []
  #drag = null
  #sessionDropCommitted = false
  #workspaceDrag = null
  #workspaceDropCommitted = false
  #previousOrderBy = null
  #nativeDrag = new NativeDragAcceptance()
  #promotedCurrentGroup = undefined
  #projectRowCache = new Map()
  #sessionNodeCache = new Map()
  #sessionRows = new Map()
  #layout = null

  setProps(props) {
    this.#props = props
    this.#render()
  }

  connectedCallback() {
    this.#render()
  }

  disconnectedCallback() {
    this.#nativeDrag.teardown()
  }

  #syncNativeDragAcceptance(active) {
    this.#nativeDrag.sync(active)
  }

  #hoverSessionRow(id, half) {
    const drag = this.#drag
    if (drag === null) return
    const previous = drag.over
    if (previous !== null && previous.id === id && previous.half === half) return
    this.#drag = { ...drag, over: { id, half } }
    if (previous !== null && previous.id !== id) repaintSessionRow(this.#sessionNodeCache, this.#sessionRows, this.#drag, previous.id)
    repaintSessionRow(this.#sessionNodeCache, this.#sessionRows, this.#drag, id)
  }

  #commitSessionDrag(activeDrag, over) {
    const { groups, orderedWorkspaces, orderedUngroupedSessionIds } = this.#layout
    const { setSessionOrder, orderBy, insertSessionBefore } = this.#props
    if (this.#sessionDropCommitted) return
    this.#sessionDropCommitted = true
    this.#drag = null
    const group = groups.find(candidate => candidate.key === activeDrag.accountKey)
    if (group === undefined) { this.#render(); return }
    const targetIndex = group.sessions.findIndex(session => session.id === over.id)
    if (targetIndex === -1) { this.#render(); return }
    const anchor = over.half === 'before' ? over.id : group.sessions[targetIndex + 1]?.id
    if (anchor === activeDrag.sessionId) { this.#render(); return }
    const sourceIndex = group.sessions.findIndex(session => session.id === activeDrag.sessionId)
    const anchorIndex = anchor === undefined
      ? group.sessions.length
      : group.sessions.findIndex(session => session.id === anchor)
    if (sourceIndex !== -1 && (anchorIndex === sourceIndex || anchorIndex === sourceIndex + 1)) { this.#render(); return }
    const accountSessionIds = activeDrag.accountKey === UNGROUPED_KEY
      ? orderedUngroupedSessionIds
      : orderedWorkspaces.find(workspace => workspace.workspaceId === activeDrag.accountKey)?.sessionIds
    if (accountSessionIds === undefined) { this.#render(); return }
    const nextOrder = accountSessionIds.filter((id) => id !== activeDrag.sessionId)
    const insertAt = anchor === undefined ? nextOrder.length : nextOrder.indexOf(anchor)
    nextOrder.splice(insertAt === -1 ? nextOrder.length : insertAt, 0, activeDrag.sessionId)
    setSessionOrder(activeDrag.accountKey, nextOrder.map((id) => id))
    if (orderBy !== 'updated' && activeDrag.accountKey !== UNGROUPED_KEY) {
      insertSessionBefore(activeDrag.accountKey, activeDrag.sessionId, anchor).catch((reason) => {
        console.warn('session reorder rejected:', reason)
      })
    }
    this.#render()
  }

  #render() {
    const props = this.#props
    if (props === null) return
    const {
      useSessions, startSession, open, forkSession, workspaces, archivedSessionIds,
      onRenameRequest, onDeleteRequest, onSessionRename, onSessionArchive, onSessionDelete,
      insertWorkspaceBefore, orderBy,
      groupExpansion, setGroupExpanded,
      sessionOrderByAccount, sessionUpdatedAtByAccount, syncSessionOrderAccount, home, t,
    } = props
    const list = useSessions(s => s)
    const current = list.current
    const drag = this.#drag
    const workspaceDrag = this.#workspaceDrag
    const nativeDragActive = drag !== null || workspaceDrag !== null
    this.#syncNativeDragAcceptance(nativeDragActive)

    const currentGroup = current === undefined
      ? undefined
      : (workspaces.find(w => w.sessionIds.includes(current))?.workspaceId)
        ?? UNGROUPED_KEY
    if (current !== undefined && currentGroup !== undefined && !Object.hasOwn(groupExpansion, currentGroup)
      && this.#promotedCurrentGroup !== currentGroup) {
      this.#promotedCurrentGroup = currentGroup
      setGroupExpanded(currentGroup, true)
    }
    if (current === undefined) this.#promotedCurrentGroup = undefined

    const expandedGroups = Object.entries(groupExpansion).filter(([, expanded]) => expanded).map(([key]) => key)
    const accounted = new Set(workspaces.flatMap(workspace => workspace.sessionIds))
    const ungroupedSessionIds = list.ids.filter(id => list.byId[id] !== undefined && !accounted.has(id))

    if (list.phase === 'ready') {
      const switchedToUpdated = this.#previousOrderBy !== null
        && this.#previousOrderBy !== 'updated' && orderBy === 'updated'
      this.#previousOrderBy = orderBy
      const accounts = [
        ...workspaces.map(workspace => ({
          key: workspace.workspaceId,
          sessionIds: workspace.sessionIds.filter((id) => list.byId[id] !== undefined),
        })),
        { key: UNGROUPED_KEY, sessionIds: ungroupedSessionIds },
      ]
      for (const { key, sessionIds } of accounts) {
        const previousOrder = sessionOrderByAccount[key]
        const previousUpdatedAt = sessionUpdatedAtByAccount[key] ?? {}
        const next = nextSessionOrderAccount({
          sessionIds,
          previousOrder,
          previousUpdatedAt,
          list,
          orderBy,
          sortByRecency: orderBy === 'updated' && (previousOrder === undefined || switchedToUpdated),
        })
        if (next.changed) {
          syncSessionOrderAccount(key, next.order.map(id => id), next.updatedAt)
        }
      }
    }

    const orderedWorkspaces = workspaces.map((workspace) => {
      const stored = sessionOrderByAccount[workspace.workspaceId]
      const sessionIds = reconciledSessionOrder(workspace.sessionIds, stored)
      return { ...workspace, sessionIds }
    })
    const orderedUngroupedSessionIds = reconciledSessionOrder(ungroupedSessionIds, sessionOrderByAccount[UNGROUPED_KEY])
    const groups = deriveGroups(list, orderedWorkspaces, archivedSessionIds, {
      expandedGroups,
      ...(sessionOrderByAccount[UNGROUPED_KEY] === undefined
        ? {}
        : { ungroupedOrder: sessionOrderByAccount[UNGROUPED_KEY] }),
    })
    const now = Date.now()

    const commitWorkspaceDrag = (
      activeDrag,
      over,
    ) => {
      if (this.#workspaceDropCommitted) return
      this.#workspaceDropCommitted = true
      this.#workspaceDrag = null
      const rowIndex = workspaces.findIndex(workspace => workspace.workspaceId === over.id)
      if (rowIndex === -1) { this.#render(); return }
      const anchor = over.half === 'before' ? over.id : workspaces[rowIndex + 1]?.workspaceId
      if (anchor === activeDrag.workspaceId) { this.#render(); return }
      const sourceIndex = workspaces.findIndex(workspace => workspace.workspaceId === activeDrag.workspaceId)
      const anchorIndex = anchor === undefined
        ? workspaces.length
        : workspaces.findIndex(workspace => workspace.workspaceId === anchor)
      if (sourceIndex !== -1 && (anchorIndex === sourceIndex || anchorIndex === sourceIndex + 1)) { this.#render(); return }
      insertWorkspaceBefore(activeDrag.workspaceId, anchor).catch((reason) => {
        console.warn('workspace reorder rejected:', reason)
      })
      this.#render()
    }
    const workspaceDropAtListStart = groups[0]?.workspaceId !== undefined
      && workspaceDrag?.over?.id === groups[0].workspaceId
      && workspaceDrag?.over?.half === 'before'

    this.#layout = { groups, orderedWorkspaces, orderedUngroupedSessionIds }
    const sessionRows = new Map()
    const vdom = (
      h('div', {class: clsx(css.treeBody, css.wide)},
        workspaceDropAtListStart && h('span', {class: css.listTopDropIndicator ?? '', 'aria-hidden': 'true'}),
        h('div', {
          class: clsx(css.list, workspaceDropAtListStart && css.listTopDropActive),
          role: 'tree',
          'aria-label': t('section.sessions'),
        },
          groups.length === 0 && (
            h('div', {class: css.empty ?? ''}, t('empty.none'))
          ),
          groups.map((group) => {
            const workspaceId = group.workspaceId
            const workspaceMarker = workspaceId !== undefined && workspaceDrag?.over?.id === workspaceId
              ? (workspaceDrag?.over?.half ?? null)
              : null
            const workspaceDragProps = workspaceId === undefined ? undefined : {
              start: () => {
                this.#workspaceDropCommitted = false
                this.#workspaceDrag = { workspaceId, over: null }
                this.#render()
              },
              end: () => {
                const wd = this.#workspaceDrag
                if (wd?.over !== null && wd?.over !== undefined) {
                  commitWorkspaceDrag(wd, wd.over)
                } else {
                  this.#workspaceDrag = null
                  this.#render()
                }
                this.#workspaceDropCommitted = false
              },
            }
            const hoverWorkspace = workspaceId === undefined
              ? undefined
              : (half) => {
                if (this.#workspaceDrag === null) return
                this.#workspaceDrag = { ...this.#workspaceDrag, over: { id: workspaceId, half } }
                this.#render()
              }
            const dropWorkspace = workspaceId === undefined
              ? undefined
              : (half) => {
                if (this.#workspaceDrag === null) return
                commitWorkspaceDrag(this.#workspaceDrag, { id: workspaceId, half })
              }
            return (
              h('div', {
                key: group.key,
                role: 'presentation',
                class: clsx(
                  css.groupSection,
                  workspaceMarker === 'before' && css.workspaceDropBefore,
                  workspaceMarker === 'after' && css.workspaceDropAfter,
                ),
                ondragover: workspaceDrag === null || hoverWorkspace === undefined
                  ? null
                  : (e) => {
                    e.preventDefault()
                    if (e.dataTransfer !== null) e.dataTransfer.dropEffect = 'move'
                    hoverWorkspace(workspaceGroupHalf(e))
                  },
                ondrop: workspaceDrag === null || dropWorkspace === undefined
                  ? null
                  : (e) => {
                    e.preventDefault()
                    dropWorkspace(workspaceGroupHalf(e))
                  },
              },
                ProjectRowItem(this.#projectRowCache, group.key, {
                  group,
                  home,
                  t,
                  onToggle: () => {
                    if (group.expanded) {
                      this.#expandedSessionGroups = this.#expandedSessionGroups.filter(key => key !== group.key)
                    }
                    setGroupExpanded(group.key, !group.expanded)
                    this.#render()
                  },
                  onCreate: () => {
                    if (group.workspaceId !== undefined) {
                      setGroupExpanded(group.key, true)
                      startSession(group.workspaceId)
                      this.#render()
                    }
                  },
                  drag: workspaceDragProps,
                  actions: group.workspaceId === undefined
                    ? undefined
                    : {
                      rename: () => {
                        if (group.workspaceId !== undefined) onRenameRequest(group.workspaceId, group.label)
                      },
                      delete: () => {
                        if (group.workspaceId !== undefined) onDeleteRequest(group.workspaceId, group.label)
                      },
                    },
                }),
                (this.#expandedSessionGroups.includes(group.key)
                  ? group.sessions
                  : group.sessions.slice(0, COLLAPSED_SESSION_LIMIT)
                ).map((node) => {
                  const sameGroupDrag = drag !== null && drag.accountKey === group.key
                  const dragProps = {
                    start: () => {
                      this.#sessionDropCommitted = false
                      this.#drag = { accountKey: group.key, sessionId: node.id, over: null }
                      this.#render()
                    },
                    active: sameGroupDrag,
                    marker: sessionRowMarker(drag, group.key, node.id),
                    hover: (half) => this.#hoverSessionRow(node.id, half),
                    drop: (half) => {
                      if (this.#drag === null) return
                      this.#commitSessionDrag(this.#drag, { id: node.id, half })
                    },
                    end: (event) => {
                      const d = this.#drag
                      if (d?.over !== null && d?.over !== undefined && releasedInsideList(this, event)) this.#commitSessionDrag(d, d.over)
                      else { this.#drag = null; this.#render() }
                      this.#sessionDropCommitted = false
                    },
                  }
                  const rowProps = {
                    node,
                    accountKey: group.key,
                    currentId: current,
                    now,
                    onOpen: open,
                    onRename: onSessionRename,
                    onFork: forkSession,
                    onArchive: onSessionArchive,
                    onDelete: onSessionDelete,
                    drag: dragProps,
                    t,
                  }
                  sessionRows.set(node.id, { accountKey: group.key, props: rowProps })
                  return h('div', { key: node.id, style: 'display:contents' },
                    SessionNodeItem(this.#sessionNodeCache, node.id, rowProps),
                  )
                }),
                group.sessions.length > COLLAPSED_SESSION_LIMIT && (
                  h('div', {
                    role: 'treeitem',
                    tabIndex: '-1',
                    class: css.sessionOverflowButton ?? '',
                    'aria-expanded': String(this.#expandedSessionGroups.includes(group.key)),
                    onclick: () => { this.#expandedSessionGroups = toggled(this.#expandedSessionGroups, group.key); this.#render() },
                    onkeydown: (event) => {
                      if (event.key !== 'Enter' && event.key !== ' ') return
                      event.preventDefault()
                      this.#expandedSessionGroups = toggled(this.#expandedSessionGroups, group.key)
                      this.#render()
                    },
                  },
                    this.#expandedSessionGroups.includes(group.key)
                      ? t('sessions.collapse')
                      : t('sessions.expand', { n: group.sessions.length - COLLAPSED_SESSION_LIMIT }),
                  )
                ),
              )
            )
          }),
        ),
        h('span', {class: css.fade ?? ''}),
      )
    )
    pruneRowCache(this.#projectRowCache, groups.map(group => group.key))
    pruneRowCache(this.#sessionNodeCache, groups.flatMap(group => group.sessions.map(node => node.id)))
    this.#sessionRows = sessionRows
    applyDiff(this, vdom)
  }
}

defineElement('freddie-session-tree', FreddieSessionTree)

function SessionTree(el, props) {
  const target = el ?? document.createElement('freddie-session-tree')
  target.setProps(props)
  return target
}

class FreddieFlatList extends HTMLElement {
  #props = null
  #drag = null
  #dropCommitted = false
  #previousOrderBy = null
  #nativeDrag = new NativeDragAcceptance()
  #sessionNodeCache = new Map()
  #sessionRows = new Map()
  #layout = null

  setProps(props) {
    this.#props = props
    this.#render()
  }

  connectedCallback() {
    this.#render()
  }

  disconnectedCallback() {
    this.#nativeDrag.teardown()
  }

  #syncNativeDragAcceptance(active) {
    this.#nativeDrag.sync(active)
  }

  #hoverSessionRow(id, half) {
    const drag = this.#drag
    if (drag === null) return
    const previous = drag.over
    if (previous !== null && previous.id === id && previous.half === half) return
    this.#drag = { ...drag, over: { id, half } }
    if (previous !== null && previous.id !== id) repaintSessionRow(this.#sessionNodeCache, this.#sessionRows, this.#drag, previous.id)
    repaintSessionRow(this.#sessionNodeCache, this.#sessionRows, this.#drag, id)
  }

  #commitDrag(activeDrag, over) {
    const { rows } = this.#layout
    const { setSessionOrder } = this.#props
    if (this.#dropCommitted) return
    this.#dropCommitted = true
    this.#drag = null
    const targetIndex = rows.findIndex(row => row.id === over.id)
    if (targetIndex === -1) { this.#render(); return }
    const anchor = over.half === 'before' ? over.id : rows[targetIndex + 1]?.id
    if (anchor === activeDrag.sessionId) { this.#render(); return }
    const sourceIndex = rows.findIndex(row => row.id === activeDrag.sessionId)
    const anchorIndex = anchor === undefined ? rows.length : rows.findIndex(row => row.id === anchor)
    if (sourceIndex !== -1 && (anchorIndex === sourceIndex || anchorIndex === sourceIndex + 1)) { this.#render(); return }
    const nextOrder = rows.map(row => row.id).filter(id => id !== activeDrag.sessionId)
    const insertAt = anchor === undefined ? nextOrder.length : nextOrder.indexOf(anchor)
    nextOrder.splice(insertAt === -1 ? nextOrder.length : insertAt, 0, activeDrag.sessionId)
    setSessionOrder(FLAT_SESSION_ORDER_KEY, nextOrder.map(id => id))
    this.#render()
  }

  #render() {
    const props = this.#props
    if (props === null) return
    const {
      useSessions, open, forkSession, onSessionRename, onSessionArchive, onSessionDelete, archivedSessionIds,
      orderBy, sessionOrderByAccount, sessionUpdatedAtByAccount, syncSessionOrderAccount, t,
    } = props
    const list = useSessions(s => s)
    const baseRows = deriveFlat(list, archivedSessionIds)
    const sessionIds = baseRows.map(row => row.id)

    if (list.phase === 'ready') {
      const previousOrder = sessionOrderByAccount[FLAT_SESSION_ORDER_KEY]
      const previousUpdatedAt = sessionUpdatedAtByAccount[FLAT_SESSION_ORDER_KEY] ?? {}
      const switchedToUpdated = this.#previousOrderBy !== null
        && this.#previousOrderBy !== 'updated' && orderBy === 'updated'
      this.#previousOrderBy = orderBy
      const next = nextSessionOrderAccount({
        sessionIds,
        previousOrder,
        previousUpdatedAt,
        list,
        orderBy,
        sortByRecency: orderBy === 'updated' && (previousOrder === undefined || switchedToUpdated),
      })
      if (next.changed) {
        syncSessionOrderAccount(FLAT_SESSION_ORDER_KEY, next.order.map(id => id), next.updatedAt)
      }
    }

    const byId = new Map(baseRows.map(row => [row.id, row]))
    const rows = reconciledSessionOrder(sessionIds, sessionOrderByAccount[FLAT_SESSION_ORDER_KEY])
      .flatMap((id) => {
        const row = byId.get(id)
        return row === undefined ? [] : [row]
      })

    const drag = this.#drag
    this.#syncNativeDragAcceptance(drag !== null)

    const now = Date.now()

    this.#layout = { rows }
    const sessionRows = new Map()
    const vdom = (
      h('div', {class: clsx(css.treeBody, css.wide)},
        h('div', {class: clsx(css.list, css.flatList), role: 'tree', 'aria-label': t('section.sessions')},
          rows.length === 0 && (
            h('div', {class: css.empty ?? ''}, t('empty.none'))
          ),
          rows.map((node) => {
            const active = drag !== null
            const rowProps = {
              node,
              accountKey: FLAT_SESSION_ORDER_KEY,
              currentId: list.current,
              now,
              onOpen: open,
              onRename: onSessionRename,
              onFork: forkSession,
              onArchive: onSessionArchive,
              onDelete: onSessionDelete,
              flat: true,
              drag: {
                start: () => {
                  this.#dropCommitted = false
                  this.#drag = { accountKey: FLAT_SESSION_ORDER_KEY, sessionId: node.id, over: null }
                  this.#render()
                },
                active,
                marker: sessionRowMarker(drag, FLAT_SESSION_ORDER_KEY, node.id),
                hover: (half) => this.#hoverSessionRow(node.id, half),
                drop: (half) => {
                  if (this.#drag !== null) this.#commitDrag(this.#drag, { id: node.id, half })
                },
                end: (event) => {
                  const d = this.#drag
                  if (d?.over !== null && d?.over !== undefined && releasedInsideList(this, event)) this.#commitDrag(d, d.over)
                  else { this.#drag = null; this.#render() }
                  this.#dropCommitted = false
                },
              },
              t,
            }
            sessionRows.set(node.id, { accountKey: FLAT_SESSION_ORDER_KEY, props: rowProps })
            return h('div', { key: node.id, style: 'display:contents' },
              SessionNodeItem(this.#sessionNodeCache, node.id, rowProps),
            )
          }),
        ),
        h('span', {class: css.fade ?? ''}),
      )
    )
    pruneRowCache(this.#sessionNodeCache, rows.map(node => node.id))
    this.#sessionRows = sessionRows
    applyDiff(this, vdom)
  }
}

defineElement('freddie-flat-list', FreddieFlatList)

function FlatList(el, props) {
  const target = el ?? document.createElement('freddie-flat-list')
  target.setProps(props)
  return target
}

class FreddieSearchResults extends HTMLElement {
  #props = null

  setProps(props) {
    this.#props = props
    this.#render()
  }

  connectedCallback() {
    this.#render()
  }

  #render() {
    const props = this.#props
    if (props === null) return
    const { useSessions, open, workspaces, archivedSessionIds, query, remote, resultLimit, activeId, t } = props
    const list = useSessions(s => s)
    const currentRemote = remote.query === query
      ? remote
      : { query, status: 'loading', items: [], hasMore: false }
    const results = deriveSearchResults(list, workspaces, query, archivedSessionIds, currentRemote, resultLimit)
    const pending = currentRemote.status === 'loading'
    const failed = currentRemote.status === 'error'

    const vdom = (
      h('div', {class: clsx(css.treeBody, css.wide)},
        h('div', {class: css.list ?? ''},
          h('div', {id: SEARCH_RESULTS_ID, class: css.searchTree ?? '', role: 'tree', 'aria-label': t('search.results.aria')},
            results.items.map(result => (
              h(SearchResultItem, {
                key: result.id,
                result,
                currentId: list.current,
                active: result.id === activeId,
                onOpen: open,
                t,
              })
            )),
          ),
          pending && (
            h('div', {class: css.searchStatus ?? '', role: 'status'}, t('search.pending'))
          ),
          failed && (
            h('div', {class: css.searchWarning ?? '', role: 'status'},
              t('search.unavailable'),
            )
          ),
          !pending && results.items.length === 0 && (
            h('div', {class: css.empty ?? ''}, t('search.noMatches'))
          ),
          results.hasMore && (
            h('div', {class: css.searchStatus ?? ''},
              t('search.hasMore', { n: resultLimit }),
            )
          ),
        ),
        h('span', {class: css.fade ?? ''}),
      )
    )
    applyDiff(this, vdom)
  }
}

defineElement('freddie-search-results', FreddieSearchResults)

function SearchResults(props) {
  const el = document.createElement('freddie-search-results')
  el.setProps(props)
  return el
}

class FreddieWorkspaceBrowser extends HTMLElement {
  #props = null

  #promotedBlank = undefined

  #retainedAccountKeys = null

  #query = ''
  #searchExpanded = false
  #remoteSearch = { query: '', status: 'idle', items: [], hasMore: false }
  #searchResultIds = []
  #activeSearchResultId = null
  #searchRoot = null
  #searchInput = null
  #searchButton = null
  #removalFocus = null

  #wsPickerOpen = false
  #wsPlusEl = null
  #composing = false
  #wsPickFlow = null
  #tooltips = new Map()

  #searchOnExpand = false
  #expandFocusTimer = null
  #expandFocusArmedFor = null

  #outsideClickBound = false

  #sessionListEl = null
  #sessionListKind = null
  #onOutsideClick = null

  #searchQueryInFlight = null
  #searchAbort = null
  #searchDebounceTimer = null

  #renameTarget = null
  #renameDraft = ''
  #renaming = false
  #renameError = null

  #sessionRenameTarget = null
  #sessionRenameDraft = ''
  #sessionRenaming = false
  #sessionRenameError = null

  #deleteTarget = null
  #deleting = false

  #archivedOpen = false
  #archivedNodeCache = new Map()

  #renameModal = null
  #sessionRenameModal = null
  #deleteModal = null
  #deleteCommittedId = null
  #deleteError = null

  #renderedOnce = false
  #tabStops = new WeakMap()
  #tabStopObserver = null
  #tabStopSyncQueued = false

  setProps(props) {
    this.#props = props
    this.#render()
    this.#renderedOnce = true
  }

  connectedCallback() {
    if (this.#renderedOnce) this.#render()
    this.addEventListener('keydown', this.#onTreeKeyDown)
    this.addEventListener('focusin', this.#onTreeFocusIn)
    this.#tabStopObserver = new MutationObserver(() => { this.#queueTabStopSync() })
    this.#tabStopObserver.observe(this, { childList: true, subtree: true })
    this.#syncTabStops()
  }

  disconnectedCallback() {
    this.removeEventListener('keydown', this.#onTreeKeyDown)
    this.removeEventListener('focusin', this.#onTreeFocusIn)
    this.#tabStopObserver?.disconnect()
    this.#tabStopObserver = null
    this.#releaseRemovalFocus()
    this.#unbindOutsideClick()
    if (this.#expandFocusTimer !== null) { window.clearTimeout(this.#expandFocusTimer); this.#expandFocusTimer = null }
    if (this.#searchDebounceTimer !== null) { window.clearTimeout(this.#searchDebounceTimer); this.#searchDebounceTimer = null }
    this.#searchAbort?.abort()
    this.#searchAbort = null
  }

  #holdFocusThroughRemoval(sessionId) {
    this.#releaseRemovalFocus()
    const items = [...this.querySelectorAll('[role="treeitem"]')]
    const removed = items.find(item => item.dataset.sessionId === sessionId)
    if (removed === undefined) return
    const at = items.indexOf(removed)
    const neighbors = [...items.slice(at + 1), ...items.slice(0, at).reverse()]
    const observer = new MutationObserver(() => {
      if (removed.isConnected) return
      this.#releaseRemovalFocus()
      const focused = document.activeElement
      if (focused !== null && focused !== document.body) return
      neighbors.find(item => item.isConnected)?.focus()
    })
    observer.observe(this, { childList: true, subtree: true })
    this.#removalFocus = observer
  }

  #releaseRemovalFocus() {
    this.#removalFocus?.disconnect()
    this.#removalFocus = null
  }

  #treeItems(tree) {
    return [...tree.querySelectorAll('[role="treeitem"]:not(:disabled)')]
      .filter(item => item.closest('[role="tree"]') === tree)
  }

  #queueTabStopSync() {
    if (this.#tabStopSyncQueued) return
    this.#tabStopSyncQueued = true
    queueMicrotask(() => {
      this.#tabStopSyncQueued = false
      if (this.isConnected) this.#syncTabStops()
    })
  }

  #syncTabStops() {
    for (const tree of this.querySelectorAll('[role="tree"]')) {
      const items = this.#treeItems(tree)
      const remembered = this.#tabStops.get(tree)
      const stop = remembered !== undefined && items.includes(remembered)
        ? remembered
        : items.find(item => item.getAttribute('aria-selected') === 'true') ?? items[0]
      for (const item of items) {
        const tabIndex = item === stop ? '0' : '-1'
        if (item.getAttribute('tabindex') !== tabIndex) item.setAttribute('tabindex', tabIndex)
        for (const control of item.querySelectorAll('button, a[href], input, select, textarea')) {
          if (control.closest('[role="treeitem"]') !== item) continue
          if (control.getAttribute('tabindex') !== tabIndex) control.setAttribute('tabindex', tabIndex)
        }
      }
    }
  }

  #onTreeFocusIn = (event) => {
    if (!(event.target instanceof Element)) return
    const item = event.target.closest('[role="treeitem"]')
    const tree = item?.closest('[role="tree"]')
    if (item === null || item === undefined || tree === null || tree === undefined) return
    if (this.#tabStops.get(tree) === item) return
    this.#tabStops.set(tree, item)
    this.#syncTabStops()
  }

  #onTreeKeyDown = (event) => {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp' && event.key !== 'Home' && event.key !== 'End') return
    if (!(event.target instanceof Element) || event.target.getAttribute('role') !== 'treeitem') return
    const tree = event.target.closest('[role="tree"]')
    if (tree === null) return
    event.preventDefault()
    const items = this.#treeItems(tree)
    if (items.length === 0) return
    const current = items.indexOf(event.target)
    let next
    switch (event.key) {
      case 'Home': next = 0; break
      case 'End': next = items.length - 1; break
      default: {
        const delta = event.key === 'ArrowDown' ? 1 : -1
        next = current === -1
          ? (delta > 0 ? 0 : items.length - 1)
          : (current + delta + items.length) % items.length
      }
    }
    items[next].focus()
  }

  #moveSearchResult(delta) {
    const ids = this.#searchResultIds
    if (ids.length === 0) return false
    const current = this.#activeSearchResultId === null ? -1 : ids.indexOf(this.#activeSearchResultId)
    const next = current === -1
      ? (delta > 0 ? 0 : ids.length - 1)
      : (current + delta + ids.length) % ids.length
    this.#activeSearchResultId = ids[next]
    this.#render()
    return true
  }

  #openActiveSearchResult(open) {
    const id = this.#activeSearchResultId ?? this.#searchResultIds[0]
    if (id === undefined) return false
    open(id)
    return true
  }

  #unbindOutsideClick() {
    if (this.#onOutsideClick !== null) {
      document.removeEventListener('click', this.#onOutsideClick)
      this.#onOutsideClick = null
    }
    this.#outsideClickBound = false
  }

  #syncExpandFocus(wide) {
    const armed = wide && this.#searchOnExpand
    const wasArmed = this.#expandFocusArmedFor !== null
      && this.#expandFocusArmedFor.wide && this.#expandFocusArmedFor.searchOnExpand
    if (armed === wasArmed) return
    this.#expandFocusArmedFor = { wide, searchOnExpand: this.#searchOnExpand }
    if (this.#expandFocusTimer !== null) { window.clearTimeout(this.#expandFocusTimer); this.#expandFocusTimer = null }
    if (armed) {
      this.#expandFocusTimer = window.setTimeout(() => {
        this.#searchInput?.focus({ preventScroll: true })
        this.#searchOnExpand = false
        this.#expandFocusTimer = null
        this.#render()
      }, EXPAND_SLIDE_MS)
    }
  }

  #syncSearchExpandedFocus(wide, searchExpanded) {
    if (!wide || !searchExpanded || this.#searchOnExpand) return
    this.#searchInput?.focus({ preventScroll: true })
  }

  #syncOutsideClick(wide, searchExpanded, normalizedQuery) {
    const shouldBind = wide && searchExpanded && !this.#searchOnExpand
    if (!shouldBind) { this.#unbindOutsideClick(); return }
    if (this.#outsideClickBound) return
    this.#unbindOutsideClick()
    const onClick = (event) => {
      if (!(event.target instanceof Node) || this.#searchRoot?.contains(event.target) === true) return
      this.#searchInput?.blur()
      const currentQuery = sanitizeSearchQuery(this.#query).trim()
      if (currentQuery !== '') return
      this.#searchExpanded = false
      this.#render()
    }
    this.#onOutsideClick = onClick
    this.#outsideClickBound = true
    document.addEventListener('click', onClick)
    void normalizedQuery
  }

  #syncSearchRequest(normalizedQuery, searchSessions) {
    if (this.#searchQueryInFlight === normalizedQuery) return
    this.#searchQueryInFlight = normalizedQuery
    if (this.#searchDebounceTimer !== null) { window.clearTimeout(this.#searchDebounceTimer); this.#searchDebounceTimer = null }
    this.#searchAbort?.abort()
    this.#searchAbort = null
    if (normalizedQuery === '') {
      this.#remoteSearch = { query: '', status: 'idle', items: [], hasMore: false }
      return
    }
    this.#remoteSearch = { query: normalizedQuery, status: 'loading', items: [], hasMore: false }
    const controller = new AbortController()
    this.#searchAbort = controller
    this.#searchDebounceTimer = window.setTimeout(() => {
      this.#searchDebounceTimer = null
      const props = this.#props
      if (props === null) return
      searchSessions(normalizedQuery, controller.signal).then((result) => {
        if (controller.signal.aborted) return
        this.#remoteSearch = {
          query: normalizedQuery,
          status: 'ready',
          items: result.items,
          hasMore: result.hasMore,
        }
        this.#render()
      }).catch(() => {
        if (controller.signal.aborted) return
        this.#remoteSearch = { query: normalizedQuery, status: 'error', items: [], hasMore: false }
        this.#render()
      })
    }, SEARCH_DEBOUNCE_MS)
  }

  #onSessionRename = (sessionId, currentTitle) => {
    this.#sessionRenameTarget = { sessionId, currentTitle }
    this.#sessionRenameDraft = currentTitle
    this.#sessionRenameError = null
    this.#render()
  }

  #onSessionArchive = (sessionId) => {
    const props = this.#props
    if (props === null) return
    this.#holdFocusThroughRemoval(sessionId)
    props.archiveSession(sessionId).catch((reason) => {
      this.#releaseRemovalFocus()
      console.warn('session archive rejected:', reason)
    })
  }

  #onSessionUnarchive = (sessionId) => {
    const props = this.#props
    if (props === null) return
    props.unarchiveSession(sessionId).catch((reason) => {
      console.warn('session unarchive rejected:', reason)
    })
  }

  #onSessionDelete = (sessionId) => {
    const props = this.#props
    if (props === null) return
    const list = props.useSessions(state => state)
    const summary = list.byId[sessionId]
    this.#deleteTarget = {
      kind: 'session',
      sessionId,
      title: summary === undefined || summary.blank ? props.t('session.new') : summary.displayTitle,
      childCount: ownedSessionDescendants(list.byId, sessionId).length,
    }
    this.#deleteError = null
    this.#render()
  }

  #renderArchived({ list, archivedSessionIds, open, t }) {
    const rows = deriveArchived(list, archivedSessionIds)
    pruneRowCache(this.#archivedNodeCache, rows.map(node => node.id))
    if (rows.length === 0) return null
    const expanded = this.#archivedOpen
    const now = Date.now()
    return h('div', {class: css.archived ?? '', role: 'group', 'aria-label': t('archived.aria'), 'data-archived-sessions': ''},
      h('button', {
        type: 'button',
        class: css.archivedToggle ?? '',
        'aria-expanded': String(expanded),
        onclick: () => { this.#archivedOpen = !this.#archivedOpen; this.#render() },
      },
        h('span', {class: clsx(css.archivedChevron, expanded && css.archivedChevronOpen)}, h(IconTriangleRightFill14, {size: 10})),
        t('archived.toggle', { n: rows.length }),
      ),
      expanded && h('div', {class: css.archivedList ?? '', role: 'tree'},
        rows.map(node => h('div', {key: node.id, style: 'display:contents'},
          SessionNodeItem(this.#archivedNodeCache, node.id, {
            node,
            accountKey: 'archived',
            currentId: list.current,
            now,
            onOpen: open,
            onUnarchive: this.#onSessionUnarchive,
            onDelete: this.#onSessionDelete,
            archived: true,
            t,
          }),
        )),
      ),
    )
  }

  #closeRename() {
    if (this.#renaming) return
    this.#renameTarget = null
    this.#renameError = null
    this.#render()
  }

  #confirmRename() {
    const props = this.#props
    const renameTarget = this.#renameTarget
    if (props === null || renameTarget === null) return
    const renameTrimmed = this.#renameDraft.trim()
    const workspaces = props.useWorkspaces(state => state.items)
    const renameDuplicate = renameTrimmed !== '' && renameTrimmed !== renameTarget.currentTitle
      && workspaces.some(w => w.title === renameTrimmed)
    const renameBlocked = this.#renaming || renameTrimmed === ''
      || renameTrimmed === renameTarget.currentTitle || renameDuplicate
    if (renameBlocked) return
    this.#renaming = true
    this.#renameError = null
    this.#render()
    props.renameWorkspace(renameTarget.workspaceId, renameTrimmed).then(() => {
      this.#renaming = false
      this.#renameTarget = null
      this.#render()
    }).catch((reason) => {
      this.#renaming = false
      this.#renameError = reason instanceof Error ? reason.message : String(reason)
      this.#render()
    })
  }

  #closeSessionRename() {
    if (this.#sessionRenaming) return
    this.#sessionRenameTarget = null
    this.#sessionRenameError = null
    this.#render()
  }

  #confirmSessionRename() {
    const props = this.#props
    const sessionRenameTarget = this.#sessionRenameTarget
    if (props === null || sessionRenameTarget === null) return
    const sessionRenameTrimmed = this.#sessionRenameDraft.trim()
    const sessionRenameBlocked = this.#sessionRenaming || sessionRenameTrimmed === ''
    if (sessionRenameBlocked) return
    this.#sessionRenaming = true
    this.#sessionRenameError = null
    this.#render()
    props.renameSession(sessionRenameTarget.sessionId, sessionRenameTrimmed).then(() => {
      this.#sessionRenaming = false
      this.#sessionRenameTarget = null
      this.#render()
    }).catch((reason) => {
      this.#sessionRenaming = false
      this.#sessionRenameError = reason instanceof Error ? reason.message : String(reason)
      this.#render()
    })
  }

  #closeDelete() {
    if (this.#deleting) return
    this.#deleteTarget = null
    this.#deleteError = null
    this.#render()
  }

  #confirmDelete() {
    const props = this.#props
    const deleteTarget = this.#deleteTarget
    if (props === null || this.#deleting || deleteTarget === null) return
    this.#deleting = true
    this.#deleteCommittedId = null
    this.#deleteError = null
    this.#render()
    if (deleteTarget.kind === 'session') this.#holdFocusThroughRemoval(deleteTarget.sessionId)
    const settled = deleteTarget.kind === 'session'
      ? props.deleteSession(deleteTarget.sessionId).then(() => {
        this.#deleting = false
        this.#deleteTarget = null
        this.#render()
      })
      : props.deleteWorkspace(deleteTarget.workspaceId).then(() => {
        this.#deleteCommittedId = deleteTarget.workspaceId
        this.#render()
      })
    settled.catch((reason) => {
      this.#releaseRemovalFocus()
      this.#deleting = false
      this.#deleteError = reason?.code === 'session-running'
        ? props.t('delete.session.running')
        : reason instanceof Error ? reason.message : String(reason)
      this.#render()
    })
  }

  #tooltip(key, props, ...children) {
    const el = renderTooltip(this.#tooltips.get(key) ?? null, { ...props, children })
    this.#tooltips.set(key, el)
    return el
  }

  #renderSessionList({
    groupBy, useSessions, open, forkSession, archivedSessionIds, orderBy,
    sessionOrderByAccount, sessionUpdatedAtByAccount, actions, workspaces,
    groupExpansion, startSession, insertWorkspaceBefore, insertSessionBefore, home, t,
  }) {
    if (this.#sessionListKind !== groupBy) {
      this.#sessionListEl = null
      this.#sessionListKind = groupBy
    }
    if (groupBy === 'flat') {
      this.#sessionListEl = FlatList(this.#sessionListEl, {
        useSessions, open, forkSession,
        onSessionRename: this.#onSessionRename, onSessionArchive: this.#onSessionArchive,
        onSessionDelete: this.#onSessionDelete,
        archivedSessionIds,
        orderBy,
        sessionOrderByAccount,
        sessionUpdatedAtByAccount,
        syncSessionOrderAccount: actions.syncSessionOrderAccount,
        setSessionOrder: actions.setSessionOrder,
        t,
      })
      return this.#sessionListEl
    }
    this.#sessionListEl = SessionTree(this.#sessionListEl, {
      useSessions,
      onSessionRename: this.#onSessionRename,
      onSessionArchive: this.#onSessionArchive,
      onSessionDelete: this.#onSessionDelete,
      forkSession,
      workspaces,
      groupExpansion,
      setGroupExpanded: actions.setGroupExpanded,
      sessionOrderByAccount,
      sessionUpdatedAtByAccount,
      syncSessionOrderAccount: actions.syncSessionOrderAccount,
      setSessionOrder: actions.setSessionOrder,
      archivedSessionIds,
      startSession,
      open,
      insertWorkspaceBefore,
      insertSessionBefore,
      orderBy,
      home,
      t,
      onRenameRequest: (workspaceId, currentTitle) => {
        this.#renameTarget = { workspaceId, currentTitle }
        this.#renameDraft = currentTitle
        this.#renameError = null
        this.#render()
      },
      onDeleteRequest: (workspaceId, title) => {
        this.#deleteTarget = { kind: 'workspace', workspaceId, title }
        this.#deleteError = null
        this.#render()
      },
    })
    return this.#sessionListEl
  }

  #render() {
    const props = this.#props
    if (props === null) return
    const {
      wide,
      expandSidebar,
      useSessions,
      useWorkspaces,
      useStore,
      actions,
      startSession,
      open,
      forkSession,
      insertWorkspaceBefore,
      insertSessionBefore,
      createWorkspace,
      searchSessions,
      searchResultLimit,
      useDirectoryFlow,
      useHostDescription,
      renderSlot,
      t,
    } = props

    const home = useHostDescription(description => description?.home)
    const workspaces = useWorkspaces(state => state.items)
    const workspacePhase = useWorkspaces(state => state.phase)
    const archivedSessionIds = useWorkspaces(state => state.archivedSessionIds)
    const directoryFlowAvailable = useDirectoryFlow(occupied => occupied)
    const groupBy = useStore(s => s.groupBy)
    const orderBy = useStore(s => s.orderBy)
    const groupExpansion = useStore(s => s.groupExpansion)
    const sessionOrderByAccount = useStore(s => s.sessionOrderByAccount)
    const sessionUpdatedAtByAccount = useStore(s => s.sessionUpdatedAtByAccount)
    const currentBlankSessionId = useSessions((state) => {
      const current = state.current
      return current !== undefined && state.byId[current]?.blank === true ? current : undefined
    })
    const currentBlankAccount = currentBlankSessionId === undefined
      ? undefined
      : (workspaces.find(workspace => workspace.sessionIds.includes(currentBlankSessionId))
        ?.workspaceId) ?? UNGROUPED_KEY

    if (currentBlankSessionId === undefined || currentBlankAccount === undefined) {
      this.#promotedBlank = undefined
    } else if (this.#promotedBlank === undefined
      || this.#promotedBlank.sessionId !== currentBlankSessionId
      || this.#promotedBlank.accountKey !== currentBlankAccount) {
      this.#promotedBlank = { sessionId: currentBlankSessionId, accountKey: currentBlankAccount }
      for (const accountKey of new Set([currentBlankAccount, FLAT_SESSION_ORDER_KEY])) {
        const previous = sessionOrderByAccount[accountKey] ?? []
        actions.setSessionOrder(accountKey, [
          currentBlankSessionId,
          ...previous.filter(id => id !== currentBlankSessionId),
        ])
      }
    }

    if (workspacePhase === 'ready') {
      const accountKeys = [
        UNGROUPED_KEY,
        FLAT_SESSION_ORDER_KEY,
        ...workspaces.map(workspace => workspace.workspaceId),
      ]
      const accountKeysSignature = accountKeys.join('\0')
      if (this.#retainedAccountKeys !== accountKeysSignature) {
        this.#retainedAccountKeys = accountKeysSignature
        actions.retainAccountKeys(accountKeys)
      }
    }

    const query = this.#query
    const searchExpanded = this.#searchExpanded
    const normalizedQuery = sanitizeSearchQuery(query).trim()
    const remoteSearch = this.#remoteSearch
    const wsPickerOpen = this.#wsPickerOpen
    const searchRemote = remoteSearch.query === normalizedQuery
      ? remoteSearch
      : { query: normalizedQuery, status: 'loading', items: [], hasMore: false }
    const searchResults = normalizedQuery === ''
      ? { items: [], hasMore: false }
      : deriveSearchResults(useSessions(state => state), workspaces, normalizedQuery, archivedSessionIds, searchRemote, searchResultLimit)
    const searchResultIds = searchResults.items.map(result => result.id)
    this.#searchResultIds = searchResultIds
    if (this.#activeSearchResultId !== null && !searchResultIds.includes(this.#activeSearchResultId)) {
      this.#activeSearchResultId = null
    }

    this.#syncExpandFocus(wide)
    this.#syncSearchExpandedFocus(wide, searchExpanded)
    this.#syncOutsideClick(wide, searchExpanded, normalizedQuery)
    this.#syncSearchRequest(normalizedQuery, searchSessions)

    const renameTarget = this.#renameTarget
    const renameDraft = this.#renameDraft
    const renaming = this.#renaming
    const renameError = this.#renameError
    const renameTrimmed = renameDraft.trim()
    const renameDuplicate = renameTarget !== null && renameTrimmed !== '' && renameTrimmed !== renameTarget.currentTitle
      && workspaces.some(w => w.title === renameTrimmed)
    const renameBlocked = renaming || renameTrimmed === ''
      || renameTarget === null || renameTrimmed === renameTarget.currentTitle || renameDuplicate

    const sessionRenameTarget = this.#sessionRenameTarget
    const sessionRenameDraft = this.#sessionRenameDraft
    const sessionRenaming = this.#sessionRenaming
    const sessionRenameError = this.#sessionRenameError
    const sessionRenameTrimmed = sessionRenameDraft.trim()
    const sessionRenameBlocked = sessionRenaming || sessionRenameTrimmed === '' || sessionRenameTarget === null

    const deleteCommittedId = this.#deleteCommittedId
    if (deleteCommittedId !== null && !workspaces.some(workspace => workspace.workspaceId === deleteCommittedId)) {
      this.#deleting = false
      this.#deleteCommittedId = null
      this.#deleteTarget = null
    }
    const deleteTarget = this.#deleteTarget
    const deleting = this.#deleting
    const deleteError = this.#deleteError

    const vdom = (
      h('div', {class: clsx(css.root, !wide && css.rail)},
        h('div', {class: css.sectionHeader ?? ''},
          wide && (
            h('span', {class: clsx(css.sectionLabel, css.wide, searchExpanded && css.sectionLabelHidden)},
              groupBy === 'flat' ? t('section.sessions') : t('section.workspaces'),
            )
          ),
          wide && (
            h('div', {class: clsx(css.searchSlot, searchExpanded && css.searchSlotExpanded)},
              h('div', {
                ref: (el) => { this.#searchRoot = el },
                class: clsx(css.search, searchExpanded && css.searchExpanded),
                onclick: () => {
                  this.#wsPickerOpen = false
                  this.#searchExpanded = true
                  this.#render()
                  this.#searchInput?.focus()
                },
              },
                this.#tooltip('wideSearch', {label: t('search'), side: 'bottom', delayMs: 500, disabled: searchExpanded},
                  h('button', {
                    ref: (el) => { this.#searchButton = el },
                    type: 'button',
                    class: css.searchButton ?? '',
                    'aria-label': t('search.sessions.aria'),
                    'aria-expanded': String(searchExpanded),
                    onclick: () => {
                      this.#wsPickerOpen = false
                      this.#searchExpanded = true
                      this.#render()
                    },
                  },
                    h(IconSearchOutline16, {size: searchExpanded ? 11 : 14}),
                  ),
                ),
                h('input', {
                  ref: (el) => { this.#searchInput = el },
                  class: css.searchInput ?? '',
                  type: 'text',
                  name: 'workspace-search',
                  placeholder: t('search.placeholder'),
                  'aria-label': t('search.sessions.aria'),
                  'aria-autocomplete': 'list',
                  'aria-controls': normalizedQuery === '' ? null : SEARCH_RESULTS_ID,
                  'aria-activedescendant': this.#activeSearchResultId === null ? null : searchResultElementId(this.#activeSearchResultId),
                  maxLength: String(SEARCH_QUERY_MAX_CODE_UNITS),
                  value: query,
                  tabIndex: String(searchExpanded ? 0 : -1),
                  oninput: (e) => {
                    this.#query = sanitizeSearchQuery((e.target).value)
                    this.#activeSearchResultId = null
                    this.#render()
                  },
                  onkeydown: (e) => {
                    switch (e.key) {
                      case 'ArrowDown':
                        if (this.#moveSearchResult(1)) e.preventDefault()
                        return
                      case 'ArrowUp':
                        if (this.#moveSearchResult(-1)) e.preventDefault()
                        return
                      case 'Enter':
                        if (this.#openActiveSearchResult(open)) e.preventDefault()
                        return
                      case 'Escape':
                        this.#query = ''
                        this.#activeSearchResultId = null
                        this.#searchExpanded = false
                        this.#render()
                        this.#searchButton?.focus({ preventScroll: true })
                        return
                      default:
                        return
                    }
                  },
                }),
                searchExpanded && (
                  h('button', {
                    type: 'button',
                    class: css.clearButton ?? '',
                    'aria-label': t('search.clear'),
                    onclick: (e) => {
                      e.stopPropagation()
                      this.#query = ''
                      this.#searchExpanded = false
                      this.#render()
                      this.#searchButton?.focus({ preventScroll: true })
                    },
                  },
                    h(IconCloseFill14),
                  )
                ),
              ),
            )
          ),
          h('div', {class: clsx(css.headerActions, wide && searchExpanded && css.headerActionsHidden)},
            wide && ViewOptionsMenu({
              groupBy,
              orderBy,
              onGroupPick: (mode) => { actions.setGroupBy(mode) },
              onOrderPick: (mode) => { actions.setOrderBy(mode) },
              t,
            }),
            directoryFlowAvailable && (
              this.#tooltip('workspaceAdd', {label: t('workspace.add'), side: 'bottom', delayMs: 500},
                h('button', {
                  ref: (el) => { this.#wsPlusEl = el },
                  type: 'button',
                  class: css.iconButton ?? '',
                  'aria-label': t('workspace.add'),
                  onclick: () => {
                    this.#wsPickerOpen = !this.#wsPickerOpen
                    this.#render()
                  },
                },
                  h(IconProjectAddOutline16, {size: wide ? 16 : 18}),
                ),
              )
            ),
          ),
          (this.#wsPickFlow = renderWorkspacePickFlow(this.#wsPickFlow, {
            t,
            open: wsPickerOpen,
            anchorRef: { current: this.#wsPlusEl },
            useWorkspaces,
            createWorkspace,
            useDirectoryFlow,
            renderDirectoryFlow: owner => renderSlot('sidebar.workspaces.directoryFlow', owner),
            addOnly: true,
            side: 'right',
            onPick: (workspaceId) => {
              this.#wsPickerOpen = false
              this.#render()
              startSession(workspaceId)
            },
            onClose: () => { this.#wsPickerOpen = false; this.#render() },
          })),
        ),

        !wide && h('div', {class: css.search ?? ''},
          this.#tooltip('railSearch', {label: t('search')},
            h('button', {
              type: 'button',
              class: css.searchButton ?? '',
              'aria-label': t('search.sessions.aria'),
              onclick: () => {
                this.#searchExpanded = true
                this.#searchOnExpand = true
                this.#render()
                expandSidebar()
              },
            },
              h(IconSearchOutline16, {size: 18}),
            ),
          ),
        ),

        h('div', {class: css.listArea ?? ''},
          wide && (normalizedQuery !== ''
            ? SearchResults({
              useSessions,
              open,
              workspaces,
              archivedSessionIds,
              query: normalizedQuery,
              remote: remoteSearch,
              resultLimit: searchResultLimit,
              activeId: this.#activeSearchResultId,
              t,
            })
            : this.#renderSessionList({
              groupBy, useSessions, open, forkSession, archivedSessionIds, orderBy,
              sessionOrderByAccount, sessionUpdatedAtByAccount, actions, workspaces,
              groupExpansion, startSession, insertWorkspaceBefore, insertSessionBefore, home, t,
            })),
          wide && normalizedQuery === '' && this.#renderArchived({
            list: useSessions(state => state), archivedSessionIds, open, t,
          }),
        ),
      )
    )
    applyDiff(this, vdom)

    this.#renameModal = renderModal(this.#renameModal, {
      open: renameTarget !== null,
      onClose: () => { this.#closeRename() },
      closeLabel: t('close'),
      title: t('rename.workspace.title'),
      footer: [
        h(Button, {variant: 'outline', disabled: renaming, onclick: () => { this.#closeRename() }}, t('cancel')),
        h(Button, {variant: 'primary', disabled: renameBlocked, onclick: () => { this.#confirmRename() }}, t('rename')),
      ],
      children: [
        h('input', {
          class: css.renameInput ?? '',
          value: renameDraft,
          'aria-label': t('field.workspaceName'),
          autofocus: true,
          disabled: renaming,
          onfocus: (e) => { (e.target).select() },
          oninput: (e) => {
            this.#renameDraft = (e.target).value
            this.#renameError = null
            this.#render()
          },
          oncompositionstart: () => { this.#composing = true },
          oncompositionend: () => { this.#composing = false },
          onkeydown: (e) => {
            if (e.key === 'Enter' && !this.#composing) {
              e.preventDefault()
              this.#confirmRename()
            }
          },
        }),
        ...(renameDuplicate
          ? [h('div', {class: css.renameError ?? '', role: 'alert'}, t('conflict.named', { name: renameTrimmed }))]
          : []),
        ...(renameError !== null
          ? [h('div', {class: css.renameError ?? '', role: 'alert'}, renameError)]
          : []),
      ],
    })

    this.#sessionRenameModal = renderModal(this.#sessionRenameModal, {
      open: sessionRenameTarget !== null,
      onClose: () => { this.#closeSessionRename() },
      closeLabel: t('close'),
      title: t('rename.session.title'),
      footer: [
        h(Button, {variant: 'outline', disabled: sessionRenaming, onclick: () => { this.#closeSessionRename() }}, t('cancel')),
        h(Button, {variant: 'primary', disabled: sessionRenameBlocked, onclick: () => { this.#confirmSessionRename() }}, t('rename')),
      ],
      children: [
        h('input', {
          class: css.renameInput ?? '',
          value: sessionRenameDraft,
          'aria-label': t('field.sessionName'),
          autofocus: true,
          disabled: sessionRenaming,
          onfocus: (e) => { (e.target).select() },
          oninput: (e) => {
            this.#sessionRenameDraft = (e.target).value
            this.#sessionRenameError = null
            this.#render()
          },
          oncompositionstart: () => { this.#composing = true },
          oncompositionend: () => { this.#composing = false },
          onkeydown: (e) => {
            if (e.key === 'Enter' && !this.#composing) {
              e.preventDefault()
              this.#confirmSessionRename()
            }
          },
        }),
        ...(sessionRenameError !== null
          ? [h('div', {class: css.renameError ?? '', role: 'alert'}, sessionRenameError)]
          : []),
      ],
    })

    this.#deleteModal = renderConfirmModal(this.#deleteModal, {
      open: deleteTarget !== null,
      onClose: () => { this.#closeDelete() },
      onConfirm: () => { this.#confirmDelete() },
      closeLabel: t('close'),
      title: deleteTarget?.kind === 'session' ? t('delete.session') : t('delete.workspace'),
      ...(deleteTarget === null ? {} : { description: deleteDescription(deleteTarget, t) }),
      cancelLabel: t('cancel'),
      confirmLabel: deleteTarget?.kind === 'session' ? t('delete.session') : t('delete.workspace'),
      pending: deleting,
      pendingLabel: deleteTarget?.kind === 'session' ? t('delete.session.pending') : t('delete.pending'),
      error: deleteError,
    })
  }
}

defineElement('freddie-workspace-browser', FreddieWorkspaceBrowser)

export function WorkspaceBrowser(props) {
  const el = document.createElement('freddie-workspace-browser')
  el.setProps(props)
  return el
}
