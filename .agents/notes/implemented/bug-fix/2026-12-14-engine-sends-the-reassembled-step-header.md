# Agent Note: the engine sends the header it reassembled for each step

Status: implemented

## Problem

A turn's later model requests run inside one `GmEngine.step` loop. At each boundary the engine called `headerFor`, which reassembles the system prompt, runs `buildRequest` and logs a `request/header` change, then discarded the result and kept sending the tools and system prompt it captured when the step began. A dynamic Cordis package that registered a tool or a prompt section mid-turn therefore showed up in the session log but never reached the model: the next request omitted the tool schema and the fragment although the tool was callable by name. That broke "model-visible ⟺ logged" in the other direction and made `cordis_run` followed by "call the new tool" unusable inside one turn.

## Decision

The engine keeps the request `headerFor` returns for the current model step and takes `tools`, `system` and `reasoningEffort` from it for every later reply of the step. Provider, model and credentials stay those resolved when the step began; a route change takes effect at the next agent step as before.

## Witness

A scripted OpenAI-compatible stub drove `freddie --profile headless` with `tool-cordis` mounted: after `cordis_run` activated a package registering a tool and a prompt section, the very next model request listed the tool and carried the fragment, and the logged `request/header` change matched it.

## Alternatives considered

**End the step after a tool result that changes the header.** It would have needed the loop to detect header changes and re-enter `preStep`, duplicating what the engine's own boundary already computes.

**Keep the stale request and document that new tools appear next turn.** The tool registry's own contract and the cordis toolset prompt promise the next model step; delaying a whole turn also makes a tool defined and used by one prompt impossible.

## Consequences

- Dynamic tool and prompt-section changes reach the model one reply after they commit, within the same turn.
- A reply that follows a changed header can invalidate the provider prefix cache from the first changed token, as any header change does.
