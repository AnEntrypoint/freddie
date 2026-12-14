# @freddie/freddie-agent-gm

Agent engine over gm-lib. Loading this plugin registers `ctx.agentEngine`, which the agent loop requires: `agent-loop` does not load without an engine, and has no model-request path of its own. The engine runs in-process: each model reply is one gm-lib `callModel` (the provider client of gm-lib, streamed), the tool calls are the freddie tools, and every step is recorded in the session log.

## What it does

- `GmEngine.step` makes one model request per model reply through `GmEngine.call`. Text and reasoning deltas stream as `assistant/chunk` events through `MessageRecorder`; each reply is flushed as one `assistant/message` with its usage and finish.
- `GmEngine.call(params)` wraps `callModel` with the engine transport. An HTTP 400 whose body identifies context overflow becomes an `LlmError` with `CONTEXT_WINDOW_EXCEEDED`, so compaction's recovery can act on it. Other errors stay plain gm-lib errors (gm-lib retries itself).
- Tool calls are recorded from the reply, claimed by id, and run through the loop's `runToolCall`; their results go back to the model as `tool` messages. Between model replies the engine writes `step/end`, runs compaction, runs the header callback and writes `step/start`.
- `toGmMessages` and `toGmTools` convert freddie messages and tool definitions to gm-lib's shapes; `usageOf` maps gm-lib usage to freddie's.
- `thinkingOff(transport)` wraps `fetch`: a JSON body with `reasoning_effort: 'off'` is sent as `thinking: {type: 'disabled'}` without `reasoning_effort`.
- The plugin injects `credentials`. The provider routes come from the plugin config (`providers`; `name`, `baseUrl`, `credentialRef` are used; `models` and `protocol` are accepted for page configs and unused by the engine).

## Routes

`engine.routes` is a `GmRoutes`: `route(provider)` returns the configured route merged with a live override; `override(provider, resolve)` registers one and returns its disposer (throws for a provider without a route); `apiKeyFor(provider)` resolves the key through the credentials service and throws when there is no route or no key. [`llm-gm`](../../llm/llm-gm/README.md) uses these to serve side calls and settings overrides on the same route.

## gm-lib pin

`gm-lib` is pinned to one commit (`package.json` and `pnpm-lock.yaml` name the same sha); bump it deliberately. At that commit gm-lib forwards tool-argument deltas (`tool_args_delta`, which the recorder turns into `tool-call-delta` chunks), reports prompt tokens without the cached ones (`usageOf`), and replays a reply's reasoning into later requests as `reasoning_content`. The engine adds none of these.

## Known Limitations and Deferred Work

- Image blocks in turn messages are not converted by `toGmMessages` (`mediaType` and `data` stay undefined); the attachment `readImageRequest` path is the intended fix.

## Witness

A live web turn on the Node profile (`apps/cli`, `--profile web`) writes the expected file through this engine. `test/engine-scripted.mjs` drives `GmEngine` against gm-lib's scripted provider (`gm-lib/testing`): argument pieces, cached-token accounting, tool-result return and overflow classification. The `recorder-*` replays exercise only the recorder. All run under plain `node` after `pnpm install`.
