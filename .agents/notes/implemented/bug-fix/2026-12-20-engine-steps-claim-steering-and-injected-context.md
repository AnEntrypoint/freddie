# Agent Note: Engine steps claim steering and injected context

Status: implemented

## Problem

The agent loop hands a whole step to `agentEngine.step()`, and the gm engine runs every model reply of a tool loop inside that one call. Between replies it only ran the `agent/pre-step` waterfall with no messages, for compaction, and discarded what the waterfall entered. The `next-step` inbox was claimed only when `engine.step()` returned, that is, once the model stopped calling tools. Everything routed there waited for the end of the tool loop: `steer()` input, `agent.inject()` context, subagent reports and settlement notices, background job notices, and the additional contexts tools attach to results (the repeat-tool reminder among them).

A real headless Team session showed the cost. The lead spawned two teammates and called `wait_agent` five times while they worked. Both teammates called `report` within a minute, and the reports were spliced into the lead's `next-step` inbox (seq 624 and 652), but the lead's model never saw them: it kept waiting, listing agents and reading the child sessions with `session_search`, then gave its final answer, and only then did the reports enter (seq 1994). It answered a second time to say the reports had arrived late and that `wait_agent` was broken.

## Decision

The engine's between-replies callback is `enterStep(step)`, and the loop implements it with the same pre-step it uses for its own steps: claim the `next-step` inbox, run `agent/pre-step` with the claimed messages and the runtime-context projection, and append each entered message as `user/message`. It returns `{ kind: 'enter', messages }` with the history re-derived from the log, and the engine continues from it ([always, not only when the message count changed](2026-12-20-engine-requests-carry-pruned-results.md)). A rejected pre-step returns `{ kind: 'reject' }` and the engine ends the step as `blocked`, which the loop records like a rejection between its own steps. The engine now writes `step/start` before calling `enterStep`, so entered messages and compaction events belong to the step they open, as in the loop; an abort inside the callback leaves the step open and the loop's `closeOpenStep` closes it.

## Alternatives considered

**Have the engine return after every reply and let the loop drive each step.** It would move gm-lib's reply loop back into the loop package, which [the engine seam](../architecture/2026-11-28-agent-engine-seam-for-fx-agent.md) deliberately kept out.

**Claim the inbox but keep `step/start` after the callback.** Entered `user/message` events would then sit between `step/end` and `step/start`, outside any step, unlike every message the loop enters.

## Consequences

Steering and injected context reach the next model request inside a tool loop. Each reply now also gets the runtime-context projection and the time-context refresh that loop steps get, when they changed. Verified live in `freddie --profile headless` with a lead and two teammates: before, the reports entered only after the lead's final answer; after, each report entered right after the `wait_agent` call during which it arrived, and the lead answered once with both numbers. The scripted engine test covers forwarded messages and the rejected step; `apps/cli/test/compaction-turn.js` records `step/start` before the compaction bracket.
