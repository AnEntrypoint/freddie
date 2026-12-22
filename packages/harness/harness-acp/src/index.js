import z from '@freddie/schemastery'
import { AcpHarness } from './harness.js'

export const name = 'harness-acp'
export const inject = ['harnesses']

export const Config = z.object({
  name: z.string().required(),
  title: z.string().required(),
  command: z.array(z.string()).required(),
  passEnv: z.array(z.string()).default([]),
  sandboxEnv: z.object({
    'read-only': z.dict(z.string()).default({}),
    'workspace-write': z.dict(z.string()).default({}),
    'danger-full-access': z.dict(z.string()).default({}),
  }),
})

export function apply(ctx, config) {
  ctx.harnesses.register(new AcpHarness(ctx.harnesses, config))
}
