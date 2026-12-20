# Agent Note: The gm engine records a cancelled reply's prefix

Status: implemented

## Problem

The agent-loop contract says a cancelled stream appends its delivered text and reasoning as an `assistant/message` with `interrupted: true`, so the next request contains what the user saw ([decision](../architecture/2026-08-10-cancelled-stream-prefix-finalize.md)). The loop's own model-request body did that, but it was deleted when every turn moved to the gm engine (`9daf440e`), and `GmEngine.step` never took it over: on abort, `callModel` rejected and the chunks stayed in the log with no message. A real-model run that stopped a turn after 40 reasoning chunks logged chunks between the prompt (seq 7) and the aborted `turn/end` (seq 58) but no message; `deriveMessages()` held the user's prompt and nothing after it, while the Web chat still rendered the streamed prefix.

## Decision

`MessageRecorder.interrupt()` appends `BlockAssembler.interruptedBlocks()` (closed and open text and reasoning blocks with content, in stream order) as the step's `assistant/message` with `interrupted: true`, `surfaceOp: 'append'` and the logged chunk seqs. `GmEngine.step` calls it when `callModel` rejects with the turn's signal aborted, then rethrows, so the append precedes the loop's `step/end` and aborted `turn/end`. Tool-call deltas are dropped, as before, because the calls never dispatched; an empty prefix appends nothing; provider failures still commit nothing.

## Alternatives considered

**Assemble the prefix in `deriveMessages()`.** Rejected for the same reason as in the original decision: the log would have no authoritative message for it.

## Consequences

The same real-model run after the change logs seq 54 `assistant/message` with `interrupted: true`, the reasoning prefix and 40 cited chunks, and the next request carries it. Stopping a turn still gives the model no explicit statement that the user stopped it; [the stopped-turn notice](2026-12-20-stopped-turn-notice.md) adds that.
