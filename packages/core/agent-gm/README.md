# @freddie/freddie-agent-gm

Agent engine over gm-lib. Loading this plugin registers `ctx.agentEngine`, which the agent loop requires: `agent-loop` does not load without an engine, and has no model-request path of its own. The engine runs in-process: each model reply is one gm-lib `callModel` (the provider client of gm-lib, streamed), the tool calls are the freddie tools, and every step is recorded in the session log.

## What it does

- `GmEngine.step` makes one model request per model reply through `GmEngine.call`. Text and reasoning deltas stream as `assistant/chunk` events through `MessageRecorder`; each reply is flushed as one `assistant/message` with its usage and finish.
- `GmEngine.call(params)` wraps `callModel` with the engine transport. An HTTP 400 whose body identifies context overflow becomes an `LlmError` with `CONTEXT_WINDOW_EXCEEDED`, so compaction's recovery can act on it. Other errors stay plain gm-lib errors.
- Retry ownership: the first model request of an engine step (`modelStep` 0) sets gm-lib's provider `retry` to `{ attempts: 1 }`, so a failed attempt returns at once and [`llm-retry`](../../llm/llm-retry/README.md) is the only retry owner. `AttemptProbe` (`src/failure.js`) reads gm-lib's `onEvent` (`transport.start`, `transport.response`, `transport.error`) and the `Retry-After` header of the wrapped `fetch`, and rethrows the failure as an `LlmError`: HTTP 429 is `RATE_LIMIT` (with `providerRetryAfterMs` from an integer `Retry-After`), 5xx other than 501 and 505 is `SERVER`, a network failure is `TRANSPORT`; each carries `status` and the response `x-request-id`. Other statuses (400, 401, 403, 404, 501, 505) stay plain. Later model requests of the same step, and `llm-gm` side calls, keep gm-lib's own retry: the agent loop refuses to retry a step that already committed a model reply, and a raw `ctx.llm.stream()` has no retry boundary.
- Tool calls are recorded from the reply, claimed by id, and run through the loop's `runToolCall`; their results go back to the model as `tool` messages. Between model replies the engine writes `step/end`, runs compaction, runs the header callback and writes `step/start`; the request the header callback returns supplies the tools, system prompt and reasoning effort of every later reply in the step, so a tool or prompt section registered mid-turn reaches the model on the next reply.
- `toGmMessages` and `toGmTools` convert freddie messages and tool definitions to gm-lib's shapes; `usageOf` maps the usage gm-lib already normalised (`inputTokens` excluding cached tokens, optional cache and reasoning fields) to freddie's, with zero defaults; it is not gm-lib's `usageOf`, which maps the raw OpenAI or Anthropic usage object.
- `thinkingOff(transport)` wraps `fetch`: a JSON body with `reasoning_effort: 'off'` is sent as `thinking: {type: 'disabled'}` without `reasoning_effort`.
- The plugin injects `credentials`. The provider routes come from the plugin config (`providers`; `name`, `baseUrl`, `credentialRef` are used; `models` and `protocol` are accepted for page configs and unused by the engine).

## Shared sessions with gm-lib

When a host provides `ctx.gmSessionHost` (a gm-lib host: `fsOp`, `workspace`, optional `sessionDir`) before this plugin loads, the plugin provides `ctx.gmSessions` and keeps every Freddie session and gm-lib's session store (`createSessionStore(host)`, `<workspace>/.gm/sessions/<id>.json`) as one conversation under the same id. Without `gmSessionHost` nothing is mirrored.

- Freddie to gm-lib: on `step/end` and `turn/end` the plugin writes the session's append-origin `user/message`, `assistant/message` and `tool/result` events as a gm record (`gmMessagesOf`: `user` `{content}`, `assistant` `{text, reasoning, toolCalls}`, `tool` `{id, name, content, isError}`), with the last model as `provider/model` and the latest `session/title`. Writes per session coalesce, and `session/flush` waits for them. Subagent sessions and sessions with no user message are not written. User images are dropped (gm user messages are text).
- gm-lib to Freddie: `gmSessions.list()` returns the gm summaries, `headerOf(summary)` the Freddie header for one, `import(id, selection)` the `{ meta, events }` of a whole record, and `tail(id, events, selection)` the events for the gm messages beyond a Freddie log. A persistence backend calls these when it lists, loads or opens a session. `selection` is `{ provider, model }`, which the imported assistant messages record as their source. Each gm turn becomes one Freddie turn, each assistant message one step, with deterministic message ids `gm:<session>:<index>`; the record's title becomes a user-sourced `session/title`. An assistant message whose tool calls have no result leaves its turn open, so the load repairs it like a crashed turn.
- Conflicts: records are compared by role, text and tool-call ids, ignoring empty assistant messages. The gm record is only written when it is a prefix of what the Freddie log holds. A gm record with messages the Freddie log lacks is left untouched and logged as a warning; `tail` imports them when the session is next loaded from storage and the stored log is a prefix of the record. Two histories that both moved past the same point never merge.

## Routes

`engine.routes` is a `GmRoutes`: `route(provider)` returns the configured route merged with a live override; `override(provider, resolve)` registers one and returns its disposer (throws for a provider without a route); `apiKeyFor(provider)` resolves the key through the credentials service and throws when there is no route or no key. [`llm-gm`](../../llm/llm-gm/README.md) uses these to serve side calls and settings overrides on the same route.

## gm-lib pin

`gm-lib` is pinned to one commit (`package.json` and `pnpm-lock.yaml` name the same sha, as do `llm-gm`, `tools`, `subprocess` and `subprocess-local`); bump it deliberately, by the [pin-bump procedure](../../../.agents/notes/implemented/architecture/2026-12-14-gm-lib-hosts-the-portable-primitives-freddie-consumes.md#pin-bump). At that commit gm-lib forwards tool-argument deltas (`tool_args_delta`, which the recorder turns into `tool-call-delta` chunks), reports prompt tokens without the cached ones (`usageOf`), and replays a reply's reasoning into later requests as `reasoning_content`. The engine adds none of these.

## Known Limitations and Deferred Work

- A live Freddie session does not pick up gm-lib turns written meanwhile; the session catches up when it is next loaded from storage.
- Image blocks in turn messages are not converted by `toGmMessages` (`mediaType` and `data` stay undefined); the attachment `readImageRequest` path is the intended fix.

## Witness

A live web turn on the Node profile (`apps/cli`, `--profile web`) writes the expected file through this engine. `test/sessions-roundtrip.mjs` turns a gm record into a log that `Session.create` accepts and back into the same gm messages. `test/engine-scripted.mjs` drives `GmEngine` against gm-lib's scripted provider (`gm-lib/testing`): argument pieces, cached-token accounting, tool-result return and overflow classification. `test/engine-retry-ownership.mjs` checks the single request, the failure classification and the retry kept for later model requests. The `recorder-*` replays exercise only the recorder. All run under plain `node` after `pnpm install`.
