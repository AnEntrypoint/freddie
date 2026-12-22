export const HARNESS_SESSION_EVENT = 'harness/session'

export function enterConversation(session, { harness, id }) {
  session.append(HARNESS_SESSION_EVENT, { harness, id }, { ignorable: true })
}

export function conversationOf(events, harness) {
  const at = events.findLastIndex(event => event.type === HARNESS_SESSION_EVENT && event.data.harness === harness)
  return {
    id: events[at]?.data.id,
    waiting: events.slice(at + 1).filter(event => event.type === 'user/message').map(event => event.data),
  }
}
