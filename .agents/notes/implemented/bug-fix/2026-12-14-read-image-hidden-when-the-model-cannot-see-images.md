# Agent Note: read_image is not offered when the routed model cannot see images

Status: implemented

## Problem

`read_image` was offered to every model that had a durable attachment store, and refused only at execution with `model "<id>" does not declare image input`. An agent on a text-only route (a tooling audit's seat ran `meta/muse-ember-1.1:free`) saw a normal image tool, called it on a screenshot, and learned from the failure that the whole tool was dead for the session.

## Decision

`tool-fs` registers a global `system-prompt/assemble` listener beside `read_image`. For an assembly that carries an agent and offers `read_image`, it resolves the exact routed model the way the execution gate does (session request header, then agent options) through `ctx.llm.resolveModelInfo`. When the model does not declare `image` input, the `read_image` schema is removed from the assembled tool list. The check runs at every assembly, so a switch to an image-capable model offers the tool again on the next request.

The execution gate is unchanged and stays authoritative for a call that still arrives. An unresolvable route or a failed model-info lookup also hides the tool, since the gate refuses those calls too; assembly never fails because of metadata. (A later audit still saw the tool listed on a route whose lookup could not resolve, which is why the unresolved case now hides.)

An earlier revision appended an `UNAVAILABLE in this session` sentence to the description instead. A repeat audit on the same text-only seat still counted the tool as dead weight in its tool list and asked for it to be hidden, and the filter is safe because the gate does not depend on the model having seen the schema.

## Witness

Headless CLI boot against a local scripted chat-completions server, `read_image` called on a 1x1 PNG. Text-only default model: the first request's tool list has no `read_image`. A configured model declaring `["text", "image"]`: the tool is listed and the call returns the image envelope.

## Alternatives considered

**A description note.** Kept the tool in the list on every request of a text-only route and left the model to read and obey a warning; replaced by hiding.

**Route the seat to an image-capable model.** Model selection belongs to the deployment and the user; a tool plugin choosing a model would hide a cost and capability decision.

**Warn once at session start.** A one-time notice goes stale after a mid-session model switch and is not part of the request that the model reads.

## Consequences

The tool list is stable per model and shorter on non-image routes. A switch between an image-capable and a text-only model changes the tool schema and invalidates the cached prefix, as any tool-list change does.
