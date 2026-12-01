import { Service } from '@freddie/cordis'
import { randomUUID } from '@freddie/freddie-crypto'
import { TerminalView, createViewStore } from './model.js'
import { preferredShell, rememberShell } from './shell-preference.js'
import { TerminalCloseRequests } from './close-requests.js'

export { TerminalView, TerminalViewError, createViewStore } from './model.js'
export { preferredShell, rememberShell } from './shell-preference.js'
export { TerminalCloseRequests } from './close-requests.js'

class ClientTerminals extends Service {
  closeFailures = createViewStore(Object.freeze([]))
  requests = new TerminalCloseRequests()
  closing = new Map()
  closed = new Set()
  bindings = new Map()
  disposed = false
  views = new Map()

  constructor(ctx, remote) {
    super(ctx, 'webTerminals')
    this.remote = remote
    this.closed = new Set(this.requests.pending().map(request => request.id))
    ctx.effect(() => async () => {
      this.disposed = true
      const detaching = [...this.views.values()].flatMap(views => [...views.values()].map(view => view.dispose()))
      this.views.clear()
      this.bindings.clear()
      await Promise.all([...detaching, ...this.closing.values()])
    }, 'terminal-controller.client.views')
    for (const request of this.requests.pending()) this.cleanup(request)
  }

  view(sessionId, key, contentId, terminalId, shellPath) {
    let views = this.views.get(sessionId)
    if (views === undefined) {
      views = new Map()
      this.views.set(sessionId, views)
    }
    let view = views.get(key)
    if (view === undefined) {
      const saved = terminalId ?? this.binding(sessionId, contentId)
      const id = saved ?? randomUUID()
      this.bindings.set(`${sessionId}\0${contentId}`, id)
      view = new TerminalView(sessionId, this.remote, this.ctx.remote, id, saved === undefined, shellPath)
      views.set(key, view)
      void view.refresh()
    }
    return view
  }

  async launchShells(sessionId, signal) {
    const result = await this.remote.shells(sessionId, signal)
    if (!result.ok) throw new Error(result.error.message)
    const previous = preferredShell()
    return {
      shells: result.value,
      selectedShell: result.value.find(shell => shell.path === previous)?.path ?? result.value[0]?.path,
    }
  }

  selectShell(path) {
    rememberShell(path)
  }

  close(sessionId, key, contentId, terminalId) {
    const views = this.views.get(sessionId)
    const view = views?.get(key)
    const id = view?.id ?? terminalId ?? this.binding(sessionId, contentId)
    if (id === undefined) return
    const request = { sessionId, id, title: view?.state.getSnapshot().title ?? key }
    this.closed.add(id)
    this.requests.save(request)
    this.bindings.delete(`${sessionId}\0${contentId}`)
    views?.delete(key)
    if (views?.size === 0) this.views.delete(sessionId)
    this.cleanup(request, view)
  }

  async recover(sessionId) {
    const result = await this.remote.list(sessionId)
    if (!result.ok) throw new Error(result.error.message)
    const held = new Set([...(this.views.get(sessionId)?.values() ?? [])].map(view => view.id))
    const closing = new Set(this.requests.pending().map(request => request.id))
    return result.value.filter(info => !held.has(info.id) && !closing.has(info.id) && !this.closed.has(info.id))
  }

  retryClose(id) {
    const record = this.requests.pending().find(item => item.id === id)
    if (record !== undefined) this.cleanup(record)
  }

  binding(sessionId, contentId) {
    return this.bindings.get(`${sessionId}\0${contentId}`)
  }

  cleanup(record, view) {
    if (this.closing.has(record.id) || this.disposed) return
    this.closeFailures.set(this.closeFailures.getSnapshot().filter(failure => failure.id !== record.id))
    const pending = (async () => {
      if (view !== undefined) {
        await view.close()
      } else {
        const result = await this.remote.close(record.sessionId, record.id)
        if (!result.ok) throw new Error(result.error.message)
      }
      this.requests.remove(record.id)
    })().catch((error) => {
      if (error?.code === 'session/not-found') {
        this.requests.remove(record.id)
        return
      }
      if (!this.disposed) {
        this.closeFailures.set([...this.closeFailures.getSnapshot(), {
          id: record.id,
          title: record.title,
          message: error instanceof Error ? error.message : String(error),
        }])
      }
    }).then(async () => {
      await view?.dispose()
      this.closing.delete(record.id)
    })
    this.closing.set(record.id, pending)
  }
}

export const name = 'webTerminals'

import TYPERT_REMOTE from '../typert.remote-client.js'

export const inject = ['remote']

export async function apply(ctx) {
  let unmount
  try {
    unmount = await ctx.remote.$mount(TYPERT_REMOTE)
  } catch (error) {
    console.error('terminal-controller client: the terminal remote contribution failed to mount', error)
    return
  }
  ctx.effect(() => unmount, 'terminal-controller.client.remote')
  new ClientTerminals(ctx, ctx.remote.terminal)
}

export default ClientTerminals
