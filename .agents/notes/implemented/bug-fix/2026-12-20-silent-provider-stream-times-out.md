# Agent Note: A silent provider stream times out

Status: implemented

## Problem

gm-lib's provider client has no idle timeout, and the engine's transport is plain `fetch`. A provider or proxy that accepted the request and then sent nothing more held the turn forever: against a local endpoint that streamed one reasoning chunk and stopped, `freddie --profile headless "Reply with exactly: pong"` was still waiting when it was killed after 240 s, and an endpoint that never sent headers did the same. A one-shot CI run on such a connection never ends, and an interactive user only gets out with Ctrl-C.

## Decision

`agent-gm` wraps its transport with `idleTimeout(transport, streamIdleTimeoutMs)`. A timer runs from the request until the response headers and then from each body chunk to the next. When it fires, the request's own abort controller aborts with `the provider sent no data for <s> s; the connection was dropped` and the wrapped body errors with the same message. gm-lib then reports a broken stream or, before headers, an outage, the engine's probe classifies both as `TRANSPORT`, and `llm-retry` retries the step unless it already committed part of the reply. `streamIdleTimeoutMs` is an `agent-gm` config field, default 120 s, because the right bound depends on the provider and its time to first token.

## Alternatives considered

**A total request deadline.** A long reasoning reply that keeps streaming is healthy; only silence indicates a dead connection.

**Add the timeout to gm-lib.** gm-lib is pinned and owned outside this repository; the transport wrapper is the seam freddie already uses for `thinkingOff`.

## Consequences

A dead connection ends a turn after the idle bound and the retry budget instead of never. A reply whose reasoning pauses longer than the bound is cut and, because part of it was recorded, not retried. Verified live with `--patch` setting the bound to 4 s against a local endpoint on port 19603 that streams one chunk and stalls: before, the run hung until killed; after, it exited 1 at once with `TRANSPORT: … broke the stream before the reply finished (the provider sent no data for 4 s; …)`. Against an endpoint that never answers, it exited after 108 s with `did not answer after 11 attempts (the provider sent no data for 4 s; …)`. A real-model task with the default bound still completed in 7 s.
