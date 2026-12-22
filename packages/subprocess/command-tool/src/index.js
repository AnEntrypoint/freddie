import { defineTool } from '@freddie/freddie-tools'
import { process } from '@freddie/freddie-runtime/process'
import z from '@freddie/schemastery'

const PLAIN_ARGUMENT = /^[\w@%+=:,./-]+$/

export const commandConfig = command => z.object({
  command: z.string().default(command),
  timeoutMs: z.number().step(1).min(1).default(120_000),
  maxOutputBytes: z.number().step(1).min(1).default(1_048_576),
  graceMs: z.number().step(1).min(1).default(3_000),
})

function commandLine(command, args) {
  return [command, ...args.map(arg => PLAIN_ARGUMENT.test(arg) ? arg : JSON.stringify(arg))].join(' ')
}

function renderAnswer({ exitCode, output, stderr }) {
  const parts = [
    output,
    stderr === '' ? '' : `[stderr]\n${stderr}`,
    exitCode === 0 ? '' : `[exit code: ${exitCode}]`,
  ]
  return parts.filter(part => part !== '').join('\n') || '(no output)'
}

export function askOutsideSandbox(ctx, tool, what) {
  ctx.on('tools/pre-execute', async (exec, next) => {
    const decision = await next()
    if (exec.name !== tool || decision.kind !== 'allow') return decision
    const { mode } = ctx.sandboxPolicy.resolve({ session: exec.agent?.session })
    if (mode === 'danger-full-access') return decision
    return { kind: 'ask', reason: `${what} outside the ${mode} sandbox of this chat` }
  })
}

export function registerCommandTool(ctx, config, { row, name, description, environment }) {
  const { command, timeoutMs, maxOutputBytes, graceMs } = config

  const locate = async (signal) => {
    try {
      return await ctx.subprocess.resolveExecutable(command, undefined, signal)
    } catch (error) {
      signal.throwIfAborted()
      throw new Error(`${command} is not installed on this computer: ${error.message}; install it, or set \`command\` in the config of the ${row} row`, { cause: error })
    }
  }

  const textOf = (stream) => {
    const { text, lossy } = stream.readFrom(0)
    if (lossy) throw new Error(`${command} answered with more than ${maxOutputBytes} bytes; ask for a smaller part`)
    return text.trimEnd()
  }

  askOutsideSandbox(ctx, name, `${command} acts`)

  ctx.tools.register(defineTool({
    name,
    description,
    timeoutMs,
    parameters: {
      args: { type: 'array', items: { type: 'string' }, required: true, description: 'The arguments of one command, one per item.' },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          exitCode: { type: 'integer', required: true },
          output: { type: 'string', required: true },
          stderr: { type: 'string', required: true },
        },
      },
      render: (_args, value) => [{ type: 'text', text: renderAnswer(value) }],
      presentationMeta: (_args, { exitCode }) => ({ exitCode }),
    },
    async execute({ args }, exec) {
      const { signal, agent } = exec
      const handle = ctx.subprocess.spawn({
        argv: [await locate(signal), ...args],
        cwd: agent?.session.header.cwd ?? process.cwd(),
        env: environment(exec),
        stdio: { stdin: 'ignore', stdout: { maxBytes: maxOutputBytes }, stderr: { maxBytes: maxOutputBytes } },
        graceMs,
        signal,
      })
      const { exitCode, signal: killedBy } = await handle.done
      signal.throwIfAborted()
      if (exitCode === null) throw new Error(`${command} was stopped by ${killedBy}`)
      return { exitCode, output: textOf(handle.collected.stdout), stderr: textOf(handle.collected.stderr) }
    },
    presentCall: ({ args }) => {
      const line = commandLine(command, args)
      return { card: 'terminal', title: line, description: line }
    },
    presentResult: (_args, { content, isError, meta }) => isError ? undefined : { card: 'terminal', output: content[0].text, exitCode: meta.exitCode },
  }))
}
