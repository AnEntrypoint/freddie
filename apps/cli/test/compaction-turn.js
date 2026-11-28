import { writeFileSync } from 'node:fs'
import { check, collapse, reply, runCli } from './support/harness.js'

const isSummarizer = request => String(request.messages.at(-1).content).includes('acting as a compaction engine')
const result = await runCli({
  args: () => ['--profile', 'headless', 'compact me'],
  overlays: ['- id: compaction-basic\n  config:\n    thresholdRatio: 0.0002\n    retainTokens: 20\n'],
  prepare: ({ workspace }) => writeFileSync(`${workspace}/n.txt`, 'notes\n'),
  respond: (request, res, index, { workspace }) => {
    if (isSummarizer(request)) return reply(res, { text: 'SUMMARY-TEXT' })
    if (!Array.isArray(request.tools)) return reply(res, { text: 'Compaction title' })
    const compacted = request.messages.some(message => String(message.content).includes('<compacted-summary>'))
    if (!request.messages.some(message => message.role === 'tool') && !compacted) return reply(res, { text: 'looking', toolCalls: [['read', { file_path: `${workspace}/n.txt` }]] })
    return reply(res, { text: 'COMPACT-DONE' })
  },
})
const events = result.sessions[0] ?? []
const final = result.requests.filter(request => Array.isArray(request.tools) && !isSummarizer(request)).at(-1)
const observed = {
  stdout: result.stdout,
  eventTypes: collapse(events, event => event.type.startsWith('session/title')).map(({ type, count }) => (count > 1 ? `${type} x${count}` : type)),
  compaction: events.filter(event => event.type.startsWith('compaction')).map(event => ({
    type: event.type,
    ...event.data.summary === undefined ? {} : { summary: event.data.summary[0].text, llmStreamCall: event.data.llmStreamCall },
    ...event.data.error === undefined ? {} : { error: event.data.error },
  })),
  summarizerRequests: result.requests.filter(isSummarizer).length,
  finalRequestRoles: final?.messages.map(message => message.role) ?? null,
  finalRequestCarriesSummary: final?.messages.some(message => String(message.content).includes('<compacted-summary>') && String(message.content).includes('SUMMARY-TEXT')) ?? null,
  finalRequestKeepsToolResult: final?.messages.some(message => message.role === 'tool') ?? null,
}
result.cleanup()
check('compaction-turn', new URL('./compaction-turn-fixture.json', import.meta.url), observed, result)
