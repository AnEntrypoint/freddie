# Agent Note: freddie runs its agent turns in-process through gm-lib

Status: implemented

## Problem

Freddie's agent engine was fx's agent (`fx:host/agent`), reached through the fx binary, with a re-exec guard, an fxAgent injection and a runtime install branch that all assumed fx. fx is stopped and no longer developed.

## Decision

- `packages/core/agent-fx` is `packages/core/agent-gm` (`@freddie/freddie-agent-gm`). It provides `ctx.agentEngine` as `GmEngine`, which runs each model reply as one gm-lib `callModel` in-process, streams text and reasoning through the recorder, runs the freddie tools through the loop's `runToolCall`, and feeds results back. Step hooks (step end, compaction, header, step start) run between model replies.
- The CLI no longer injects `fxAgent`, selects the fx runtime, or skips the proxy install and the expose-internals re-exec for the fx host. Runtime selection is always the Node install.
- The fx-only tests are removed. The recorder replays remain and need the workspace package links (`pnpm install`) to run under Node.

## Witness

- A live web turn on the Node profile through the gm-lib engine writes ALPHA, BETA, GAMMA (`/workspace/tmp/freddie-item1/p23-node-ws`).
- Its events.mux frames against the Node control (`p22-node`): the same event keys (block, delta, usage, finish, step, message, tool call and result, projection). The counts differ because the model made one extra read after an error result, and by reasoning and text volume.
- gm-lib gaps are recorded in gm-lib's queue with the evidence.

## Consequences

- `fx.importmap.json` and the manifest generators still list the old names; `gen-fx-importmap.js` and `sync-package-manifest.js` did not run cleanly under Node here and are a follow-up.
- Remaining fx references are in runtime install code under `packages/util/runtime` and in historical notes.
