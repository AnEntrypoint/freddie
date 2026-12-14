import '@freddie/freddie-runtime-node/install-node'
import assert from 'node:assert/strict'
import { Session } from '@freddie/freddie-session'
import { eventsOfGmMessages, gmMessagesOf } from '../src/sessions.js'

const messages = [
  { role: 'user', content: 'list the files' },
  { role: 'assistant', text: 'looking', reasoning: 'plan', toolCalls: [{ id: 'c1', name: 'Bash', input: { command: 'ls' } }, { id: 'c2', name: 'Read', input: { file_path: 'a' } }] },
  { role: 'tool', id: 'c1', name: 'Bash', content: 'a b', isError: false },
  { role: 'tool', id: 'c2', name: 'Read', content: 'nope', isError: true },
  { role: 'assistant', text: 'two files', toolCalls: [] },
  { role: 'user', content: 'thanks' },
  { role: 'assistant', text: 'welcome', toolCalls: [] },
]
const events = eventsOfGmMessages(messages, { id: 'session_x', provider: 'p', model: 'm', time: 1000 })
const session = Session.create('session_x', events, { version: 0, id: 'session_x', createdAt: 1000, cwd: '/w', delegationDepth: 0 })
assert.deepEqual(session.deriveMessages().map(message => message.role), ['user', 'assistant', 'user', 'user', 'assistant', 'user', 'assistant'])
assert.deepEqual(events.filter(event => event.type === 'turn/start' || event.type === 'turn/end').map(event => `${event.type}:${event.data.turn}`), ['turn/start:1', 'turn/end:1', 'turn/start:2', 'turn/end:2'])
const back = gmMessagesOf(session.events)
assert.deepEqual(back.map(({ role, id, name, isError }) => ({ role, id, name, isError })), messages.map(({ role, id, name, isError }) => ({ role, id, name, isError })))
assert.deepEqual(back.map(message => message.text ?? message.content), messages.map(message => message.text ?? message.content))
assert.equal(back[1].reasoning, 'plan')
assert.deepEqual(back[1].toolCalls, messages[1].toolCalls)
const dangling = eventsOfGmMessages(messages.slice(0, 2), { id: 'session_x', provider: 'p', model: 'm', time: 1000 })
assert.equal(dangling.at(-1).type, 'tool/call')
assert.equal(dangling.some(event => event.type === 'turn/end'), false)
const tail = eventsOfGmMessages(messages.slice(5), { id: 'session_x', provider: 'p', model: 'm', time: 2000, seq: events.length, turn: 2, firstIndex: 5 })
assert.equal(tail[0].data.turn, 3)
assert.equal(tail[0].seq, events.length)
console.log('gm records become a valid Freddie log and derive back to the same gm messages; a dangling tool call leaves its turn open')
