# Agent Note: fx recorder streams assistant deltas as they arrive

Status: implemented

## Problem

On the fx runtime the web session stream diverged from Node's at its first model reply. Node's events.mux carried the reply as many `assistant/chunk` events, one per provider delta, with `block-end` and `usage` after each block. fx sent a few chunks, then one `assistant/message`. The cause was in freddie, not in the provider: `MessageRecorder` in `packages/core/agent-fx/src/recorder.js` buffered every block of a step and wrote them all in `flush()`, after the whole reply had streamed. Each block became one `block-start`, one delta holding the whole text or arguments, and a `finish`, with no `block-end`.

## Decision

The recorder writes each delta as its `assistant/chunk` as soon as the engine receives it. A block opens with `block-start` on its first delta, extends with each `text-delta` or `reasoning-delta`, and closes with `block-end` (carrying the whole block) when its kind changes, a tool starts, or the message is flushed. A tool call writes `block-start`, one `tool-call-delta` with its full arguments, and `block-end` at once. `flush()` closes any open block, writes the `finish` chunk and the `assistant/message`, and resets the per-message state. The message assembled from the chunks is unchanged, so the stored message and the claim path for tool results behave as before.

## Witness

- `packages/core/agent-fx/test/recorder-replay-run.mjs` replays the recorded Node reply (`test/fixtures/node-recorded-reply.json`, with the packed `tool-call-chunks` rows expanded) through the recorder under fx, with no model call. With this recorder: text deltas match Node exactly, tool-call names, ids and arguments match after JSON normalization, and every `block-start` has a `block-end`. With the recorder before this change, the same replay gives no `block-end`, which is the fx shape in the recorded session log.
- `packages/core/agent-fx/test/recorder-live-probe.mjs`: two text deltas are visible as chunks before `flush()`. The previous recorder emits nothing until `flush()`.

## Alternatives considered

- Matching Node's chunk counts by emitting synthetic deltas. Rejected: it would invent stream granularity the provider did not send.
- Changing the provider translator. Rejected: the translator already streams per delta on Node; the buffering was in the fx-side recorder.

## Consequences

- Tool-call arguments still arrive as one `tool-call-delta`, because the fx engine receives a complete `tool_start` input. Node's stream carries the arguments in 19 and 29 pieces for the reference reply. Exposing argument deltas needs the fx JS agent events to carry them (fx has `tool_input_delta` on the Zig side, not in the JS event stream); that is an fx change.
- No `usage` chunk is written on the fx path, because the fx engine does not expose usage to the recorder.
- `test/engine.mjs` fails on its third case (a tool call matched by name when fx gives no execution id) with the previous recorder as well, so that failure predates this change.
