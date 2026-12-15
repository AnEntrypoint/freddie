export const SUBAGENT_RETIREMENT_EVENT = 'subagent/retirement'

export const subagentRetirementProjectionDefinition = {
  key: 'subagentRetirement',
  init: () => ({}),
  apply: (state, event) => {
    if (event.type !== SUBAGENT_RETIREMENT_EVENT) return state
    const { childId, retired } = event.data
    if (retired) return { ...state, [childId]: true }
    const { [childId]: _reopened, ...rest } = state
    return rest
  },
  wire: { view: state => ({ retired: Object.keys(state) }) },
  stateVersion: 1,
}

export function retiredChildIds(projectionValues) {
  const view = projectionValues?.subagentRetirement
  return new Set(view === undefined || view === null ? [] : view.retired)
}

export function recordRetirement(parent, childId, retired) {
  parent.session.append(SUBAGENT_RETIREMENT_EVENT, { childId, retired }, { ignorable: true })
}
