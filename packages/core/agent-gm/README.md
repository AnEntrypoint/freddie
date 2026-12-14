# @freddie/freddie-agent-gm

Agent engine over gm-lib. Loading this plugin registers `ctx.agentEngine`; the agent loop hands each step to it instead of calling `ctx.llm.stream`. The engine runs in-process: each model reply is one gm-lib `callModel` (the provider client of gm-lib, streamed), the tool calls are the freddie tools, and every step is recorded in the session log.

## What it does

- `GmEngine.step` makes one model request per model reply. Text and reasoning deltas stream as `assistant/chunk` events through `MessageRecorder`; each reply is flushed as one `assistant/message` with its usage and finish.
- Tool calls are recorded from the reply, claimed by id, and run through the loop's `runToolCall`; their results go back to the model as `tool` messages. Between model replies the engine writes `step/end`, runs compaction, runs the header callback and writes `step/start`, as the Node loop does per step.
- `toGmMessages` and `toGmTools` convert freddie messages and tool definitions to gm-lib's shapes.
- The plugin injects `credentials`. The provider routes come from the plugin config (`providers`); the key is read through the credentials service.

## gm-lib pin

`gm-lib` is pinned to one commit (`package.json` and `pnpm-lock.yaml` name the same sha); bump it deliberately. At that commit gm-lib forwards tool-argument deltas (`tool_args_delta`, which the recorder turns into `tool-call-delta` chunks), reports prompt tokens without the cached ones (`usageOf`), and replays a reply's reasoning into later requests as `reasoning_content`. The engine adds none of these.

## Witness

A live web turn on the Node profile (`apps/cli`, `--profile web`) writes the expected file through this engine. `test/engine-scripted.mjs` drives `GmEngine` against gm-lib's scripted provider (`gm-lib/testing`): argument pieces, cached-token accounting and tool-result return. The `recorder-*` replays exercise only the recorder. All run under plain `node` after `pnpm install`.
