import { opendir, stat } from '@freddie/freddie-runtime/fs-promises'
import { cpus, freemem, loadavg, totalmem } from '@freddie/freddie-runtime/os'
import { join, resolve } from '@freddie/freddie-runtime/path'
import { randomUUID } from '@freddie/freddie-runtime/crypto'
import { Service } from '@freddie/cordis'
import { foldConsumedWork } from '@freddie/freddie-agent'
import { createUserMessage } from '@freddie/freddie-llm'
import { SessionId } from '@freddie/freddie-session'
import { PEER_NAME } from 'gm-lib'
import { exitCodeOf, journalOf, reasonOf, replyOf } from './peer-log.js'
import { SUPERAGENT_PEER_EVENT, SUPERAGENT_PEER_VERSION, superagentPeerProjection } from './projection.js'

export { SUPERAGENT_PEER_EVENT, SUPERAGENT_PEER_VERSION } from './projection.js'

const NEVER_ABORTED = new AbortController().signal

export class SuperagentError extends Error {
  constructor(message, code) {
    super(message)
    this.name = 'SuperagentError'
    this.code = code
  }
}

async function statOrUndefined(path) {
  try {
    return await stat(path)
  } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return undefined
    throw error
  }
}

async function isDirectory(path) {
  return (await statOrUndefined(path))?.isDirectory() === true
}

async function projectFolders(root) {
  const found = []
  const dir = await opendir(root)
  try {
    for (let entry = await dir.read(); entry !== null; entry = await dir.read()) {
      if (!entry.isDirectory()) continue
      const folder = join(root, entry.name)
      if (await isDirectory(join(folder, '.git')) || await statOrUndefined(join(folder, 'AGENTS.md')) !== undefined) found.push(folder)
    }
  } finally {
    await dir.close()
  }
  return found
}

export default class Superagent extends Service {
  static inject = ['agents', 'sessions', 'apiProxy', 'workspaceRegistry']

  roots = new Map()

  constructor(ctx) {
    super(ctx, 'superagent')
    ctx.inject(['sessionProjections'], (projectionCtx) => {
      projectionCtx.sessionProjections.register(superagentPeerProjection)
    })
    ctx.on('session/deleted', (sessionId) => {
      this.roots.delete(sessionId)
      for (const peers of this.roots.values()) {
        for (const [name, peer] of peers) if (peer.session === sessionId) peers.delete(name)
      }
    })
  }

  backendFor(root, signal) {
    return {
      list: () => this.list(root),
      start: (name, dir) => this.start(root, name, dir),
      cycle: () => this.cycle(root),
      stop: name => this.stop(root, name),
      status: name => this.status(root, name),
      instruct: (name, prompt) => this.instruct(root, name, prompt, signal),
      journal: (name, count) => this.journal(root, name, count),
    }
  }

  async peersOf(root) {
    const known = this.roots.get(root.id)
    if (known !== undefined) return known
    const peers = new Map()
    const adopt = (session) => {
      if (session.header.parentSession !== root.id) return
      const event = session.events.find(candidate => candidate.type === SUPERAGENT_PEER_EVENT)
      if (event !== undefined) peers.set(event.data.name, { name: event.data.name, dir: event.data.dir, session: session.id })
    }
    for (const session of this.ctx.sessions.list()) adopt(session)
    const persistence = this.ctx.get('sessionPersistence')
    if (persistence !== undefined) {
      for (const header of await persistence.list()) {
        if (header.parentSession !== root.id || this.ctx.sessions.get(header.id) !== undefined) continue
        adopt({ id: header.id, header, events: (await persistence.inspect(header.id)).events })
      }
    }
    this.roots.set(root.id, peers)
    return peers
  }

  async peerOf(root, name) {
    const peer = (await this.peersOf(root)).get(name)
    if (peer === undefined) throw new SuperagentError(`no peer named ${name}`, 'NO_PEER')
    return peer
  }

  async agentOf(root, peer) {
    const live = this.ctx.agents.get(peer.session)
    if (live !== undefined) return live
    const persistence = this.ctx.get('sessionPersistence')
    const saved = persistence !== undefined && (await persistence.list()).some(header => header.id === peer.session)
    if (!saved) throw new SuperagentError(`saved session ${peer.session} of ${peer.name} is missing; refusing a fresh start`, 'SESSION_MISSING')
    return this.ctx.apiProxy.openSession({ sessionId: SessionId(peer.session), dir: peer.dir, parentSession: root.id })
  }

  eventsOf(peer) {
    const attached = this.ctx.sessions.get(peer.session)
    if (attached !== undefined) return Promise.resolve(attached.events)
    return this.ctx.get('sessionPersistence').inspect(peer.session).then(inspected => inspected.events)
  }

  async start(root, name, dir) {
    if (!PEER_NAME.test(name)) throw new SuperagentError(`peer name must be lowercase letters, digits and dashes: ${name}`, 'BAD_NAME')
    const folder = resolve(root.session.header.cwd, dir)
    if (!await isDirectory(folder)) throw new SuperagentError(`not a directory: ${folder}`, 'NO_DIR')
    const peers = await this.peersOf(root)
    if (peers.has(name)) throw new SuperagentError(`peer ${name} already exists`, 'EXISTS')
    const occupant = [...peers.values()].find(peer => resolve(peer.dir) === folder)
    if (occupant !== undefined) throw new SuperagentError(`peer ${occupant.name} already works in ${folder}; instruct it instead of starting another`, 'DIR_IN_USE')
    const session = SessionId(`peer-${name}-${randomUUID().slice(0, 8)}`)
    const agent = await this.ctx.apiProxy.openSession({
      sessionId: session,
      dir: folder,
      parentSession: root.id,
      agentOptions: { provider: root.options.provider, model: root.options.model },
    })
    agent.session.append(SUPERAGENT_PEER_EVENT, { version: SUPERAGENT_PEER_VERSION, root: root.id, name, dir: agent.session.header.cwd }, { ignorable: true })
    this.ctx.get('sessionTitle')?.rename(agent.session, name)
    const peer = { name, dir: agent.session.header.cwd, session }
    peers.set(name, peer)
    return { name, dir: peer.dir, session }
  }

  async instruct(root, name, prompt, signal) {
    if (typeof prompt !== 'string' || prompt.trim() === '') throw new SuperagentError('a prompt is required', 'NO_PROMPT')
    const peer = await this.peerOf(root, name)
    const agent = await this.agentOf(root, peer)
    if (agent.status === 'running') throw new SuperagentError(`peer ${name} is busy; send at its turn end`, 'BUSY')
    const boundary = agent.session.events.length
    const stop = () => { agent.cancel({ kind: 'parent' }) }
    signal.addEventListener('abort', stop, { once: true })
    try {
      agent.followup(createUserMessage({
        content: [{ type: 'text', text: prompt }],
        source: { kind: 'coordinator', form: 'relay', senderSessionId: root.id },
      }))
      await agent.whenIdle()
    } finally {
      signal.removeEventListener('abort', stop)
    }
    const own = agent.session.events.slice(boundary)
    const end = foldConsumedWork(own).end
    return { name, exitCode: exitCodeOf(end), text: replyOf(own), stderr: reasonOf(end) }
  }

  async stop(root, name) {
    const peer = await this.peerOf(root, name)
    const agent = this.ctx.agents.get(peer.session)
    const running = agent !== undefined && agent.status === 'running'
    if (running) agent.cancel({ kind: 'parent' })
    return { name, stopped: running }
  }

  async statusOf(root, peer) {
    const agent = this.ctx.agents.get(peer.session)
    const turns = journalOf(await this.eventsOf(peer), root.id).filter(entry => entry.kind === 'turn')
    const last = turns.at(-1)
    const children = await this.ctx.get('subagents')?.listChildren(peer.session, NEVER_ABORTED) ?? []
    return {
      name: peer.name,
      dir: peer.dir,
      session: peer.session,
      sessionSaved: true,
      busy: agent !== undefined && agent.status === 'running',
      turns: turns.length,
      ...last === undefined ? {} : { lastTurn: { at: last.at, exitCode: last.exitCode } },
      subagents: {
        open: children.filter(child => child.kind === 'child' && !child.retired).length,
        running: children.filter(child => child.kind === 'child' && child.activity === 'running').length,
        closed: children.filter(child => child.kind === 'child' && child.retired).length,
      },
    }
  }

  async status(root, name) {
    const peers = await this.peersOf(root)
    const selected = name === undefined ? [...peers.values()] : [await this.peerOf(root, name)]
    return { peers: await Promise.all(selected.map(peer => this.statusOf(root, peer))) }
  }

  async journal(root, name, count = 10) {
    const peer = await this.peerOf(root, name)
    return { name, entries: journalOf(await this.eventsOf(peer), root.id).slice(-count) }
  }

  async list(root) {
    const cwd = root.session.header.cwd
    const known = this.ctx.workspaceRegistry.list().map(workspace => workspace.path).filter(path => path !== cwd)
    const beside = await projectFolders(cwd)
    return { peers: [...(await this.peersOf(root)).keys()], projects: [...new Set([...known, ...beside])] }
  }

  async cycle(root) {
    return {
      peers: (await this.status(root)).peers,
      host: { freeMb: Math.round(freemem() / 2 ** 20), totalMb: Math.round(totalmem() / 2 ** 20), load1: Number(loadavg()[0].toFixed(2)), cpus: cpus().length },
    }
  }
}
