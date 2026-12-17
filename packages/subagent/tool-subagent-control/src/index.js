import { defineTool } from '@freddie/freddie-tools'
import { SessionId } from '@freddie/freddie-session'

export const name = 'tool-subagent-control'
export const inject = ['tools', 'subagents', 'agents']

export function apply(ctx) {
  ctx.tools.register(defineTool({
    name: 'send_message',
    description:
      'Send a message to a background subagent by its subagent id, continuing the same conversation. It '
      + 'becomes the subagent\'s next turn: if it is still working, the message waits until its current turn '
      + 'finishes, so it cannot redirect work already underway. This call returns no answer from the '
      + 'subagent — only confirmation that the message was delivered — so use it to give it more work. A '
      + 'failure means the message was NOT delivered.',
    parameters: {
      subagent_id: {
        type: 'string',
        required: true,
        description: 'The subagent id returned when the background subagent was started.',
      },
      message: {
        type: 'string',
        required: true,
        description: 'The message to deliver to the subagent.',
      },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          messageId: { type: 'string', required: true },
        },
      },
      render: (args, _value) => [{
        type: 'text',
        text: `message queued as the next turn for subagent ${args.subagent_id}`,
      }],
    },
    async execute(args, exec) {
      const parent = exec.agent
      if (!parent) {
        throw new Error('send_message requires a calling agent (exec.agent was undefined)')
      }
      if (args.message.trim() === '') throw new Error('message must not be empty: say what the subagent should do next')
      const message = [{ type: 'text', text: args.message }]
      const messageId = await ctx.subagents.followup(
        parent,
        SessionId(args.subagent_id),
        message,
        {
          source: { kind: 'coordinator', form: 'relay', senderSessionId: parent.id },
          signal: exec.signal,
        },
      )
      return { messageId }
    },
  }))

  ctx.tools.register(defineTool({
    name: 'close_agent',
    description:
      'Close a background subagent you started and no longer need, by its subagent id. A closed subagent '
      + 'stops any turn in progress, no longer counts toward the limit on open subagents, and is hidden '
      + 'from list_agents unless you pass include_closed. Its conversation is kept: send_message to a closed '
      + 'subagent reopens it, if the limit on open subagents allows. Close subagents whose work is done '
      + 'instead of starting new ones beside them. Closing a subagent that is already closed is an accepted no-op.',
    parameters: {
      subagent_id: {
        type: 'string',
        required: true,
        description: 'The subagent id returned when the background subagent was started.',
      },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          closed: { type: 'boolean', required: true },
        },
      },
      render: (args, _value) => [{
        type: 'text',
        text: `closed subagent ${args.subagent_id}`,
      }],
    },
    async execute(args, exec) {
      const parent = exec.agent
      if (!parent) {
        throw new Error('close_agent requires a calling agent (exec.agent was undefined)')
      }
      await ctx.subagents.retire(parent, SessionId(args.subagent_id), { signal: exec.signal })
      return { closed: true }
    },
  }))
  ctx.tools.register(defineTool({
    name: 'interrupt_agent',
    description:
      'Request cancellation of a background agent\'s current turn by its agent id. The target may be your '
      + 'direct child or a deeper agent created under you. Only the current turn stops: messages already '
      + 'queued for the agent stay parked until a later send_message, agents it started keep running, and '
      + 'the agent itself stays available for follow-ups. This call returns as soon as the stop request is '
      + 'accepted, so the target may keep running briefly; interrupting an agent that already finished is '
      + 'an accepted no-op.',
    parameters: {
      agent_id: {
        type: 'string',
        required: true,
        description: 'The agent id of the running agent to interrupt.',
      },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          accepted: { type: 'boolean', required: true },
        },
      },
      render: (args, _value) => [{
        type: 'text',
        text: `interrupt requested for agent ${args.agent_id}`,
      }],
    },
    execute(args, exec) {
      const caller = exec.agent
      if (!caller) {
        throw new Error('interrupt_agent requires a calling agent (exec.agent was undefined)')
      }
      const target = SessionId(args.agent_id)
      if (ctx.agents.get(target) === undefined && ctx.get('sessions')?.get(target) === undefined) {
        throw new Error(`no agent with id "${args.agent_id}"; list_agents shows the ids you can interrupt`)
      }
      ctx.subagents.interrupt(target, { kind: 'ancestor', agent: caller })
      return Promise.resolve({ accepted: true })
    },
  }))
}
