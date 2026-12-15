
export function indexSubagentDescendants(
  summaries,
) {
  const indexed = new Map()
  for (const descendant of Object.values(summaries)) {
    if (descendant.origin !== 'subagent' || descendant.parentId === undefined) continue
    const direct = indexed.get(descendant.parentId)
    if (direct === undefined) {
      indexed.set(descendant.parentId, {
        count: 1,
        runningCount: descendant.running ? 1 : 0,
      })
    } else {
      direct.count += 1
      if (descendant.running) direct.runningCount += 1
    }
  }
  return indexed
}

const isOwnedChild = (summary) => summary.origin === 'subagent' || summary.projectionValues?.superagent != null

export function ownedSessionDescendants(summaries, rootId) {
  const children = new Map()
  for (const summary of Object.values(summaries)) {
    if (summary.parentId === undefined || !isOwnedChild(summary)) continue
    const list = children.get(summary.parentId)
    if (list === undefined) children.set(summary.parentId, [summary])
    else list.push(summary)
  }
  const owned = []
  const seen = new Set([rootId])
  const queue = [rootId]
  while (queue.length > 0) {
    for (const child of children.get(queue.shift()) ?? []) {
      if (seen.has(child.id)) continue
      seen.add(child.id)
      owned.push(child)
      queue.push(child.id)
    }
  }
  return owned
}
