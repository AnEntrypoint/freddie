# Agent Note: the fx path reassembles the system prompt for each step's header

Status: implemented

## Problem

The Node loop runs `preStep` before every step, which reassembles the system prompt. The model-selection listener sets its selected route and reasoning effort during that assembly, and the agent/request waterfall reads them. On the fx path the loop assembled once per turn and fx ran the later steps internally, so the header callback reused the first assembly. The selection never refreshed, so the second request header stayed at the adapter default and logged only `initial`, where Node logs `initial, change` (the explicit reasoning effort on step 2).

## Decision

The fx path's header callback reassembles the system prompt for the step (`systemPrompt.assemble`, the same call `preStep` makes), renders it, and runs `buildRequest` for the step. The loop's own rule then logs `change` when the header differs.

## Witness

- `packages/core/agent-fx/test/engine.mjs` under fx: `agent-fx: 9 cases pass`.
- The frame comparison on fx (events.mux) is recorded in the queue with the header counts from the captures.

## Consequences

- Each fx step is assembled as the Node loop assembles it, so the logged header matches the Node header sequence.
