# Agent Note: The outage error counts every owned attempt

Status: implemented

## Problem

With the provider unreachable, a turn failed after about 66 s of `llm-retry` backoff with `did not answer after 1 attempts`. The engine hands gm-lib `retry: { attempts: 1 }` on the first model request of a step so `llm-retry` is the only retry owner, and gm-lib's outage message counts the attempts of its own loop. The log held ten `llm/retry` events for the step, so eleven requests had been sent.

## Decision

`GmEngine` counts the owned requests it sends per session for the current turn and step; `llm-retry` re-enters `engine.step` with the same turn and step, so the count rises across retries and restarts at a new step. The engine passes the requests already sent as gm-lib's `retry.priorAttempts` beside `attempts: 1`, and gm-lib adds them to the count in its outage message, so each `llm/retry` failure and the final `turn/end` error carry the true number. The count lives in the engine rather than reading `llm/retry` events, so any `agent/request-error` retry owner is counted.

## Alternatives considered

**Let gm-lib retry and drop `llm-retry` for transport failures.** It would split retry ownership and lose the durable `llm/retry` record of each wait.

**Rewrite gm-lib's message in the engine.** A first version replaced the exact `did not answer after 1 attempts` phrase. It would break silently whenever gm-lib rewords the message, so gm-lib gained `retry.priorAttempts` instead and owns the wording.

## Consequences

Verified live with `freddie --profile headless` and `DEEPSEEK_BASE_URL=http://127.0.0.1:9`: before, the run ended after 65 s with `did not answer after 1 attempts` beside ten `llm/retry` events; after, after 67 s with `did not answer after 11 attempts` on stderr and in `turn/end`. `test/engine-retry-ownership.mjs` still reaches the same pre-existing failure at its second-request case (its `headerFor` returns `undefined`), identical with the previous engine.
