# Agent Note: Engine requests carry pruned tool results

Status: implemented

## Problem

Between model replies of one engine step, the loop handed the engine a fresh history only when `deriveMessages()` returned a different number of messages than before the pre-step. A summary changes the count; the tool-result pruner does not: it rewrites a long result in place and logs `compaction/prune`. The engine therefore kept sending its own copy of the full result for the rest of the tool loop, while the log said the model saw the pruned one. That broke "model-visible means logged" and made pruning save nothing until the turn ended.

A real headless session with a 14,000-token context showed it. The model read a 400-row file of random tokens, the log recorded the prune of that result at the next step boundary, and the model's next reply still quoted row 200's token, which lay inside the pruned span, as "visible in my context".

## Decision

`enterStep` always returns the history re-derived from the log after the pre-step, and the engine replaces its message list with it at every model step after the first. The request after a step boundary is the request the loop would build from the log, the same rule the loop applies between its own steps.

## Alternatives considered

**Compare the derived history with the engine's copy.** Equal content converts to equal requests either way, and a comparison costs as much as the conversion it would skip.

**Have the pruner bump a revision the engine checks.** Every compaction strategy that rewrites in place would have to remember to do it; deriving from the log needs no such cooperation.

## Consequences

Pruning takes effect at the next model request inside a tool loop, and each such request is reconstructable from the log. Verified live in `freddie --profile headless` with a `--patch` giving the model a 14,000-token context: before, the model quoted the pruned row's token from the stale full result; after, it said the middle of the result had been pruned from its context, re-read rows 198 to 202 and returned the token. `apps/cli/test/compaction-turn.js` and `subagent-bounds.js` still match their recordings.
