import { mkdir, opendir, readFile, stat, statfs } from '@freddie/freddie-runtime/fs-promises'
import { cpus, freemem, homedir, loadavg, totalmem } from '@freddie/freddie-runtime/os'
import { basename, dirname, join, relative, resolve, sep } from '@freddie/freddie-runtime/path'
import { randomUUID } from '@freddie/freddie-runtime/crypto'
import { Service } from '@freddie/cordis'
import { foldConsumedWork } from '@freddie/freddie-agent'
import { enterConversation } from '@freddie/freddie-harness'
import { boundContextSummary, createUserMessage } from '@freddie/freddie-llm'
import { SessionId } from '@freddie/freddie-session'
import { PEER_NAME } from 'gm-lib'
import { exitCodeOf, journalOf, reasonOf, replyOf } from './peer-log.js'
import { INTERNAL_BACKEND, SUPERAGENT_PEER_EVENT, SUPERAGENT_PEER_VERSION, superagentPeerProjection } from './projection.js'

export { INTERNAL_BACKEND, SUPERAGENT_PEER_EVENT, SUPERAGENT_PEER_VERSION } from './projection.js'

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

function homeOf(service) {
  const home = service?.home
  const value = typeof home === 'function' ? home.call(service) : home
  return typeof value === 'string' && value !== '' ? value : undefined
}

const LAST_TEXT_CHARS = 2000

function suggestionFor(name) {
  const suggested = String(name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 63)
  return suggested !== '' && PEER_NAME.test(suggested) && suggested !== name ? `; try ${suggested}` : ''
}

async function textOrUndefined(path) {
  try {
    const text = await readFile(path, 'utf8')
    return typeof text === 'string' ? text : new TextDecoder().decode(text)
  } catch (error) {
    if (error.code === 'ENOENT' || typeof error.message === 'string' && error.message.includes('is not available')) return undefined
    throw error
  }
}

async function namesIn(path, keep) {
  let dir
  try {
    dir = await opendir(path)
  } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return []
    throw error
  }
  const names = []
  try {
    for (let entry = await dir.read(); entry !== null; entry = await dir.read()) {
      if (keep(entry.name)) names.push(entry.name)
    }
  } finally {
    await dir.close()
  }
  return names.sort()
}

async function projectFolders(parent) {
  const found = []
  for (const name of await namesIn(parent, () => true)) {
    const folder = join(parent, name)
    if (!await isDirectory(folder)) continue
    if (await statOrUndefined(join(folder, '.git')) !== undefined || await statOrUndefined(join(folder, 'AGENTS.md')) !== undefined) found.push(folder)
  }
  return found
}

function gateTicketOf(text) {
  let ticket
  try {
    ticket = JSON.parse(text)
  } catch {
    return undefined
  }
  return typeof ticket?.id === 'string' && typeof ticket.label === 'string' && typeof ticket.status === 'string' ? ticket : undefined
}

function ticketLines(text) {
  return text.split('\n').filter(line => line.trim() !== '').map(gateTicketOf).filter(ticket => ticket !== undefined)
}

function ticketSummary(ticket) {
  return {
    id: ticket.id,
    label: ticket.label,
    status: ticket.status,
    ...ticket.exitCode === undefined ? {} : { exitCode: ticket.exitCode },
    ...ticket.tree === undefined ? {} : { tree: ticket.tree },
    ...ticket.createdAt === undefined ? {} : { createdAt: ticket.createdAt },
  }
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
      start: request => this.start(root, request, signal),
      conversations: request => this.conversations(root, request, signal),
      cycle: () => this.cycle(root),
      stop: name => this.stop(root, name),
      status: name => this.status(root, name),
      instruct: request => this.instruct(root, request, signal),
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
      if (event !== undefined) peers.set(event.data.name, { name: event.data.name, dir: event.data.dir, backend: event.data.backend ?? INTERNAL_BACKEND, session: session.id })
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
    const peers = await this.peersOf(root)
    const peer = peers.get(name)
    if (peer === undefined) {
      const known = [...peers.keys()]
      throw new SuperagentError(`no peer named ${name}; ${known.length === 0 ? 'there are no peers yet, start one first' : `peers: ${known.join(', ')}`}`, 'NO_PEER')
    }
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

  harnesses() {
    const harnesses = this.ctx.get('harnesses')
    if (harnesses === undefined) throw new SuperagentError(`this deployment has no outside backends, only ${INTERNAL_BACKEND}`, 'NO_BACKEND')
    return harnesses
  }

  async conversations(root, { dir, backend, count = 10 }, signal) {
    const folder = resolve(root.session.header.cwd, dir)
    if (!await isDirectory(folder)) throw new SuperagentError(`not a directory: ${folder}`, 'NO_DIR')
    const saved = await this.harnesses().get(backend).sessions({ dir: folder, limit: count, signal })
    return { backend, dir: folder, conversations: saved }
  }

  async start(root, { name, dir, backend = INTERNAL_BACKEND, conversation }, signal) {
    if (!PEER_NAME.test(name)) throw new SuperagentError(`peer name must be lowercase letters, digits and dashes, starting with a letter or digit: ${name}${suggestionFor(name)}`, 'BAD_NAME')
    const outside = backend !== INTERNAL_BACKEND
    if (outside) await this.harnesses().programOf(this.harnesses().get(backend), signal)
    else if (conversation !== undefined) throw new SuperagentError('only an outside backend continues one of its saved conversations; name the backend', 'NO_BACKEND')
    const folder = resolve(root.session.header.cwd, dir)
    if (!await isDirectory(folder)) {
      if (relative(root.session.header.cwd, folder).split(sep)[0] === '..') throw new SuperagentError(`not a directory: ${folder}; this chat creates new folders only inside ${root.session.header.cwd}`, 'NO_DIR')
      if (await statOrUndefined(folder) !== undefined) throw new SuperagentError(`not a directory: ${folder} is a file`, 'NO_DIR')
      await mkdir(folder, { recursive: true })
    }
    const peers = await this.peersOf(root)
    if (peers.has(name)) throw new SuperagentError(`peer ${name} already exists in ${peers.get(name).dir}; instruct it instead of starting another`, 'EXISTS')
    const occupant = [...peers.values()].find(peer => resolve(peer.dir) === folder)
    if (occupant !== undefined) throw new SuperagentError(`peer ${occupant.name} already works in ${folder}; instruct it instead of starting another`, 'DIR_IN_USE')
    const session = SessionId(`peer-${name}-${randomUUID().slice(0, 8)}`)
    const agent = await this.ctx.apiProxy.openSession({
      sessionId: session,
      dir: folder,
      parentSession: root.id,
      ...outside ? { agentPreset: backend } : {},
      agentOptions: { provider: root.options.provider, model: root.options.model },
    })
    agent.session.append(SUPERAGENT_PEER_EVENT, { version: SUPERAGENT_PEER_VERSION, root: root.id, name, dir: agent.session.header.cwd, ...outside ? { backend } : {} }, { ignorable: true })
    if (conversation !== undefined) enterConversation(agent.session, { harness: backend, id: conversation })
    this.ctx.get('sessionTitle')?.rename(agent.session, name)
    const peer = { name, dir: agent.session.header.cwd, backend, session }
    peers.set(name, peer)
    return peer
  }

  async instruct(root, { name, prompt, wait = true }, signal) {
    if (typeof prompt !== 'string' || prompt.trim() === '') throw new SuperagentError('a prompt is required', 'NO_PROMPT')
    const peer = await this.peerOf(root, name)
    const agent = await this.agentOf(root, peer)
    if (agent.status === 'running') throw new SuperagentError(`peer ${name} is busy with a turn; read status or journal, and send after its turn ends`, 'BUSY')
    const turn = this.turnOf(root, agent, name, prompt)
    if (!wait) {
      void turn.catch(error => ({ name, exitCode: 1, text: '', stderr: error.message })).then(ended => this.report(root, ended))
      return { name, running: true }
    }
    const stop = () => { agent.cancel({ kind: 'parent' }) }
    signal.addEventListener('abort', stop, { once: true })
    try {
      return await turn
    } finally {
      signal.removeEventListener('abort', stop)
    }
  }

  async turnOf(root, agent, name, prompt) {
    const boundary = agent.session.events.length
    agent.followup(createUserMessage({
      content: [{ type: 'text', text: prompt }],
      source: { kind: 'coordinator', form: 'relay', senderSessionId: root.id },
    }))
    await agent.whenIdle()
    const own = agent.session.events.slice(boundary)
    const end = foldConsumedWork(own).end
    return { name, running: false, exitCode: exitCodeOf(end), text: replyOf(own), stderr: reasonOf(end) }
  }

  report(root, { name, exitCode, text, stderr }) {
    const ended = `Peer ${name} ended its turn with exit code ${exitCode}${stderr === '' ? '' : ` (${stderr})`}.`
    this.ctx.agents.get(root.id)?.followup(createUserMessage({
      content: [{ type: 'text', text: `${ended}\n${text}` }],
      source: { kind: 'plugin', plugin: 'superagent', form: 'notice', summary: boundContextSummary(ended) },
    }))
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
      backend: peer.backend,
      session: peer.session,
      sessionSaved: true,
      busy: agent !== undefined && agent.status === 'running',
      turns: turns.length,
      ...last === undefined ? {} : { lastTurn: { at: last.at, exitCode: last.exitCode, text: last.text.length > LAST_TEXT_CHARS ? `${last.text.slice(0, LAST_TEXT_CHARS)}… [truncated; journal has the full text]` : last.text } },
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

  async gateOf(root) {
    const home = homeOf(this.ctx.get('host')) ?? homeOf(this.ctx.get('thebirdHost')) ?? homeOf({ home: homedir }) ?? root.session.header.cwd
    const gateDir = join(home, '.gm', 'gate')
    const tickets = []
    for (const file of await namesIn(join(gateDir, 'tickets'), name => name.endsWith('.json'))) {
      const text = await textOrUndefined(join(gateDir, 'tickets', file))
      if (text === undefined) continue
      const ticket = gateTicketOf(text)
      if (ticket !== undefined) tickets.push(ticket)
    }
    tickets.sort((a, b) => String(a.createdAt ?? '').localeCompare(String(b.createdAt ?? '')) || String(a.id ?? '').localeCompare(String(b.id ?? '')))
    const historyText = await textOrUndefined(join(gateDir, 'history.jsonl'))
    const history = historyText === undefined ? [] : ticketLines(historyText).slice(-5).map(ticketSummary)
    return {
      running: tickets.filter(ticket => ticket.status === 'running').length,
      queued: tickets.filter(ticket => ticket.status === 'queued').length,
      recent: history,
      dir: gateDir,
    }
  }

  async list(root) {
    const cwd = root.session.header.cwd
    const known = this.ctx.workspaceRegistry.list().map(workspace => workspace.path).filter(path => path !== cwd)
    const [beside, inside] = await Promise.all([projectFolders(dirname(cwd)), projectFolders(cwd)])
    return {
      peers: [...(await this.peersOf(root)).keys()],
      projects: [...new Set([...known, ...beside, ...inside])],
      backends: [{ name: INTERNAL_BACKEND, title: 'Freddie', installed: true }, ...(await this.ctx.get('harnesses')?.list() ?? []).map(({ name, title, installed }) => ({ name, title, installed }))],
    }
  }

  async cycle(root) {
    const cwd = root.session.header.cwd
    const specsDir = join(cwd, 'specs')
    const specFiles = await namesIn(specsDir, file => file.endsWith('.md'))
    const queueFiles = await namesIn(join(specsDir, 'queue'), file => file.endsWith('.md'))
    const [peers, gate, decisionsText] = await Promise.all([
      this.status(root).then(status => status.peers),
      this.gateOf(root),
      textOrUndefined(join(specsDir, 'decisions.md')),
    ])
    const queues = {}
    await Promise.all(queueFiles.map(async file => {
      const text = await textOrUndefined(join(specsDir, 'queue', file))
      queues[file.slice(0, -3)] = text === undefined ? 0 : text.split('\n').filter(line => /^\d+\. /.test(line)).length
    }))
    const decisions = decisionsText === undefined ? [] : decisionsText.split('\n').filter(line => /^- D\d+ /.test(line))
    const build = this.ctx.get('thebirdHost')?.build
    const unmeasured = ['swap', 'orphans']
    let disk
    try {
      const stats = await statfs(cwd)
      disk = {
        totalMb: Math.round(stats.blocks * stats.bsize / 2 ** 20),
        freeMb: Math.round(stats.bavail * stats.bsize / 2 ** 20),
      }
    } catch {
      disk = { totalMb: 0, freeMb: 0 }
      unmeasured.push('disk')
    }
    return {
      peers,
      gate,
      specs: specFiles.map(file => file.slice(0, -3)),
      queues,
      decisions,
      host: {
        freeMb: Math.round(freemem() / 2 ** 20),
        totalMb: Math.round(totalmem() / 2 ** 20),
        load1: Number(loadavg()[0].toFixed(2)),
        cpus: cpus().length,
        swapTotalMb: 0,
        swapFreeMb: 0,
        disk,
        orphans: [],
        cwd: basename(cwd),
        runtime: typeof window === 'undefined' ? 'node' : 'browser',
        unmeasured,
        ...typeof build === 'string' ? { build } : {},
      },
    }
  }
}
