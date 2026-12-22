const byName = (a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0)
const bySpawn = (a, b) => (a.updatedAt !== b.updatedAt ? a.updatedAt - b.updatedAt : a.id < b.id ? -1 : 1)

function retiredIdsOf(summary) {
  return new Set(summary.projectionValues?.subagentRetirement?.retired ?? [])
}

function subagentNodes(list, parentId, seen, archived) {
  const retired = retiredIdsOf(list.byId[parentId])
  const nodes = []
  for (const id of list.ids) {
    const summary = list.byId[id]
    if (summary.origin !== 'subagent' || summary.parentId !== parentId || seen.has(id) || archived.has(id)) continue
    seen.add(id)
    const children = subagentNodes(list, id, seen, archived)
    nodes.push({
      id,
      title: summary.displayTitle,
      running: summary.running,
      errored: summary.errored === true,
      retired: retired.has(id),
      updatedAt: summary.updatedAt,
      children,
      runningCount: (summary.running ? 1 : 0) + children.reduce((n, child) => n + child.runningCount, 0),
    })
  }
  return nodes.sort(bySpawn)
}

function peerNode(list, summary, archived) {
  const peer = summary.projectionValues.superagent
  const subagents = subagentNodes(list, summary.id, new Set([summary.id]), archived)
  return {
    id: summary.id,
    name: peer.name,
    dir: peer.dir,
    backend: peer.backend,
    title: summary.displayTitle,
    running: summary.running,
    errored: summary.errored === true,
    updatedAt: summary.updatedAt,
    pendingInteraction: summary.pendingInteraction,
    prompts: peer.prompts,
    lastPrompt: peer.lastPrompt,
    reply: peer.reply,
    subagents,
    openSubagents: subagents.filter(node => !node.retired).length,
    retiredSubagents: subagents.filter(node => node.retired).length,
    runningSubagents: subagents.reduce((n, node) => n + node.runningCount, 0),
  }
}

export function isPeer(summary) {
  const value = summary.projectionValues?.superagent
  return value !== undefined && value !== null
}

export function deriveSuperagentTree(list, rootPreset, archivedSessionIds = []) {
  const archived = new Set(archivedSessionIds)
  const roots = []
  for (const id of list.ids) {
    const summary = list.byId[id]
    if (summary.origin === 'subagent' || summary.agentPreset !== rootPreset || archived.has(id)) continue
    const projects = list.ids
      .map(peerId => list.byId[peerId])
      .filter(candidate => candidate.parentId === id && candidate.origin !== 'subagent' && isPeer(candidate)
        && !archived.has(candidate.id))
      .map(candidate => peerNode(list, candidate, archived))
      .sort(byName)
    roots.push({
      id,
      title: summary.blank ? undefined : summary.displayTitle,
      blank: summary.blank,
      running: summary.running,
      errored: summary.errored === true,
      updatedAt: summary.updatedAt,
      pendingInteraction: summary.pendingInteraction,
      projects,
      runningProjects: projects.filter(project => project.running).length,
      runningSubagents: projects.reduce((n, project) => n + project.runningSubagents, 0),
    })
  }
  return roots
}

function archivedKind(summary, rootPreset) {
  if (summary.origin === 'subagent') return 'subagent'
  if (isPeer(summary)) return 'project'
  return summary.agentPreset === rootPreset ? 'root' : undefined
}

export function deriveSuperagentArchived(list, rootPreset, archivedSessionIds) {
  const entries = []
  for (const id of archivedSessionIds) {
    const summary = list.byId[id]
    if (summary === undefined) continue
    const kind = archivedKind(summary, rootPreset)
    if (kind === undefined) continue
    entries.push({
      id,
      kind,
      title: kind === 'project' ? summary.projectionValues.superagent.name : summary.blank ? undefined : summary.displayTitle,
      running: summary.running,
      updatedAt: summary.updatedAt,
    })
  }
  return entries.sort((a, b) => b.updatedAt - a.updatedAt)
}

export function pickRootWorkspace(list, workspaces, rootPreset, recentWorkspaceId) {
  const workspaceOf = sessionId => workspaces.find(item => item.sessionIds.includes(sessionId))?.workspaceId
  const current = list.current === undefined ? undefined : list.byId[list.current]
  if (current?.agentPreset === rootPreset) return workspaceOf(current.id)
  const newestRoot = list.ids
    .map(id => list.byId[id])
    .filter(summary => summary.agentPreset === rootPreset && summary.origin !== 'subagent')
    .sort((a, b) => b.updatedAt - a.updatedAt)[0]
  if (newestRoot !== undefined) return workspaceOf(newestRoot.id)
  const ordinary = current !== undefined && current.origin !== 'subagent' && !isPeer(current)
  return (ordinary ? workspaceOf(current.id) : undefined) ?? recentWorkspaceId
}
