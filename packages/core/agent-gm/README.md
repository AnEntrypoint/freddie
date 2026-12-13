# @freddie/freddie-agent-gm

Agent engine over gm-lib. Loading this plugin registers `ctx.agentEngine`; the agent loop hands each step to it instead of calling `ctx.llm.stream`. The engine runs in-process: each model reply is one gm-lib `callModel` (the provider client of gm-lib, streamed), the tool calls are the freddie tools, and every step is recorded in the session log.

## What it does

- `GmEngine.step` makes one model request per model reply. Text and reasoning deltas stream as `assistant/chunk` events through `MessageRecorder`; each reply is flushed as one `assistant/message` with its usage and finish.
- Tool calls are recorded from the reply, claimed by id, and run through the loop's `runToolCall`; their results go back to the model as `tool` messages. Between model replies the engine writes `step/end`, runs compaction, runs the header callback and writes `step/start`, as the Node loop does per step.
- `toGmMessages` and `toGmTools` convert freddie messages and tool definitions to gm-lib's shapes.
- The plugin injects `credentials`. The provider routes come from the plugin config (`providers`); the key is read through the credentials service.

## Gaps against the Node loop

Recorded in gm-lib's queue (`hyperagent/specs/queue/gm-lib.md`): gm-lib streams no tool-call argument deltas (the tool input arrives whole); gm-lib's usage reports the raw prompt count (freddie subtracts cached tokens); gm-lib does not replay reasoning into later requests.

## Witness

A live web turn on the Node profile (`apps/cli`, `--profile web`) writes the expected file through this engine; the frame diff against the Node control has the same event keys (see the queue). Unit replays under `test/` need the workspace package links (`pnpm install`).
