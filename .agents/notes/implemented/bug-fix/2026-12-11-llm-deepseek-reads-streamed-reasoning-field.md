# Agent Note: llm-deepseek reads the streamed reasoning field the endpoint sends

Status: implemented

## Problem

The DeepSeek translator (`packages/llm/llm-deepseek/src/translate.js`) read streamed reasoning only from `delta.reasoning_content`. The model endpoint freddie uses streams its reasoning in `delta.reasoning`, so Node dropped every reasoning delta while fx's custom-provider path kept them. In the events.mux comparison this was the cause of the reasoning-delta difference: Node streamed 0 reasoning deltas against fx's 135 for the same prompt.

## Decision

The translator reads `delta.reasoning_content` and falls back to `delta.reasoning`. The official name keeps precedence when both are present.

## Witness

- `packages/llm/llm-deepseek/test/reasoning-field-replay.mjs` replays the recorded streamed response (`test/fixtures/reasoning-field-recorded.sse`, one request with reasoning enabled) through the translator under Node. Before the change: `reasoningDeltas: 0` and the test fails. After: `reasoningDeltas: 196`, one text delta, finish `stop`.
- `packages/llm/llm-deepseek/test/provider-parity.js` still matches the recorded behaviour (5 requests, 9 streams, 3 framings).
- The live Node control on this tree passes (ALPHA, BETA, GAMMA) and streams reasoning deltas (523 in that run); the model's output length varies by run.

## Consequences

- Node and fx now both stream reasoning for this endpoint. Exact delta counts still differ between runs because the model's reasoning length varies.
