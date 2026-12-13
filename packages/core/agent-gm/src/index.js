import z from '@freddie/schemastery'
import { gmSettings, resolveProvider } from 'gm-lib'
import { GmEngine } from './engine.js'
import { toGmTools } from './messages.js'

export { GmEngine } from './engine.js'
export { toGmMessages, toGmTools } from './messages.js'
export { MessageRecorder } from './recorder.js'

export const name = 'agent-gm'
export const inject = ['credentials']

export const Config = z.object({
  providers: z.array(z.object({
    name: z.string().required(),
    baseUrl: z.string().required(),
    protocol: z.union(['openai-chat-completions', 'anthropic-messages']).default('openai-chat-completions'),
    models: z.array(z.string()),
    credentialRef: z.string(),
  })).default([]),
})

export function apply(ctx, config) {
  const routes = new Map(config.providers.map(route => [route.name, route]))
  const routeFor = async (provider, model) => {
    const route = routes.get(provider)
    if (route === undefined) throw new Error(`agent-gm: provider "${provider}" has no route in the plugin config`)
    const hit = await ctx.credentials.resolve(route.credentialRef)
    if (hit === undefined) throw new Error(`agent-gm: no API key for provider "${provider}"; store ${route.credentialRef} through the credentials service or export it in the launching environment`)
    const resolved = resolveProvider(gmSettings({ baseUrl: route.baseUrl, model, protocol: route.protocol, apiKey: hit.value }))
    return { provider: resolved, apiKey: hit.value }
  }
  ctx.provide('agentEngine', new GmEngine({ routeFor, transport: globalThis.fetch.bind(globalThis) }))
}
