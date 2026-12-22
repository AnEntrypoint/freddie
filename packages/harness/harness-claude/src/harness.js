import { HarnessError } from '@freddie/freddie-harness'
import { savedConversations } from './saved.js'

const ARGS = [
  '--print', '--verbose',
  '--input-format', 'stream-json',
  '--output-format', 'stream-json',
  '--include-partial-messages',
  '--permission-prompt-tool', 'stdio',
  '--disallowedTools', 'AskUserQuestion',
]

const PERMISSIONS = {
  'read-only': ['--permission-mode', 'default'],
  'workspace-write': ['--permission-mode', 'acceptEdits', '--settings', JSON.stringify({ sandbox: { enabled: true, autoAllowBashIfSandboxed: true } })],
  'danger-full-access': ['--permission-mode', 'default'],
}

function textOf(content) {
  if (typeof content === 'string') return content
  return (content ?? []).map(block => block.type === 'text' ? block.text : `[${block.type}]`).join('\n')
}

function usageOf(raw) {
  return {
    inputTokens: raw.input_tokens ?? 0,
    outputTokens: raw.output_tokens ?? 0,
    cacheReadTokens: raw.cache_read_input_tokens ?? 0,
    cacheWriteTokens: raw.cache_creation_input_tokens ?? 0,
  }
}

class ClaudeTurn {
  calls = []
  usage = {}

  constructor(child, sink) {
    this.child = child
    this.sink = sink
  }

  flushCalls() {
    if (this.calls.length > 0) this.sink.calls(this.calls)
    this.calls = []
  }

  receive(message) {
    if (message.parent_tool_use_id != null) return undefined
    switch (message.type) {
      case 'system':
        if (message.subtype === 'init') this.sink.entered(message.session_id)
        return undefined
      case 'stream_event':
        this.stream(message.event)
        return undefined
      case 'assistant':
        for (const block of message.message.content) if (block.type === 'tool_use') this.calls.push({ id: block.id, name: block.name, input: block.input })
        return undefined
      case 'user':
        this.flushCalls()
        if (Array.isArray(message.message.content)) {
          for (const block of message.message.content) if (block.type === 'tool_result') this.sink.result({ id: block.tool_use_id, text: textOf(block.content), isError: block.is_error === true })
        }
        return undefined
      case 'control_request':
        this.flushCalls()
        this.control(message.request).then(
          response => this.child.write({ type: 'control_response', response: { subtype: 'success', request_id: message.request_id, response } }),
          error => this.child.write({ type: 'control_response', response: { subtype: 'error', request_id: message.request_id, error: error.message } }),
        )
        return undefined
      case 'result':
        this.flushCalls()
        return message
      default:
        return undefined
    }
  }

  stream(event) {
    switch (event.type) {
      case 'message_start':
        this.usage = event.message.usage ?? {}
        return
      case 'content_block_delta':
        if (event.delta.type === 'text_delta') this.sink.text('text', event.delta.text)
        else if (event.delta.type === 'thinking_delta') this.sink.text('reasoning', event.delta.thinking)
        return
      case 'message_delta':
        this.usage = { ...this.usage, ...event.usage }
        return
      case 'message_stop':
        this.sink.usage(usageOf(this.usage))
        if (this.calls.length > 0) this.flushCalls()
        else this.sink.message()
        return
      default:
    }
  }

  async control(request) {
    if (request.subtype !== 'can_use_tool') throw new Error(`${request.subtype} is not supported`)
    const allowed = await this.sink.approve({
      callId: request.tool_use_id,
      toolName: request.tool_name,
      reason: [request.decision_reason, request.input.command ?? request.input.file_path ?? JSON.stringify(request.input)].filter(Boolean).join(': '),
    })
    return allowed ? { behavior: 'allow', updatedInput: request.input } : { behavior: 'deny', message: 'This call was not approved.' }
  }
}

export class ClaudeHarness {
  name = 'claude'
  title = 'Claude Code'

  constructor(harnesses, config) {
    this.harnesses = harnesses
    this.command = config.command
    this.passEnv = config.passEnv
  }

  async run({ dir, id, model, prompt, sandbox, signal, sink }) {
    const child = await this.harnesses.open(this, {
      dir,
      signal,
      args: [
        ...ARGS,
        ...PERMISSIONS[sandbox],
        ...id === undefined ? [] : ['--resume', id],
        ...model === undefined ? [] : ['--model', model],
      ],
    })
    try {
      child.write({ type: 'user', message: { role: 'user', content: [{ type: 'text', text: prompt }] }, parent_tool_use_id: null, session_id: id ?? '' })
      const turn = new ClaudeTurn(child, sink)
      for await (const message of child.messages()) {
        const result = turn.receive(message)
        if (result === undefined) continue
        if (result.is_error) throw new HarnessError(result.result ?? result.errors?.join('; ') ?? result.subtype, 'TURN_FAILED')
        return { kind: result.stop_reason === 'max_tokens' ? 'max-tokens' : 'completed' }
      }
      throw await child.ended()
    } finally {
      await child.close()
    }
  }

  sessions({ dir, limit }) {
    return savedConversations(dir, limit)
  }
}
