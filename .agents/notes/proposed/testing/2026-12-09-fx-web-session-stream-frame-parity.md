# Agent Note: fx web session stream frame parity with Node

Status: proposed

## Problem

The fx downlink send-callback defect (fx `18eebfd6a`, freddie's events.mux downlink socket never completing a send) is fixed in fx. A standalone browser capture (session-capture.mjs, on a fresh web server per runtime, same prompt against the same workspace) now shows the turn on fx. The strict breakthrough criterion, that events.mux frames match Node, is not yet met.

Witness (files under /workspace/tmp/freddie-item1/, not in this repository):

- Node control: 126 events.mux frames; fx 18eebfd6a: 77 frames.
- Result file on both runs: ALPHA, BETA, GAMMA.
- Rendered page text on both runs: the prompt, Read notes.txt, Write result.txt, "1 turns · 2 steps", and DONE.
- Event types present on both runs: agent/inbox/spliced, approval/policy, assistant/message, permission/preset, request/context, sandbox/mode, session/title, session/title-llm-request, step/start, step/end, tool/call, tool/result, turn/start, user/message, queue, subscribed.
- Count differences: assistant/chunk 56 (Node) vs 10 (fx); projection 42 vs 38; request/header 2 vs 3.

## Proposal

Establish whether the chunk, projection and request/header differences are streaming granularity or a missing or duplicated event:

1. Count the assistant/chunk events per model request on both runs, and compare the summed chunk text with the assistant/message text.
2. Run the Node control twice and fx twice to see the run-to-run spread of each count. If the spread covers the difference, the counts are model variance, not a defect.
3. Identify the extra request/header on fx: confirm it is a second model request in the session log, not a duplicated frame.

## First divergence (2026-12-09)

Comparing the events.mux type sequences of the Node control (126 frames) and fx 18eebfd6a (77 frames), the first differing frame is index 41. Frames 0 to 40 match in type and order. At that point the first model reply is streaming:

- Node: assistant/chunk frames continue (about 16 more before the first projection), so the reply is delivered as many text deltas.
- fx: one assistant/chunk, then projection frames, then a single assistant/message, then tool/call.

The captured frame payloads are cut at 400 characters, so the delta text cannot be compared from them. The provider stream and the agent loop append one assistant/chunk per stream chunk (packages/core/agent-loop/src/agent.js). packChunkRuns in packages/core/session/src/chunk-rows.js merges runs of deltas but has no importers outside tests, so it is not on the events.mux path. The gap is therefore upstream of the wire: either fx's provider stream yields fewer deltas for the same reply, or the reply differs. Neither is established yet.

## Environment blockers found while re-witnessing

- Freddie's Node path and fx both fail the DeepSeek request (TRANSPORT / fetch failed) in the current sandbox: getaddrinfo returns EAI_AGAIN for localhost and the model host, and direct egress is refused. Only curl through HTTPS_PROXY reaches the endpoint.
- With HTTPS_PROXY set, fx 18eebfd6a fails at startup with "'node:dns' is not provided by fx:host yet". The import chain is packages/util/http-proxy/src/install.js, which imports undici at load, and undici's CommonJS dns interceptor requires node:dns. This is a known fx gap, but freddie loads undici eagerly even when no proxy is in use.
- With DISPLAY or WAYLAND_DISPLAY set and zenity on PATH, packages/host/directory-picker-auto selects the native picker, which a headless browser cannot drive; the Choose workspace control then does nothing. The capture needs DISPLAY unset to use the browse picker.

## Alternatives considered

- Accept the turn-visible result and close the breakthrough on the rendered turn alone. Rejected: the breakthrough names frame parity, and the chunk gap is unexplained.
- Force the counts equal in freddie. Rejected: that would change stream granularity to match a count, not fix a defect.

## Acceptance criteria

- The per-run counts on both runtimes, and the chunk-to-message text check, are recorded in the witness folder.
- Either the chunk gap is shown to be model variance across repeated runs, or a freddie or fx defect is recorded with its failing line.
- The extra request/header is identified as a real model request in the session log.

## Risks

Model output varies between runs, so a single pair of runs cannot settle the counts. The investigation may only show variance, and then the breakthrough is closed on the turn-visible criterion with that stated.
