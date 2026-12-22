import z from '@freddie/schemastery'
import { ClaudeHarness } from './harness.js'

export const name = 'harness-claude'
export const inject = ['harnesses']

export const Config = z.object({
  command: z.array(z.string()).default(['claude']),
  passEnv: z.array(z.string()).default(['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'CLAUDE_CODE_OAUTH_TOKEN']),
})

export function apply(ctx, config) {
  ctx.harnesses.register(new ClaudeHarness(ctx.harnesses, config))
}
