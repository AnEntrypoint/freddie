import { LlmAdapter, ReasoningEffortId, projectImagesForTextModel } from '@freddie/freddie-llm'
import { toGmMessages, toGmTools, usageOf } from '@freddie/freddie-agent-gm'
import { streamReply } from './stream.js'

const EFFORT_NAMES = { off: 'Off', low: 'Low', high: 'High', max: 'Max' }

export class GmAdapter extends LlmAdapter {
  constructor({ engine, provider, displayName, options }) {
    super()
    this.engine = engine
    this.provider = provider
    this.displayName = displayName
    this.options = options
  }

  providerInfo(provider) {
    return { id: provider, name: this.options().displayName ?? this.displayName }
  }

  listModels(provider) {
    return Promise.resolve(this.options().models.map(model => ({
      provider,
      id: model.id,
      name: model.name ?? model.id,
      ...model.description === undefined ? {} : { description: model.description },
      inputModalities: [...model.inputModalities],
    })))
  }

  resolveModel(provider, model) {
    const options = this.options()
    const configured = options.models.find(entry => entry.id === model)
    return Promise.resolve({
      provider,
      id: model,
      name: configured?.name ?? model,
      ...configured?.description === undefined ? {} : { description: configured.description },
      inputModalities: configured === undefined ? ['text'] : [...configured.inputModalities],
      context: { contextWindow: configured?.contextWindow ?? options.defaultContextWindow },
      defaultMaxTokens: configured?.maxTokens ?? options.maxTokens,
      reasoning: {
        efforts: options.reasoningEfforts.map(id => ({ id: ReasoningEffortId(id), name: EFFORT_NAMES[id] })),
        defaultEffort: ReasoningEffortId(options.reasoningEffort),
      },
    })
  }

  async * stream(options) {
    const route = await this.engine.routeFor(options.provider, options.model)
    const provider = options.maxTokens === undefined
      ? route.provider
      : { ...route.provider, models: { ...route.provider.models, [options.model]: { ...route.provider.models[options.model], maxOutputTokens: options.maxTokens } } }
    const abort = new AbortController()
    const signal = options.signal === undefined ? abort.signal : AbortSignal.any([options.signal, abort.signal])
    try {
      yield* streamReply(onDelta => this.engine.call({
        provider,
        apiKey: route.apiKey,
        system: options.system,
        messages: toGmMessages(projectImagesForTextModel(options.messages)),
        tools: toGmTools(options.tools ?? []),
        effort: options.purpose === 'session-title' ? 'off' : options.reasoningEffort,
        signal,
        onDelta,
      }), usageOf)
    } finally {
      abort.abort()
    }
  }
}
