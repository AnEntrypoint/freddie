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

## Alternatives considered

- Accept the turn-visible result and close the breakthrough on the rendered turn alone. Rejected: the breakthrough names frame parity, and the chunk gap is unexplained.
- Force the counts equal in freddie. Rejected: that would change stream granularity to match a count, not fix a defect.

## Acceptance criteria

- The per-run counts on both runtimes, and the chunk-to-message text check, are recorded in the witness folder.
- Either the chunk gap is shown to be model variance across repeated runs, or a freddie or fx defect is recorded with its failing line.
- The extra request/header is identified as a real model request in the session log.

## Risks

Model output varies between runs, so a single pair of runs cannot settle the counts. The investigation may only show variance, and then the breakthrough is closed on the turn-visible criterion with that stated.
