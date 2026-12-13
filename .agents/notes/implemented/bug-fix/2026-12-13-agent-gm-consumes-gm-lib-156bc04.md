# Agent Note: the gm-lib engine consumes argument deltas, reasoning replay, split cache tokens and image results

Status: implemented

## Decision

freddie's gm-lib engine (`@freddie/freddie-agent-gm`) now uses gm-lib 156bc04:
- `tool_args_delta` (carries the call id, index, name and the argument piece) opens the tool block and emits one `tool-call-delta` per piece through `MessageRecorder.toolInputDelta`. A streamed call whose id arrives only with the final reply is adopted by `MessageRecorder.adopt`.
- gm-lib's input tokens exclude cached tokens already, so the engine no longer subtracts them again.
- Assistant messages carry their reasoning back (`reasoning`), and tool results carry text or image blocks.

## Witness

- Live Node turn through the engine writes ALPHA, BETA, GAMMA.
- Frame diff against the Node control: every event key present on both sides; tool-call deltas 50 and 50; block start and end 7 and 7; usage and finish 3 and 3; the joined tool arguments equal except for the per-run workspace path; text differs by model wording.
