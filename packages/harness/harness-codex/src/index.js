import z from '@freddie/schemastery'
import { CodexHarness } from './harness.js'

export const name = 'harness-codex'
export const inject = ['harnesses']

export const Config = z.object({
  command: z.array(z.string()).default(['codex']),
  passEnv: z.array(z.string()).default(['OPENAI_API_KEY', 'CODEX_API_KEY']),
})

export function apply(ctx, config) {
  ctx.harnesses.register(new CodexHarness(ctx.harnesses, config))
}
