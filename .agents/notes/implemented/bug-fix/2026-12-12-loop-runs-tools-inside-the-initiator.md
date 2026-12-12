# Agent Note: the agent loop runs its tool calls and engine callbacks inside the agent initiator

Status: implemented

## Problem

The agent's tool execution needs the current initiator (`agents.requireInitiator`). The initiator lives in an `AsyncLocalStorage`. Under the gm runtime, the streaming model route (non-streaming, then streaming through the curl route) ran the loop's tool execution and the fx engine's step hooks in a context without the initiator, so each turn ended with `no initiating agent is active` right after the first step. The engine path already wrapped its tool callback; the loop's own tool execution and the engine's compaction and header callbacks did not.

## Decision

The loop wraps its tool execution (`executeToolCalls`), the engine's compaction callback and its header callback in `agents.withInitiator(this, ...)`, so the initiator is passed explicitly at each boundary instead of depending on ambient async context.

## Witness

- The live capture on the gm binary (`gm freddie --profile web`) completes the custom-provider turn behind the proxy on the Node control and on the gm runtime: both write ALPHA, BETA, GAMMA (`/workspace/tmp/freddie-item1/p22-node-ws`, `p22-fx-ws`).
- `packages/core/agent-fx/test/engine.mjs` still passes under gm: `agent-fx: 9 cases pass`.

## Consequences

- Tool calls and engine callbacks run under the agent's initiator on every runtime.
