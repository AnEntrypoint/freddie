# Agent Note: the fx recorder writes each step's usage before its finish

Status: implemented

## Problem

Node's recorded session writes a `usage` chunk for each model request, between the last `block-end` and the `finish`. fx's stream carries `usage` events (and `step_end` with usage), but `FxEngine.handle` ignored them, so the fx recorder never wrote a usage chunk. This is an extra difference in the event stream after the first reply's deltas.

## Decision

`FxEngine.handle` passes fx's `usage` event to `MessageRecorder.usage`, which keeps the value and writes it as a `usage` chunk immediately before the `finish` in `flush()`. Fields are the usage fields Node carries (`inputTokens`, `outputTokens`, and `cacheReadTokens`, `cacheWriteTokens`, `reasoningTokens` when present); fx's `raw` is dropped.

## Witness

`packages/core/agent-fx/test/usage-replay.mjs` (run under fx) replays the recorded fx contract events through `FxEngine.handle` and the recorder, and checks that the message ends `block-end, usage, finish`, as every recorded Node message does (`test/fixtures/node-message-shapes.json`, from the recorded Node session). It throws on a mismatch.

## Consequences

- fx's usage covers one model request per `usage` event; the recorder writes one usage chunk per flushed message, matching Node's per-request usage.
