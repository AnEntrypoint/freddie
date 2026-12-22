import z from '@freddie/schemastery'
import { HarnessEngine } from './engine.js'

export const name = 'agent-harness'
export const inject = ['harnesses']

export const Config = z.object({
  harness: z.string().required(),
  model: z.string(),
})

export function apply(ctx, config) {
  const engine = new HarnessEngine(ctx, config)
  ctx.on('agent/engine', () => engine)
}
