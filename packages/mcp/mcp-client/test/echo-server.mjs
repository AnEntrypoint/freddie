import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { z } from 'zod'

const server = new McpServer({ name: 'echo-server', version: '1.0.0' })
server.tool('echo', 'Echo the text back', { text: z.string().describe('what to echo') }, async ({ text }) => ({ content: [{ type: 'text', text: `echo:${text}` }] }))
server.tool('fail', 'Always fails', {}, async () => ({ isError: true, content: [{ type: 'text', text: 'boom from the server' }] }))
await server.connect(new StdioServerTransport())
