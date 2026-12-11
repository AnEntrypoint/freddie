# Agent Note: the fx engine logs each step's header through the loop

Status: implemented

## Problem

On the fx path the loop built the request header once per turn and passed it to the engine. fx runs the later steps of a turn internally, so the fx engine's step-boundary hook reused that first header and never recomputed it. The recorded fx session had one `request/header` (`initial`) while the Node loop logs `initial` then `change` when the request changes (the second request carries an explicit reasoning effort). The logged header therefore did not describe the request fx sent for step 2, which breaks "model-visible ⟺ logged".

## Decision

The loop passes the engine a `headerFor(fxStep)` callback that runs `buildRequest` for the next step. `buildRequest` already logs `initial` and `change` with the loop's own rule (`headerEquals`). The fx engine's step-boundary hook calls it after compaction, in place of its own header write. The engine no longer compares headers itself, and the loop no longer passes the first header to the engine.

## Witness

- `packages/core/agent-fx/test/engine.mjs` under fx: `agent-fx: 9 cases pass`.
- `packages/core/agent-fx/test/request-header-replay.mjs` under fx: the recorded Node headers replay to `initial, change` (matches the Node recording) with the loop's rule.
- The live Node control on this tree passes (ALPHA, BETA, GAMMA) and logs `initial, change`, unchanged.
- The live fx capture cannot run on fx's current head (dd15d1ba1): the custom-provider curl route needs an injected runner, which the fx freddie path does not supply, so the turn fails with `fetch failed`. This is fx's, recorded in the queue; the fx-side header check is pending that fix.

## Consequences

- Each fx step's request header is logged when it changes, as on the Node path.
