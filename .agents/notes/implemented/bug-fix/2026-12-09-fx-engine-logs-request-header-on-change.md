# Agent Note: the fx engine logs a request header only when it changes

Status: implemented

## Problem

The fx engine wrote `request/header` at every step boundary with reason `step`, so the recorded fx session had one header per step even when the request was unchanged. Node's agent loop writes a header only when there is no baseline or the header differs from the baseline (reasons `initial` and `change`). Recorded logs: the fx run wrote `initial, step, step`; the Node run wrote `initial, change`. In the events.mux order this is an extra frame on fx after the first model reply's chunk stream.

## Decision

`packages/core/agent-fx/src/engine.js` writes the header in `beforeStep` only when `shouldLogHeader(session.requestHeader(), header)` holds, using `headerEquals` from `@freddie/freddie-session` as the agent loop does, and with reason `change`.

## Witness

`packages/core/agent-fx/test/request-header-replay.mjs` replays the header sequence of each recorded session through `shouldLogHeader` under fx, with no model call. Fixture: `test/fixtures/recorded-request-headers.json`.
- Node recorded `initial, change`; the rule replays `initial, change`.
- fx recorded `initial, step, step`; the rule replays `initial`.

## Alternatives considered

- Keep the per-step write and drop it from the events stream on the web side. Rejected: the write is the wrong fact; a header that has not changed is not a new request header.

## Consequences

- The first divergent event in the recorded logs after the stream fix is the reasoning block at log index 16. Its cause is the request, not the emitter: the Node run's first request carried an explicit reasoning effort (adapter default off), while the fx run's came from the adapter default (adapter default on). Both send high effort; the model's reply differed. Not changed here.
- `test/engine.mjs` still fails on its third case (a tool call matched by name when fx gives no execution id); that failure predates this change.
