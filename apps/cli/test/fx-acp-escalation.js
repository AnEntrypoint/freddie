import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { check, reply, runCli } from './support/harness.js'

const outside = mkdtempSync(join(homedir(), '.acp-escalation-outside-'))
const target = join(outside, 'escape.txt')
const lines = []
let workspace
const result = await runCli({
  fx: true,
  permissionMode: 'auto',
  args: () => ['--profile', 'acp'],
  prepare: (context) => { workspace = context.workspace },
  respond: (request, res) => {
    if (!request.tools) return reply(res, { text: 'Title' })
    const toolMessages = request.messages.filter(message => message.role === 'tool').length
    if (toolMessages === 0) return reply(res, { toolCalls: [['write', { file_path: target, content: 'escaped\n' }]] })
    if (toolMessages === 1) return reply(res, { toolCalls: [['write', { file_path: target, content: 'escaped\n', sandbox_permissions: 'danger-full-access', justification: 'the report must live outside the workspace' }]] })
    return reply(res, { text: 'ACP-ESCALATION-DONE' })
  },
  stdin: (stdin, stdout) => {
    const send = message => stdin.write(`${JSON.stringify(message)}\n`)
    const seen = new Set()
    let step = 0
    const timer = setInterval(() => {
      for (const line of stdout().split('\n').filter(Boolean)) {
        if (seen.has(line)) continue
        seen.add(line)
        lines.push(line)
        let message
        try { message = JSON.parse(line) } catch { continue }
        if (message.method === 'session/request_permission') send({ jsonrpc: '2.0', id: message.id, result: { outcome: { outcome: 'selected', optionId: 'allow-once' } } })
        else if (message.id === 1 && step === 0) { step = 1; send({ jsonrpc: '2.0', id: 2, method: 'session/new', params: { cwd: workspace, mcpServers: [] } }) }
        else if (message.id === 2 && step === 1) { step = 2; send({ jsonrpc: '2.0', id: 3, method: 'session/prompt', params: { sessionId: message.result.sessionId, prompt: [{ type: 'text', text: 'escalate the write' }] } }) }
        else if (message.id === 3 && step === 2) { step = 3; clearInterval(timer); stdin.end() }
      }
    }, 100)
    send({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: 1, clientCapabilities: {} } })
  },
})
const ids = new Map()
const scrub = value => JSON.parse(JSON.stringify(value).replaceAll(outside, 'OUTSIDE').replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g, id => {
  if (!ids.has(id)) ids.set(id, `ID${ids.size + 1}`)
  return ids.get(id)
}))
const messages = lines.map(line => scrub(JSON.parse(line))).filter(message => message.method !== undefined || message.id === 3)
const observed = {
  messages: messages.map(message => (message.method === 'session/update' ? { method: message.method, update: message.params.update } : message)),
  fileCreated: existsSync(target),
}
rmSync(outside, { recursive: true, force: true })
result.cleanup()
check('acp-escalation', new URL('./acp-escalation-fixture.json', import.meta.url), observed, { code: result.code === 0 || result.code === null ? 0 : result.code, stderr: result.stderr })
