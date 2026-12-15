import z from '@freddie/schemastery'
import { installSettingsSection, settingsNamespace } from '@freddie/freddie-settings'
import { GmAdapter } from './adapter.js'
import { discoverModels } from './discovery.js'

export { GmAdapter } from './adapter.js'
export { streamReply } from './stream.js'

export const name = 'llm-gm'
export const inject = ['llm', 'agentEngine']

const NS = settingsNamespace('llm-gm')
const EFFORTS = ['off', 'low', 'high', 'max']

const catalogModel = z.object({
  id: z.string().required(),
  name: z.string(),
  description: z.string(),
  contextWindow: z.number().step(1).min(1),
  maxTokens: z.number().step(1).min(1),
  inputModalities: z.array(z.union(['text', 'image'])).min(1).default(['text']),
})

export const Config = z.object({
  provider: z.string().required(),
  displayName: z.string(),
  apiKeyEnv: z.string().role('credential-ref'),
  baseURL: z.string(),
  reasoningEfforts: z.array(z.union(EFFORTS)).min(1).default(EFFORTS),
  reasoningEffort: z.union(EFFORTS).default('high'),
  maxTokens: z.number().step(1).min(1).max(Number.MAX_SAFE_INTEGER).default(256_000),
  defaultContextWindow: z.number().step(1).min(1).default(1_000_000),
  models: z.array(catalogModel).default([]),
})

function validate(value) {
  const seen = new Set()
  for (const model of value.models ?? []) {
    if (model.id.length === 0) throw new Error('llm-gm: catalog model ids must be non-empty')
    if (seen.has(model.id)) throw new Error(`llm-gm: duplicate catalog model "${model.id}"`)
    seen.add(model.id)
  }
  if (!(value.reasoningEfforts ?? EFFORTS).includes(value.reasoningEffort ?? 'high')) {
    throw new Error('llm-gm: reasoningEffort must be one of reasoningEfforts')
  }
}

export function apply(ctx, config) {
  const { provider } = config
  const engine = ctx.agentEngine
  if (engine.routes?.route(provider) === undefined) {
    throw new Error(`llm-gm: provider "${provider}" has no route in the agent-gm config`)
  }
  validate(config)
  let current = () => config
  const options = () => current()
  const adapter = new GmAdapter({ engine, provider, displayName: config.displayName ?? provider, options })
  ctx.effect(() => engine.routes.override(provider, () => {
    const live = options()
    return {
      ...live.baseURL === undefined ? {} : { baseUrl: live.baseURL },
      ...live.apiKeyEnv === undefined ? {} : { credentialRef: live.apiKeyEnv },
    }
  }), 'llmGm.routeOverride()')
  const labelOf = () => options().displayName ?? provider
  const directoryRow = () => [{ provider, displayName: labelOf(), settingsNs: NS, settingsPath: [] }]
  const directory = ctx.llm.registerConfigurableProviders(directoryRow())
  ctx.llm.registerModelDiscovery(NS, async (request) => {
    if ((request.provider ?? '') === provider && (request.baseURL ?? '').length === 0) {
      return options().models.map(model => ({
        id: model.id,
        ...model.name === undefined ? {} : { name: model.name },
        ...model.contextWindow === undefined ? {} : { contextWindow: model.contextWindow },
        ...model.maxTokens === undefined ? {} : { maxTokens: model.maxTokens },
      }))
    }
    return discoverModels(request, {
      baseURL: request.baseURL ?? engine.routes.route(provider).baseUrl,
      apiKey: request.apiKey ?? await engine.routes.apiKeyFor(provider),
    })
  })
  const registration = ctx.llm.registerAdapter([provider], adapter)
  let shown = labelOf()
  installSettingsSection(ctx, NS, Config, config, {
    validate,
    setSource: (source) => {
      current = source
    },
    onChange: () => {
      const label = labelOf()
      if (label === shown) return
      shown = label
      directory.replace(directoryRow())
      registration.replace([provider])
    },
  })
}
