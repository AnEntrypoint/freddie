export function createFileReveal() {
  const pending = new Map()
  const listeners = new Map()
  return {
    request(sessionId, path) {
      pending.set(sessionId, path)
      for (const listener of [...listeners.get(sessionId) ?? []]) listener()
    },
    take(sessionId) {
      const path = pending.get(sessionId)
      pending.delete(sessionId)
      return path
    },
    subscribe(sessionId, listener) {
      const set = listeners.get(sessionId) ?? new Set()
      set.add(listener)
      listeners.set(sessionId, set)
      return () => {
        set.delete(listener)
        if (set.size === 0) listeners.delete(sessionId)
      }
    },
  }
}
