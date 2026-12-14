# Agent Note: the default model retry budget is ten retries

Status: implemented

## Problem

The default normal retry policy allowed five retries with backoff from 500 ms to 10 s, about 20 s of waiting in all. A brief network or provider outage in a browser seat ended the turn with `TRANSPORT: network or provider outage ... did not answer after 1 attempts`, and the user had to resend the prompt by hand. A single failed request was reported as a failed turn.

## Decision

`DEFAULT_MAX_RETRIES` in `freddie-llm`'s retry policy is ten. Backoff stays exponential (500 ms doubling, capped at 10 s, 10 percent jitter), so ten retries wait about 65 s before the turn fails. Policies that set `maxRetries` explicitly are unchanged; the retryable codes are unchanged.

`agent-gm` still pins gm-lib to one attempt on a step's first request, so `llm-retry` stays the only retry owner there. The "after 1 attempts" wording in the final failure counts gm-lib's attempts inside the last retry turn, not the number of retries performed.

## Witness

Headless CLI against a refused local port: the turn failed after 1 m 2 s, matching ten exponential waits (0.5, 1, 2, 4, 8, then five of 10 s). `resolveRetryPolicy(undefined)` and the schema default both report `maxRetries` 10.

## Alternatives considered

**Always mode.** Retries forever; a dead key or endpoint would never surface a failure.

**Raise gm-lib's own attempts as well.** gm-lib's retry covers only the later requests of a step; the first-request path is what a failed turn goes through, so the budget belongs in `llm-retry`.
