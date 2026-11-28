const ACP_KINDS = new Set(['read', 'edit', 'delete', 'move', 'search', 'execute', 'think', 'fetch', 'switch_mode', 'other'])

const KIND_BY_TOOL = {
  read: 'read',
  read_image: 'read',
  edit: 'edit',
  write: 'edit',
  grep: 'search',
  glob: 'search',
  bash: 'execute',
  web_fetch: 'fetch',
  web_search: 'fetch',
  todo_write: 'think',
}

function parseArguments(raw) {
  try {
    return raw ? JSON.parse(raw) : {}
  } catch {
    return undefined
  }
}

function diffContent(diffs) {
  return diffs.map(({ path, oldText, newText }) => ({ type: 'diff', path, oldText: oldText ?? null, newText }))
}

function textContent(parts) {
  return parts
    .filter(part => part.type === 'text' && typeof part.text === 'string')
    .map(part => ({ type: 'content', content: { type: 'text', text: part.text } }))
}

function kindOf(name, view) {
  if (view?.card === 'terminal') return 'execute'
  if (view?.card === 'diff') return 'edit'
  if (typeof view?.kind === 'string' && ACP_KINDS.has(view.kind)) return view.kind
  return KIND_BY_TOOL[name] ?? 'other'
}

export function toolCallUpdate(call, view) {
  const rawInput = parseArguments(call.arguments)
  return {
    sessionUpdate: 'tool_call',
    toolCallId: call.callId,
    title: view?.title ?? call.name,
    kind: kindOf(call.name, view),
    status: 'pending',
    ...rawInput === undefined ? {} : { rawInput },
    ...view?.card === 'diff' ? { content: diffContent(view.diffs) } : {},
    ...view?.card === 'generic' && Array.isArray(view.content) ? { content: textContent(view.content) } : {},
    ...Array.isArray(view?.locations) && view.locations.length > 0 ? { locations: view.locations } : {},
  }
}

export function toolResultUpdate(result, view) {
  const parts = result.content ?? []
  const content = view?.card === 'diff' && view.diffs.length > 0
    ? diffContent(view.diffs)
    : view?.card === 'terminal' && typeof view.output === 'string' && view.output !== ''
      ? [{ type: 'content', content: { type: 'text', text: view.output } }]
      : textContent(parts)
  return {
    sessionUpdate: 'tool_call_update',
    toolCallId: result.callId,
    status: result.isError ? 'failed' : 'completed',
    ...typeof view?.title === 'string' ? { title: view.title } : {},
    ...content.length > 0 ? { content } : {},
    rawOutput: { text: parts.filter(part => part.type === 'text').map(part => part.text).join('\n') },
  }
}

export function presentCall(ctx, agent, name, args) {
  if (args === undefined) return undefined
  try {
    return ctx.get('tools')?.get(name, agent)?.presentCall?.(args)
  } catch {
    return undefined
  }
}

export function presentResult(ctx, agent, call, result) {
  if (call?.args === undefined) return undefined
  try {
    return ctx.get('tools')?.get(call.name, agent)?.presentResult?.(call.args, { content: result.content, isError: result.isError === true, ...result.meta === undefined ? {} : { meta: result.meta } })
  } catch {
    return undefined
  }
}

export { parseArguments }
