import { SubagentError } from './error.js'
import { retiredChildIds } from './retirement.js'

const COLD_READ_CONCURRENCY = 4





export async function listChildren(ctx, parentSessionId, signal) {
  const listing = await prepareListing(ctx, signal)
  const candidates = [...listing.corpus.values()]
    .filter(record => record.header.parentSession === parentSessionId
      && record.header.origin === 'subagent')
    .sort(compareCorpusRecords)
  const rows = await resolveCandidateRows(candidates, listing, signal)
  const retired = await retiredOf(listing, parentSessionId, signal)
  return rows.filter(row => row !== undefined).map(row => markRetired(row, retired))
}

export async function listDescendants(ctx, rootSessionId, signal) {
  const listing = await prepareListing(ctx, signal)
  const positioned = descendantCandidates(listing.corpus, rootSessionId)
  const rows = await resolveCandidateRows(
    positioned.map(candidate => candidate.record),
    listing,
    signal,
  )
  const retiredByParent = new Map()
  for (const parentId of new Set(positioned.map(position => position.parentId))) {
    retiredByParent.set(parentId, await retiredOf(listing, parentId, signal))
  }
  const entries = []
  positioned.forEach((position, index) => {
    const row = rows[index]
    if (row !== undefined) {
      entries.push({
        ...markRetired(row, retiredByParent.get(position.parentId)),
        parentId: position.parentId,
        depth: position.depth,
      })
    }
  })
  return entries
}

async function prepareListing(ctx, signal) {
  const projections = ctx.get('sessionProjections')
  if (projections === undefined) {
    throw new SubagentError(
      'listing subagents requires the sessionProjections registry (load @freddie/freddie-session-projection)',
      'SUBAGENT_CONTROL_PROJECTIONS_UNAVAILABLE',
    )
  }
  const sessions = ctx.get('sessions')
  if (sessions === undefined) {
    throw new SubagentError(
      'listing subagents requires the session store (load @freddie/freddie-session)',
      'SUBAGENT_CONTROL_SESSION_STORE_UNAVAILABLE',
    )
  }
  assertListingNotCancelled(signal)
  const persistence = ctx.get('sessionPersistence')
  const cache = ctx.get('sessionProjectionCache')
  let persistedHeaders = []
  if (persistence !== undefined) {
    try {
      persistedHeaders = await persistence.list(signal)
    } catch (error) {
      assertListingNotCancelled(signal)
      throw error
    }
    assertListingNotCancelled(signal)
  }
  const corpus = new Map()
  for (const header of persistedHeaders) corpus.set(header.id, { header, live: undefined })
  for (const session of sessions.list()) {
    corpus.set(session.header.id, { header: session.header, live: session })
  }
  const subagentParents = new Set()
  for (const record of corpus.values()) {
    if (record.header.origin === 'subagent' && record.header.parentSession !== undefined) {
      subagentParents.add(record.header.parentSession)
    }
  }
  return { projections, persistence, cache, corpus, subagentParents }
}

async function resolveCandidateRows(candidates, listing, signal) {
  const { projections, persistence, cache, subagentParents } = listing
  const rows = Array.from({ length: candidates.length })
  const coldReads = []
  candidates.forEach((candidate, index) => {
    const childId = candidate.header.id
    if (candidate.live === undefined) {
      coldReads.push({ index, header: candidate.header })
      return
    }
    let identity
    try {
      identity = projections.snapshot(candidate.live).values.subagent
    } catch {
      rows[index] = { kind: 'diagnostic', id: childId, reason: 'corrupt' }
      return
    }
    if (identity === undefined || identity === null) return
    rows[index] = childRow(childId, identity, 'running', subagentParents.has(childId))
  })

  if (persistence !== undefined && coldReads.length > 0) {
    const queue = [...coldReads]
    await Promise.all(Array.from(
      { length: Math.min(COLD_READ_CONCURRENCY, queue.length) },
      async () => {
        for (let job = queue.shift(); job !== undefined; job = queue.shift()) {
          rows[job.index] = await resolveColdIdentity(
            persistence, projections, cache, job.header,
            subagentParents.has(job.header.id), signal,
          )
        }
      },
    ))
  }
  assertListingNotCancelled(signal)
  return rows
}

function descendantCandidates(corpus, rootSessionId) {
  const children = new Map()
  for (const record of corpus.values()) {
    const parentId = record.header.parentSession
    if (parentId === undefined) continue
    const siblings = children.get(parentId)
    if (siblings === undefined) children.set(parentId, [record])
    else siblings.push(record)
  }
  for (const siblings of children.values()) siblings.sort(compareCorpusRecords)

  const positioned = []
  const stack = (children.get(rootSessionId) ?? [])
    .map(record => ({ record, parentId: rootSessionId, depth: 1 }))
    .reverse()
  const visited = new Set([rootSessionId])
  while (stack.length > 0) {
    const position = stack.pop()
    const id = position.record.header.id
    if (visited.has(id)) continue
    visited.add(id)
    if (position.record.header.origin === 'subagent') positioned.push(position)
    const descendants = children.get(id) ?? []
    for (const record of [...descendants].reverse()) {
      stack.push({ record, parentId: id, depth: position.depth + 1 })
    }
  }
  return positioned
}

function markRetired(row, retired) {
  return row.kind === 'child' ? { ...row, retired: retired.has(row.id) } : row
}

async function retiredOf(listing, parentSessionId, signal) {
  const { projections, persistence } = listing
  const parent = listing.corpus.get(parentSessionId)
  if (parent === undefined) return new Set()
  if (parent.live !== undefined) return retiredChildIds(projections.snapshot(parent.live).values)
  if (persistence === undefined) return new Set()
  let inspected
  try {
    inspected = await persistence.inspect(parentSessionId, signal)
  } catch {
    assertListingNotCancelled(signal)
    return new Set()
  }
  assertListingNotCancelled(signal)
  try {
    return retiredChildIds(projections.restore({}, inspected.events, 0).snapshot.values)
  } catch {
    return new Set()
  }
}

function compareCorpusRecords(a, b) {
  return a.header.createdAt - b.header.createdAt || a.header.id.localeCompare(b.header.id)
}

async function resolveColdIdentity(persistence, projections, cache, header, hasChildren, signal) {
  const childId = header.id
  if (cache !== undefined) {
    let cached
    try {
      cached = cache.cachedSnapshot(header)?.values.subagent
    } catch {
      cached = undefined
    }
    if (cached !== undefined && cached !== null && cached.seq >= (header.seedLength ?? 0)) {
      return childRow(childId, cached, 'inactive', hasChildren)
    }
  }
  assertListingNotCancelled(signal)
  let inspected
  try {
    inspected = await persistence.inspect(childId, signal)
  } catch {
    assertListingNotCancelled(signal)
    return { kind: 'diagnostic', id: childId, reason: 'unavailable' }
  }
  assertListingNotCancelled(signal)
  if (!sameLifecycle(inspected.meta, header)) {
    return { kind: 'diagnostic', id: childId, reason: 'corrupt' }
  }
  let identity
  try {
    identity = projections.restore({}, inspected.events, 0).snapshot.values.subagent
  } catch {
    return { kind: 'diagnostic', id: childId, reason: 'corrupt' }
  }
  if (identity === undefined || identity === null) {
    return { kind: 'diagnostic', id: childId, reason: 'corrupt' }
  }
  return childRow(childId, identity, 'inactive', hasChildren)
}

function childRow(id, identity, activity, hasChildren) {
  return identity.mode === 'one-shot'
    ? {
      kind: 'child',
      id,
      mode: 'one-shot',
      ...identity.label !== undefined ? { label: identity.label } : {},
      activity,
      hasChildren,
    }
    : {
      kind: 'child',
      id,
      mode: 'continuable',
      label: identity.label,
      activity,
      hasChildren,
    }
}

const LIFECYCLE_WITNESS_KEYS = [
  'version', 'id', 'createdAt', 'cwd', 'parentSession', 'seedLength', 'delegationDepth',
]

function sameLifecycle(meta, expected) {
  return LIFECYCLE_WITNESS_KEYS.every(key => meta[key] === expected[key])
}

function assertListingNotCancelled(signal) {
  if (signal?.aborted) {
    throw new SubagentError('subagent listing was cancelled', 'CANCELLED')
  }
}
