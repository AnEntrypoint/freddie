import { HarnessError, conversationOf, enterConversation } from '@freddie/freddie-harness'
import { CallId } from '@freddie/freddie-llm'
import { effectiveSandboxMode } from '@freddie/freddie-sandbox'
import { TurnRecorder } from './recorder.js'

function promptOf(messages, title) {
  const blocks = messages.flatMap(message => message.content)
  const other = blocks.find(block => block.type !== 'text')
  if (other !== undefined) throw new HarnessError(`${title} takes text from Freddie, and this message has a block of type ${other.type}`, 'TEXT_ONLY')
  return blocks.map(block => block.text).join('\n\n')
}

export class HarnessEngine {
  inputModalities = ['text']

  constructor(ctx, { harness, model }) {
    this.ctx = ctx
    this.harness = harness
    this.model = model
    this.route = { provider: harness, model: model ?? 'default' }
  }

  sandboxOf(session) {
    const mode = effectiveSandboxMode(session.events) ?? this.ctx.get('sandboxPolicy')?.defaultMode
    if (mode === undefined) throw new HarnessError('no sandbox policy is mounted, so the permissions of the harness are unknown', 'NO_SANDBOX_POLICY')
    return mode
  }

  async approve(agent, sandbox, signal, { callId, toolName, reason }) {
    if (sandbox === 'danger-full-access') return true
    const outcome = await this.ctx.get('approval')?.request({ agent, toolName, callId: CallId(callId), reason, signal })
    return outcome === 'allowed-once'
  }

  async step({ agent, turn, step, session, signal }) {
    const harness = this.ctx.harnesses.get(this.harness)
    const { id, waiting } = conversationOf(session.events, harness.name)
    const prompt = promptOf(waiting, harness.title)
    const sandbox = this.sandboxOf(session)
    const recorder = new TurnRecorder({ session, turn, step, source: this.route })
    try {
      const ending = await harness.run({
        dir: session.header.cwd,
        id,
        model: this.model,
        prompt,
        sandbox,
        signal,
        sink: {
          entered: conversation => enterConversation(session, { harness: harness.name, id: conversation }),
          text: (kind, delta) => recorder.text(kind, delta),
          message: () => recorder.message(),
          calls: calls => recorder.calls(calls),
          result: result => recorder.result(result),
          usage: usage => recorder.usage(usage),
          approve: request => this.approve(agent, sandbox, signal, request),
        },
      })
      recorder.finish()
      return ending
    } catch (error) {
      recorder.interrupt()
      signal.throwIfAborted()
      throw error
    }
  }
}
