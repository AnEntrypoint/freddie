import { mkdtempSync, existsSync, rmSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { check, collapse, reply, runCli } from './support/harness.js'

const outside = mkdtempSync(join(homedir(), '.escalation-outside-'))
const target = join(outside, 'escape.txt')
const ESCALATION = { sandbox_permissions: 'danger-full-access', justification: 'the report must live outside the workspace' }
const result = await runCli({
  fx: true,
  permissionMode: 'auto',
  args: () => ['--profile', 'headless', 'escalate the write'],
  respond: (request, res) => {
    if (!request.tools) return reply(res, { text: 'Title' })
    const toolMessages = request.messages.filter(message => message.role === 'tool').length
    if (toolMessages === 0) return reply(res, { toolCalls: [['write', { file_path: target, content: 'x\n' }]] })
    if (toolMessages === 1) return reply(res, { toolCalls: [['write', { file_path: target, content: 'x\n', ...ESCALATION }]] })
    if (toolMessages === 2) return reply(res, { toolCalls: [['write', { file_path: target, content: 'x\n', sandbox_permissions: 'danger-full-access' }]] })
    return reply(res, { text: 'ESCALATION-DONE' })
  },
})
const events = result.sessions[0] ?? []
const text = event => result.normalize(event.data.message.content[0].content.map(part => part.text).join('\n')).replaceAll(outside, 'OUTSIDE')
const scrub = value => JSON.parse(JSON.stringify(value).replaceAll(outside, 'OUTSIDE').replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g, 'ID'))
const observed = {
  stdout: result.stdout,
  results: events.filter(event => event.type === 'tool/result').map(event => ({ isError: event.data.message.content[0].isError, text: text(event) })),
  approvals: events.filter(event => event.type.startsWith('approval/')).map(event => scrub({ type: event.type, ...event.data })),
  policyEvents: events.filter(event => event.type === 'approval/policy' || event.type === 'sandbox/mode').map(event => ({ type: event.type, ...event.data })),
  eventTypes: collapse(events, event => event.type.startsWith('session/title')).map(({ type, count }) => (count > 1 ? `${type} x${count}` : type)),
  fileCreated: existsSync(target),
}
rmSync(outside, { recursive: true, force: true })
result.cleanup()
observed.eventTypes = observed.eventTypes.map(type => type.replace(/^assistant\/chunk x\d+$/, 'assistant/chunk'))
check('escalation-turn', new URL('./fx-escalation-turn-fixture.json', import.meta.url), observed, result)
