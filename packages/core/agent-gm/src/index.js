import z from '@freddie/schemastery'
import { gmSettings, resolveProvider } from 'gm-lib'
import { GmEngine } from './engine.js'
import { GmRoutes } from './routes.js'
import { GmSessions } from './sessions.js'
import { thinkingOff } from './transport.js'

export { GmEngine, usageOf } from './engine.js'
export { toGmMessages, toGmTools } from './messages.js'
export { MessageRecorder } from './recorder.js'
export { GmRoutes } from './routes.js'
export { GmSessions, eventsOfGmMessages, gmMessagesOf } from './sessions.js'
export { thinkingOff } from './transport.js'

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
})

export function apply(ctx, config) {
  const routes = new GmRoutes(new Map(config.providers.flatMap(route => [route.name, ...route.aliases].map(key => [key, route]))), ref => ctx.credentials.resolve(ref))
  const routeFor = async (provider, model) => {
    const apiKey = await routes.apiKeyFor(provider)
    const route = routes.route(provider)
    return { provider: resolveProvider(gmSettings({ baseUrl: route.baseUrl, model, protocol: route.protocol, apiKey })), apiKey }
  }
  const engine = new GmEngine({ routeFor, transport: thinkingOff(globalThis.fetch.bind(globalThis)) })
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
