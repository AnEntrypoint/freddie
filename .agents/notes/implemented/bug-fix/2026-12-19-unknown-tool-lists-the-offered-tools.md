# Agent Note: The unknown-tool error lists the offered tools

Status: implemented

## Problem

A model that called a tool name it was never offered got `unknown tool "<name>": this chat can call: …`, and that list came from the tool registry's view of the agent. `system-prompt/assemble` listeners can remove schemas after the registry view: `read_image` hides itself when the routed model declares no image input. The list therefore named `read_image` to a text-only model that had not been offered it, contradicting the request the model had just answered.

## Decision

For a model-direct call by an agent, the list is the tool names of the agent's latest logged `request/header`, the header of the request that produced the call. That is the exact offer, already reconstructable from the session log. A call with no agent and a nested SDK call (`exec.parent` set) keep the registry view, because Code Mode's SDK declaration is rendered from that view.

## Alternatives considered

**Re-run prompt assembly in the error path.** It costs an async waterfall pass per bad call and can drift from the request that was actually sent after a hot reload or a model switch.

**Make `read_image` unregister itself instead of hiding.** The registry would then depend on a per-request model lookup, and every other assemble-time filter would keep the same mismatch.

## Consequences

Verified live with `freddie --profile headless` and a scripted provider calling `no_such_tool`: before, the list held `read_image`, which the request's 34 tools did not; after, the list equals the request's tool names in request order.
