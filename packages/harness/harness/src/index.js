import { Service } from '@freddie/cordis'
import z from '@freddie/schemastery'
import { process } from '@freddie/freddie-runtime/process'
import { HarnessError } from './error.js'
import { LineProcess } from './process.js'

export { HarnessError } from './error.js'
export { JsonRpc } from './rpc.js'
export { HARNESS_SESSION_EVENT, conversationOf, enterConversation } from './conversation.js'

export default class Harnesses extends Service {
  static inject = ['subprocess']

  static Config = z.object({
    graceMs: z.natural().min(1).default(5_000),
    maxErrorBytes: z.natural().min(1).default(8_192),
  })

  registered = new Map()

  constructor(ctx, config) {
    super(ctx, 'harnesses')
    this.config = config
  }

  register(harness) {
    if (this.registered.has(harness.name)) throw new HarnessError(`harness ${harness.name} is already registered`, 'HARNESS_TAKEN')
    return this.ctx.effect(() => {
      this.registered.set(harness.name, harness)
      return () => { this.registered.delete(harness.name) }
    }, `harnesses.register(${harness.name})`)
  }

  get(name) {
    const harness = this.registered.get(name)
    if (harness === undefined) throw new HarnessError(`no harness named ${name}; harnesses: ${[...this.registered.keys()].join(', ') || 'none'}`, 'UNKNOWN_HARNESS')
    return harness
  }

  async list() {
    return Promise.all([...this.registered.values()].map(async harness => ({
      name: harness.name,
      title: harness.title,
      ...await this.programOf(harness).then(() => ({ installed: true }), error => ({ installed: false, problem: error.message })),
    })))
  }

  async programOf(harness, signal) {
    const [program] = harness.command
    try {
      return await this.ctx.subprocess.resolveExecutable(program, undefined, signal)
    } catch (error) {
      signal?.throwIfAborted()
      throw new HarnessError(`${harness.title} is not installed on this computer: ${error.message}; install it and sign in, or set the command of its plugin row`, 'NOT_INSTALLED')
    }
  }

  async open(harness, { args, dir, env, signal }) {
    const program = await this.programOf(harness, signal)
    const passed = harness.passEnv.filter(name => process.env[name] !== undefined).map(name => [name, process.env[name]])
    return new LineProcess(this.ctx.subprocess.spawn({
      argv: [program, ...harness.command.slice(1), ...args],
      cwd: dir,
      env: { ...Object.fromEntries(passed), ...env },
      stdio: { stdin: 'pipe', stdout: 'pipe', stderr: { maxBytes: this.config.maxErrorBytes } },
      graceMs: this.config.graceMs,
      ...signal === undefined ? {} : { signal },
    }), harness.title, this.config.graceMs)
  }
}
