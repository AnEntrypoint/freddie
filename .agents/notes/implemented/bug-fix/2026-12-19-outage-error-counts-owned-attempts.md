# Agent Note: The outage error counts every owned attempt

Status: implemented

## Problem

With the provider unreachable, a turn failed after about 66 s of `llm-retry` backoff with `did not answer after 1 attempts`. The engine hands gm-lib `retry: { attempts: 1 }` on the first model request of a step so `llm-retry` is the only retry owner, and gm-lib's outage message counts the attempts of its own loop. The log held ten `llm/retry` events for the step, so eleven requests had been sent.

## Decision

`GmEngine` counts the owned requests it sends per session for the current turn and step; `llm-retry` re-enters `engine.step` with the same turn and step, so the count rises across retries and restarts at a new step. `AttemptProbe` replaces gm-lib's single-attempt phrase with that count when it classifies the failure, so each `llm/retry` failure and the final `turn/end` error carry the true number. The count lives in the engine rather than reading `llm/retry` events, so any `agent/request-error` retry owner is counted.

## Alternatives considered

**Let gm-lib retry and drop `llm-retry` for transport failures.** It would split retry ownership and lose the durable `llm/retry` record of each wait.

**Change the message in gm-lib.** Right long term: `outageError` should take the attempt number from its caller, or omit the count when the caller owns retry. Until gm-lib does, the replacement is limited to its exact `did not answer after 1 attempts` phrase and leaves any other text unchanged.

## Consequences

Verified live with `freddie --profile headless` and `DEEPSEEK_BASE_URL=http://127.0.0.1:9`: before, the run ended after 65 s with `did not answer after 1 attempts` beside ten `llm/retry` events; after, after 67 s with `did not answer after 11 attempts` on stderr and in `turn/end`. `test/engine-retry-ownership.mjs` still reaches the same pre-existing failure at its second-request case (its `headerFor` returns `undefined`), identical with the previous engine.
