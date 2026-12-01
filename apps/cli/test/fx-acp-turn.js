import { writeFileSync } from 'node:fs'
import { check, reply, runCli } from './support/harness.js'

const lines = []
let workspace
const result = await runCli({
  fx: true,
  permissionMode: 'yolo',
  args: () => ['--profile', 'acp'],
  prepare: (context) => {
    workspace = context.workspace
    writeFileSync(`${workspace}/notes.txt`, 'acp notes\n')
  },
  respond: (request, res) => {
    if (!request.tools) return reply(res, { text: 'Title' })
    const toolMessages = request.messages.filter(message => message.role === 'tool').length
    const mentions = text => request.messages.some(message => message.role === 'user' && String(message.content).includes(text))
    const wantsRead = mentions('read the notes')
    const wantsEdit = mentions('change the notes')
    if (wantsRead && !wantsEdit && toolMessages === 0) return reply(res, { text: 'reading', toolCalls: [['read', { file_path: `${workspace}/notes.txt` }]] })
    if (wantsEdit && toolMessages === 1) return reply(res, { text: 'editing', toolCalls: [['edit', { file_path: `${workspace}/notes.txt`, old_string: 'acp notes', new_string: 'ACP NOTES' }], ['read', { file_path: `${workspace}/missing.txt` }]] })
    return reply(res, { text: wantsEdit ? 'ACP-EDIT-DONE' : wantsRead ? 'ACP-READ-DONE' : 'ACP-ANSWER' })
  },
  stdin: (stdin, stdout) => {
    const send = message => stdin.write(`${JSON.stringify(message)}\n`)
    const seen = new Set()
    let sessionId
    let step = 0
    const timer = setInterval(() => {
      for (const line of stdout().split('\n').filter(Boolean)) {
        if (seen.has(line)) continue
        seen.add(line)
        lines.push(line)
        let message
        try { message = JSON.parse(line) } catch { continue }
        if (message.id === 1 && step === 0) { step = 1; send({ jsonrpc: '2.0', id: 2, method: 'session/new', params: { cwd: workspace, mcpServers: [] } }) }
        else if (message.id === 2 && step === 1) { sessionId = message.result.sessionId; step = 2; send({ jsonrpc: '2.0', id: 3, method: 'session/prompt', params: { sessionId, prompt: [{ type: 'text', text: 'say hi' }] } }) }
        else if (message.id === 3 && step === 2) { step = 3; send({ jsonrpc: '2.0', id: 4, method: 'session/prompt', params: { sessionId, prompt: [{ type: 'text', text: 'read the notes' }] } }) }
        else if (message.id === 4 && step === 3) { step = 4; send({ jsonrpc: '2.0', id: 5, method: 'session/prompt', params: { sessionId, prompt: [{ type: 'text', text: 'change the notes' }] } }) }
        else if (message.id === 5 && step === 4) { step = 5; send({ jsonrpc: '2.0', id: 6, method: 'session/prompt', params: { sessionId: 'no-such-session', prompt: [{ type: 'text', text: 'x' }] } }) }
        else if (message.id === 6 && step === 5) { step = 6; clearInterval(timer); stdin.end() }
      }
    }, 100)
    send({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: 1, clientCapabilities: {} } })
  },
})
const ids = new Map()
const scrub = value => JSON.parse(result.normalize(JSON.stringify(value)).replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g, id => {
  if (!ids.has(id)) ids.set(id, `ID${ids.size + 1}`)
  return ids.get(id)
}))
const messages = lines.map(line => { try { return scrub(JSON.parse(line)) } catch { return line } })
const observed = {
  messages: messages.map(message => (message.method === 'session/update' ? { method: message.method, update: message.params.update } : message)),
}
result.cleanup()
check('acp-turn', new URL('./acp-turn-fixture.json', import.meta.url), observed, { code: result.code === 0 || result.code === null ? 0 : result.code, stderr: result.stderr })
