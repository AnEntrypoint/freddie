import z from '@freddie/schemastery'
import { applyReadTool, READ_LIMIT, STREAM_MIN_SIZE } from './read.js'
import { applyWriteTool } from './write.js'
import { applyEditTool } from './edit.js'
import { applyReadImageTool } from './read-image.js'
import { READ_MAX_BYTES, READ_MAX_LINE_LENGTH } from './read-render.js'
import { FsSandboxController } from './sandbox.js'
import { assertPositiveInteger } from '@freddie/freddie-values'

export const name = 'tool-fs'

export const inject = ['tools', 'fs', 'systemPrompt']

export const Config = z.object({
  readLimit: z.number().default(READ_LIMIT),
  readMaxLineLength: z.number().default(READ_MAX_LINE_LENGTH),
  readMaxBytes: z.number().default(READ_MAX_BYTES),
  readStreamMinSize: z.number().default(STREAM_MIN_SIZE),
})

export function apply(ctx, config) {
  const resolved = config
  assertPositiveInteger('tool-fs', 'readLimit', resolved.readLimit)
  assertPositiveInteger('tool-fs', 'readMaxLineLength', resolved.readMaxLineLength)
  assertPositiveInteger('tool-fs', 'readMaxBytes', resolved.readMaxBytes)
  assertPositiveInteger('tool-fs', 'readStreamMinSize', resolved.readStreamMinSize)
  applyReadTool(ctx, {
    limit: resolved.readLimit,
    maxLineLength: resolved.readMaxLineLength,
    maxBytes: resolved.readMaxBytes,
    streamMinSize: resolved.readStreamMinSize,
  })
  ctx.inject(['attachments'], (imageCtx) => {
    applyReadImageTool(imageCtx)
  })
  const sandbox = new FsSandboxController(ctx)
  applyWriteTool(ctx, sandbox)
  applyEditTool(ctx, sandbox)
}
