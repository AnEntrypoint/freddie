import host from 'fx:host'

const agentModule = host.modules.agent
const port = host.modules.process.argv.at(-1)
const baseUrl = `http://127.0.0.1:${port}`
const executed = []
const events = []
const history = [
  { role: 'user', content: [{ type: 'text', text: 'earlier question' }] },
  { role: 'assistant', content: [{ type: 'text', text: 'earlier answer' }, { type: 'tool-call', id: 'old_1', name: 'read', arguments: '{"file_path":"x"}' }] },
  { role: 'user', content: [{ type: 'tool-result', toolCallId: 'old_1', content: [{ type: 'text', text: 'old contents' }], isError: false }] },
]
const agent = agentModule.agent({
  instructions: 'be brief',
  nativeTools: false,
  allowLoopback: true,
  model: 'm1',
  customProvider: { provider: { name: 'fake', baseUrl, protocol: 'openai-chat-completions', models: ['m1'] }, credentials: async () => ({ apiKey: 'k' }) },
  tools: [{
    name: 'read',
    description: 'read a file',
    inputSchema: { type: 'object', properties: { file_path: { type: 'string' } }, required: ['file_path'] },
    execute: (input, context) => {
      executed.push({ input, executionId: context.executionId, hasSignal: context.signal !== undefined })
      return { content: [{ type: 'text', text: 'file contents' }, { type: 'text', text: ' part two' }], isError: false }
    },
  }],
})
const controller = new AbortController()
const turn = agent.session('s1', { context: history, instructions: 'be brief' }).prompt('now', { signal: controller.signal })
for await (const event of turn) events.push(event)
const result = await turn.result
for (const event of events) console.log(JSON.stringify({ event }))
for (const item of executed) console.log(JSON.stringify({ executed: item }))
console.log(JSON.stringify({ result }))
