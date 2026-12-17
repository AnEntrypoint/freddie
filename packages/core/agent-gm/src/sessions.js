import { createSessionStore, validateSessionId } from 'gm-lib'
import { SESSION_FORMAT_VERSION, deriveEventMessage, isAppendSurfaceEvent } from '@freddie/freddie-session'
import { toGmMessages } from './messages.js'

const SKIPPED_ORIGIN = 'subagent'

const textOf = (content) => (typeof content === 'string' ? content : (content ?? []).map(part => part.text ?? '').join(''))

const isBlank = (message) => message.role === 'assistant' && !message.text && !message.reasoning && !message.toolCalls?.length

const keyOf = (message) => JSON.stringify(
  message.role === 'assistant' ? [message.role, message.text ?? '', (message.toolCalls ?? []).map(call => [call.id, call.name])]
    : message.role === 'tool' ? [message.role, message.id, textOf(message.content)]
      : [message.role, textOf(message.content)],
)

const isPrefix = (shorter, longer) => shorter.length <= longer.length && shorter.every((key, at) => key === longer[at])

const keysOf = (messages) => messages.filter(message => !isBlank(message)).map(keyOf)

export const gmMessagesOf = (events) => toGmMessages(events.filter(isAppendSurfaceEvent).map(deriveEventMessage).filter(Boolean), { annotate: true })

const blocksOf = (content) => (typeof content === 'string' ? [{ type: 'text', text: content }] : content.map(block => (block.type === 'image' ? { type: 'image', mediaType: block.mediaType, data: block.data } : { type: 'text', text: block.text ?? '' })))

const userBlocks = (content) => [{ type: 'text', text: textOf(content) }]

export function eventsOfGmMessages(messages, { id, provider, model, time, seq = 0, turn = 0, firstIndex = 0 }) {
  const events = []
  const source = { kind: 'model', provider, model }
  const add = (type, data, extra) => {
    const event = { type, seq: seq + events.length, time, data, ...extra }
    events.push(event)
    return event.seq
  }
  let step = 0
  let open = false
  let pending = new Set()
  const callSeqs = new Map()
  const closeStep = () => {
    if (open) add('step/end', { turn, step })
    open = false
  }
  const openStep = () => {
    if (open) return
    open = true
    step += 1
    add('step/start', { turn, step })
  }
  const closeTurn = () => {
    closeStep()
    add('turn/end', { turn, reason: { kind: 'completed' } })
  }
  let turnOpen = false
  messages.forEach((message, at) => {
    const messageId = `gm:${id}:${firstIndex + at}`
    if (message.role === 'user') {
      if (message.refusal !== true || !turnOpen) {
        if (turnOpen) closeTurn()
        turn += 1
        step = 0
        turnOpen = true
        add('turn/start', { turn })
      }
      openStep()
      add('user/message', { content: userBlocks(message.content), source: { kind: 'user' }, role: 'user', id: messageId }, { surfaceOp: 'append' })
    } else if (message.role === 'assistant') {
      if (!turnOpen) {
        turn += 1
        step = 0
        turnOpen = true
        add('turn/start', { turn })
      }
      openStep()
      const calls = message.toolCalls ?? []
      const content = [
        ...message.reasoning ? [{ type: 'reasoning', text: message.reasoning }] : [],
        ...message.text ? [{ type: 'text', text: message.text }] : [],
        ...calls.map(call => ({ type: 'tool-call', id: call.id, name: call.name, arguments: JSON.stringify(call.input ?? {}) })),
      ]
      add('assistant/message', { turn, step, message: { role: 'assistant', content, source, id: messageId } }, { surfaceOp: 'append' })
      pending = new Set(calls.map(call => call.id))
      for (const call of calls) callSeqs.set(call.id, add('tool/call', { turn, step, callId: call.id, name: call.name, arguments: JSON.stringify(call.input ?? {}) }))
      if (calls.length === 0) closeStep()
    } else {
      const callSeq = callSeqs.get(message.id)
      pending.delete(message.id)
      add('tool/result', {
        turn,
        step,
        message: {
          source: { kind: 'tool', callId: message.id },
          content: [{ type: 'tool-result', toolCallId: message.id, content: blocksOf(message.content), isError: message.isError === true }],
          role: 'user',
          id: messageId,
        },
      }, { surfaceOp: 'append', ...callSeq === undefined ? {} : { sourceEventSeqs: [callSeq] } })
      if (messages[at + 1]?.role !== 'tool') closeStep()
    }
  })
  if (turnOpen && pending.size === 0) closeTurn()
  return events
}

const lastTurnOf = (events) => events.findLast(event => event.type === 'turn/start')?.data.turn ?? 0

const isClosed = (events) => events.findLast(event => event.type === 'turn/start' || event.type === 'turn/end')?.type !== 'turn/start'

const isGmId = (id) => {
  try {
    validateSessionId(id)
    return true
  } catch {
    return false
  }
}

const timeOf = (record) => Date.parse(record.updatedAt)

export class GmSessions {
  constructor(host, logger) {
    this.host = host
    this.store = createSessionStore(host)
    this.dir = host.sessionDir ?? `${host.workspace ?? '/workspace'}/.gm/sessions`
    this.summaries = new Map()
    this.cwd = host.workspace
    this.logger = logger
    this.jobs = new Map()
  }

  async ids() {
    const { fsOp } = this.host
    if (!(await fsOp({ op: 'exists', path: this.dir })).exists) return []
    return (await fsOp({ op: 'list', path: this.dir })).entries.filter(name => name.endsWith('.json')).map(name => name.slice(0, -5))
  }

  async scan(wanted = () => true) {
    const { fsOp } = this.host
    const ids = await this.ids()
    const chosen = ids.filter(wanted)
    const stats = await Promise.all(chosen.map(id => fsOp({ op: 'stat', path: `${this.dir}/${id}.json` })))
    const summaries = await Promise.all(chosen.map(async (id, at) => {
      const revision = `${stats[at].size}:${stats[at].mtimeMs}`
      const cached = this.summaries.get(id)
      if (cached?.revision === revision) return cached.summary
      const only = payload => (payload.path === this.dir ? (payload.op === 'list' ? { entries: [`${id}.json`] } : { exists: true }) : fsOp(payload))
      const [summary] = await createSessionStore({ ...this.host, fsOp: only }, this.dir).list()
      this.summaries.set(id, { revision, summary })
      return summary
    }))
    return { ids, records: summaries.filter(Boolean).sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)) || (a.id < b.id ? 1 : -1)) }
  }

  async list() {
    return (await this.scan()).records
  }

  async load(id) {
    if (!isGmId(id)) return null
    try {
      return await this.store.load(id)
    } catch (error) {
      if (!(error instanceof SyntaxError)) throw error
      this.logger.warn(`agent-gm: the gm record of session "${id}" is not valid JSON (${error.message}); it is ignored until the next mirror write replaces it`)
      return null
    }
  }

  headerOf(summary) {
    return { version: SESSION_FORMAT_VERSION, id: summary.id, createdAt: Date.parse(summary.updatedAt), cwd: this.cwd, delegationDepth: 0 }
  }

  async import(id, { provider, model }) {
    const record = await this.load(id)
    if (record === null) return undefined
    const time = timeOf(record)
    const meta = this.headerOf(record)
    const events = eventsOfGmMessages(record.messages, { id, provider, model, time })
    if (record.title) events.push({ type: 'session/title', seq: events.length, time, data: { title: record.title, messageSeqs: [], source: { kind: 'user' } } })
    return { meta, events }
  }

  async tail(id, events, { provider, model }) {
    const record = await this.load(id)
    if (record === null || !isClosed(events)) return []
    const known = keysOf(gmMessagesOf(events))
    const keys = keysOf(record.messages)
    if (keys.length <= known.length || !isPrefix(known, keys)) return []
    let seen = 0
    const from = record.messages.findIndex(message => !isBlank(message) && ++seen > known.length)
    return eventsOfGmMessages(record.messages.slice(from), { id, provider, model, time: timeOf(record), seq: events.length, turn: lastTurnOf(events), firstIndex: from })
  }

  mirror(session) {
    if (session.header.origin === SKIPPED_ORIGIN || !isGmId(session.id)) return Promise.resolve()
    const job = this.jobs.get(session.id) ?? { chain: Promise.resolve(), queued: false }
    this.jobs.set(session.id, job)
    if (!job.queued) {
      job.queued = true
      job.chain = job.chain.then(() => {
        job.queued = false
        return this.write(session)
      }).catch(error => this.logger.warn(`agent-gm: mirroring session "${session.id}" into the gm store failed: ${String(error?.message ?? error)}`))
    }
    return job.chain
  }

  settled(id) {
    return this.jobs.get(id)?.chain
  }

  async remove(id) {
    if (!isGmId(id)) return false
    await this.settled(id)
    this.jobs.delete(id)
    this.summaries.delete(id)
    const path = `${this.dir}/${id}.json`
    if (!(await this.host.fsOp({ op: 'exists', path, fresh: true })).exists) return false
    await this.host.fsOp({ op: 'remove', path, force: true })
    return true
  }

  async write(session) {
    const events = session.events
    const messages = gmMessagesOf(events)
    if (!messages.some(message => message.role === 'user')) return
    const record = await this.load(session.id)
    if (record !== null && !isPrefix(keysOf(record.messages), keysOf(messages))) {
      this.logger.warn(`agent-gm: gm continued session "${session.id}" past what this log holds; the gm record is left as it is until the session is reopened`)
      return
    }
    const last = events.findLast(event => event.type === 'assistant/message')?.data.message.source
    const title = events.findLast(event => event.type === 'session/title')?.data.title
    await this.store.save({ id: session.id, model: last === undefined ? record?.model : `${last.provider}/${last.model}`, messages, title })
  }
}
