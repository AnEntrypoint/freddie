# Agent Note: the fx engine records a tool call only from fx's tool_start

Status: implemented

## Problem

`packages/core/agent-fx/test/engine.mjs` had three failing cases that the earlier recorder work left behind (the run stopped at the first, so later cases were never reached):

1. A tool call matched by name when fx gives no execution id was recorded twice, once from `tool_start` and once from the tool callback with an undefined id, so the call handed to freddie had no id.
2. A tool call that arrives with no `tool_start` was recorded by the tool callback instead of being refused.
3. `splitPrompt` took only the last user message as the prompt input, so consecutive trailing user messages were not joined.

## Decision

- The tool callback in `engine.js` no longer records a tool call. Only fx's `tool_start` creates the tool-call block; the callback flushes the message and claims the block by execution id, or by name when fx gives none. A call with no `tool_start` finds no block and is refused.
- `splitPrompt` takes the trailing run of plain user messages as the input, joined by a blank line, and the earlier messages as context.

## Witness

`node`-free: `packages/core/agent-fx/test/engine.mjs` runs under fx (`fx js --permission-mode auto engine.mjs`) and reports `agent-fx: 9 cases pass`. The recorder and header replays (`recorder-replay-run.mjs`, `request-header-replay.mjs`) still pass under fx on the recorded Node and fx sessions.

## Consequences

- Each tool call in the stream is recorded once, from `tool_start`, in the order fx emits it.
