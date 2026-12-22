# @freddie/freddie-agent-harness

Runs the turns of a session in a harness from [`ctx.harnesses`](../harness/README.md). The plugin answers the [`agent/engine`](../../core/agent/README.md#live-events) event of the scope it is mounted in, so an agent preset with this one row is a session of that harness. The shipped presets `claude`, `codex` and `opencode` are exactly that; choose one for a new session, or name it as the backend of a [superagent peer](../../superagent/superagent/README.md).

## Configuration

- `harness` (required): the name of the harness.
- `model`: a model of that harness. Without it the harness uses the one it is set to.

The headless profile runs its task in a harness with a patch that adds the row and takes out the rows that would add a second message to the prompt:

```yaml
- insert:
    - id: agent-harness
      name: '@freddie/freddie-agent-harness'
      config: { harness: claude }

- id: agent-instructions
  disabled: true

- id: time-context
  disabled: true

- id: tmux-context
  disabled: true

- id: tool-skill
  disabled: true
```

## Behavior

The engine has a route, `{provider: <harness>, model: <model or 'default'>}`, so [the loop](../../core/agent-loop/README.md#agent-engine-seam) assembles no system prompt, no tools and no model call for it, and the logged request header names only the route.

A turn writes the events that any turn writes: each streamed piece as `assistant/chunk`, each message as `assistant/message`, each call of the harness as `tool/call` and `tool/result`, with a step for every message. The session log is the full journal of the peer. A call that has no result when the turn ends gets an error result, and an interrupted message keeps the part that arrived.

The permission mode of the session goes to the harness. A call that the harness asks about becomes an approval of the session under the name of the harness's own tool; without a user interface that can answer, the call is declined. In `danger-full-access` every request is allowed.

A harness that is not installed, not signed in or not able to continue the conversation ends the turn with its message. Freddie itself starts and works without any harness.

## Model Experience

### Prompt of a turn

#### What the model sees

The text of every user message that the harness has not received yet, joined by blank lines: the prompt of the turn, a notice that the previous turn was stopped, and whatever plugins of the scope add. The harness adds its own system prompt, tools, project instructions and history; Freddie does not see them. The session log has the exact text, and the `harness/session` event says which messages a conversation has.

#### Token effect

Only the new messages are sent. The history and the fixed prefix are those of the harness, under the user's own account.

#### KV Cache effect

Owned by the harness. A continued conversation keeps its history as it was.

## Known Limitations and Deferred Work

- **Text only.** A prompt with an image or a file block is refused.
- **A message sent while the turn runs waits for its end.** The machine interfaces take one prompt per turn, so steering becomes the next prompt.
- **A fork continues the same conversation of the harness**, because the copy of the log names the same id. The fork and its source then both add to it.
- **Compaction is the harness's own.** `/compact` in Freddie needs a model of Freddie and does nothing for the harness.
- **The automatic title is the start of the first prompt**, unless `session-title-first-prompt-llm` has a `provider` and a `model`, because a harness serves no side calls.
