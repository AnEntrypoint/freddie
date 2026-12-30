import z from '@freddie/schemastery'
import { gmSettings, resolveProvider } from 'gm-lib'
import { GmEngine } from './engine.js'
import { GmRoutes } from './routes.js'
import { GmSessions } from './sessions.js'
import { idleTimeout, thinkingOff } from './transport.js'

export { GmEngine, usageOf } from './engine.js'
export { toGmMessages, toGmTools } from './messages.js'
export { GmRoutes } from './routes.js'
export { GmSessions, eventsOfGmMessages, gmMessagesOf } from './sessions.js'
export { idleTimeout, thinkingOff } from './transport.js'

export const name = 'agent-gm'
export const inject = ['credentials']

export const Config = z.object({
  providers: z.array(z.object({
    name: z.string().required(),
    aliases: z.array(z.string()).default([]),
    baseUrl: z.string().required(),
    protocol: z.union(['openai-chat-completions', 'anthropic-messages']).default('openai-chat-completions'),
    models: z.array(z.string()),
    credentialRef: z.string(),
  })).default([]),
  streamIdleTimeoutMs: z.natural().default(120_000),
})

export function apply(ctx, config) {
  const routes = new GmRoutes(new Map(config.providers.flatMap(route => [route.name, ...route.aliases].map(key => [key, route]))), ref => ctx.credentials.resolve(ref))
  const routeFor = async (provider, model) => {
    const apiKey = await routes.apiKeyFor(provider)
    const route = routes.route(provider)
    return { provider: resolveProvider(gmSettings({ baseUrl: route.baseUrl, model, protocol: route.protocol, apiKey })), apiKey }
  }
  if (config.streamIdleTimeoutMs < 1 || config.streamIdleTimeoutMs > 2_147_483_647) {
    throw new Error(`agent-gm: streamIdleTimeoutMs must be between 1 and 2147483647 (got ${config.streamIdleTimeoutMs})`)
  }
  const readImage = async ref => ctx.get('attachments')?.readImage(ref)
  const engine = new GmEngine({ routeFor, readImage, transport: idleTimeout(thinkingOff(globalThis.fetch.bind(globalThis)), config.streamIdleTimeoutMs) })
  engine.routes = routes
  ctx.provide('agentEngine', engine)
  const host = ctx.get('gmSessionHost')
  if (host === undefined) return
  const sessions = new GmSessions(host, ctx.logger)
  ctx.provide('gmSessions', sessions)
  ctx.on('session/event', (session, event) => {
    if (event.type === 'step/end' || event.type === 'turn/end') sessions.mirror(session)
  })
  ctx.on('session/flush', session => sessions.settled(session.id))
}
