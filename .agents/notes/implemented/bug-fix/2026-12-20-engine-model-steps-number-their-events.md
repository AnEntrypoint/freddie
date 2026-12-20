# Agent Note: Engine model steps number their tool events and step closes

Status: implemented

## Problem

The agent loop hands a whole step to `agentEngine.step()`, and the gm engine runs several model replies inside it, writing `step/end` and `step/start` for steps `step + 1`, `step + 2` and so on between replies. The loop never learned those numbers. Its `runToolCall` and `compact` callbacks closed over the step it started, so every `tool/call` and `tool/result` after the first reply was logged under step 1, and the `agent/pre-step` waterfall between replies saw step 1. Its `finally` then wrote `step/end` for step 1 after the engine had opened a later step, leaving that step open in the log, and a steering message that arrived during the step started a second `step/start` with an engine-used number (a live web turn logged `step/start {step: 2}` twice). Anything that groups the log by step (the UI, consumed-work accounting, compaction positions, `committedHere` retry checks) read the wrong step.

## Decision

The engine passes the model step it is running: `runToolCall(block, signal, step)` and `enterStep(step)`, where `enterStep` receives the step about to start (it was `compact(step)` until [injected input reached the next reply](2026-12-20-engine-steps-claim-steering-and-injected-context.md)). The loop closes the step from the session log, its authoritative record: `closeOpenStep(turn)` finds the turn's latest `step/start` or `step/end`, appends `step/end` only when that step is still open, and sets `phase.step` to it, so a following loop step continues the numbering.

## Alternatives considered

**Return the last step number from `engine.step()`.** A step that throws (abort, provider failure in a later reply) returns nothing, and the loop's `finally` must still close the step that is open.

**Move step transitions into the loop through a new `advanceStep` callback.** It splits the engine's reply loop across two packages for no consumer that needs it; the log already records every transition the engine makes.

**Track the step through `headerFor(step)`.** The header callback runs before the engine writes `step/start`, so an abort between the two would close a step that never opened.

## Consequences

- Every `tool/call`, `tool/result` and `step/end` carries the model step it belongs to, and step numbers within a turn are unique and consecutive.
- The loop's step close is idempotent with the engine's: a step the engine already closed is not closed twice.

## Verification

A headless `TOOLS` turn against the stub provider (five model replies) logged `tool/call` steps 1,1,1,1 and a final `step/end {step: 1}` before the change, and 1,2,3,4 with `step/end {step: 5}` after. A web turn of three replies steered with `session.prompt { mode: 'steer' }` logged `step/end {step: 1}` after step 3 and then `step/start {step: 2}` again before; after, it logged `step/end {step: 3}` and `step/start {step: 4}`. `subagent-bounds`, `compaction-turn` and `session-delete` still match.
