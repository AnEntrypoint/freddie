const NEVER_ABORTED = new AbortController().signal

function ownedByParent(header) {
  return header.origin === 'subagent' || header.seedLength === undefined
}

export function ownedDescendants(headers, rootId) {
  const found = []
  const seen = new Set([rootId])
  for (let frontier = [rootId]; frontier.length > 0;) {
    const next = []
    for (const header of headers.values()) {
      if (seen.has(header.id) || header.parentSession === undefined || !frontier.includes(header.parentSession)) continue
      if (!ownedByParent(header)) continue
      seen.add(header.id)
      found.push(header.id)
      next.push(header.id)
    }
    frontier = next
  }
  return found
}

export function createSessionDeletion(ctx) {
  let chain = Promise.resolve()

  async function knownHeaders() {
    const headers = new Map()
    for (const header of await ctx.get('sessionPersistence').list()) headers.set(header.id, header)
    for (const session of ctx.sessions.list()) headers.set(session.id, session.header)
    return headers
  }

  async function closeLive(header) {
    if (ctx.agents.get(header.id) === undefined) return
    const parent = header.origin === 'subagent' && header.parentSession !== undefined
      ? ctx.agents.get(header.parentSession)
      : undefined
    if (parent !== undefined) {
      try {
        await ctx.get('subagents')?.retire(parent, header.id, { signal: NEVER_ABORTED })
      } catch (error) {
        ctx.logger.warn(`session.delete: closing subagent "${header.id}" before deletion failed: ${String(error)}`)
      }
    }
    await ctx.agents.release(header.id)
  }

  async function run(sessionId, cascade) {
    const headers = await knownHeaders()
    if (!headers.has(sessionId)) {
      return { ok: false, code: 'session-not-found', message: `session "${sessionId}" not found`, details: { sessionId } }
    }
    const descendants = ownedDescendants(headers, sessionId)
    if (descendants.length > 0 && cascade !== true) {
      return {
        ok: false,
        code: 'session-has-children',
        message: `session "${sessionId}" owns ${descendants.length} child session(s); delete with cascade to remove them too`,
        details: { sessionId, childSessionIds: descendants, childCount: descendants.length },
      }
    }
    const order = [...descendants.reverse(), sessionId]
    const running = order.filter(id => ctx.agents.get(id)?.status === 'running')
    if (running.length > 0) {
      return {
        ok: false,
        code: 'session-running',
        message: `session "${running[0]}" is running; stop it first`,
        details: { sessionId, runningSessionIds: running },
      }
    }
    const deleted = []
    try {
      for (const id of order) {
        await closeLive(headers.get(id))
        if (!await ctx.get('sessionPersistence').delete(id)) {
          return {
            ok: false,
            code: 'session-not-found',
            message: `session "${id}" is not stored in this home and cannot be deleted`,
            details: { sessionId: id, deletedSessionIds: deleted },
          }
        }
        deleted.push(id)
      }
    } catch (error) {
      return {
        ok: false,
        code: 'internal',
        message: `failed to delete session "${sessionId}": ${String(error)}`,
        details: { sessionId, deletedSessionIds: deleted },
      }
    }
    return { ok: true, deletedSessionIds: deleted }
  }

  return (sessionId, cascade) => {
    const operation = chain.then(() => run(sessionId, cascade))
    chain = operation.then(() => undefined, () => undefined)
    return operation
  }
}
