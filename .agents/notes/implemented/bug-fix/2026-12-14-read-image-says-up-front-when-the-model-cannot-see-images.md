# Agent Note: read_image says up front when the routed model cannot see images

Status: implemented

## Problem

`read_image` was offered to every model that had a durable attachment store, and refused only at execution with `model "<id>" does not declare image input`. An agent on a text-only route (a tooling audit's seat ran `meta/muse-ember-1.1:free`) saw a normal image tool, called it on a screenshot, and learned from the failure that the whole tool was dead for the session.

## Decision

`tool-fs` registers a global `system-prompt/assemble` listener beside `read_image`. For an assembly that carries an agent and offers `read_image`, it resolves the exact routed model the way the execution gate does (session request header, then agent options) through `ctx.llm.resolveModelInfo`. When the model does not declare `image` input, the assembled `read_image` schema gets one appended sentence: `UNAVAILABLE in this session: the current model "<id>" does not declare image input, so every call fails; do not call read_image, and tell the user an image-capable model is needed to look at images.` The model is told with the first request, and again after a model switch, because the check runs at every assembly.

The execution gate is unchanged and stays authoritative. An unresolvable route or a failed model-info lookup leaves the description alone: assembly never fails because of metadata.

## Witness

Headless CLI boot against a local scripted chat-completions server, `read_image` called on a 1x1 PNG. Text-only default model: the first request's `read_image` description ends with the `UNAVAILABLE` sentence naming `deepseek-v4-flash`, and the call still fails with the gate message. A configured model declaring `["text", "image"]`: the description is unchanged and the call returns the image envelope.

## Alternatives considered

**Do not offer the tool on a non-image route.** Offering is a registry and `ToolRuntime.restrict` concern that must stay aligned across presentation, lookup and execution; filtering only the assembled schemas would leave a tool the model cannot see but can still call, and a later model switch would need the tool to come back. A description note keeps one source of truth.

**Route the seat to an image-capable model.** Model selection belongs to the deployment and the user; a tool plugin choosing a model would hide a cost and capability decision.

**Warn once at session start.** A one-time notice goes stale after a mid-session model switch and is not part of the request that the model reads; the tool description is.

## Consequences

The unavailable note is part of the request prefix, so it is stable per model and costs a few tokens only on non-image routes. A switch between an image-capable and a text-only model changes the tool schema and invalidates the cached prefix, as any tool-list change does.
