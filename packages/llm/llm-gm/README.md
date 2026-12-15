# @freddie/freddie-llm-gm

The `ctx.llm` provider over agent-gm's route table. Turns run through `ctx.agentEngine` (gm-lib); this plugin gives the same route a model catalog, request metadata, a settings section and the side-call stream (titles, compaction, review) on that same gm-lib path.

Requires `llm` and `agentEngine`. Load it after `agent-gm`.

## Config

`provider` (required) names an agent-gm route. A provider without a route fails at load.

| Key | Default | Effect |
| --- | --- | --- |
| `provider` | required | agent-gm route name this plugin fronts |
| `displayName` | `provider` | label in selectors and the Models page; changing it live re-lists the provider and re-registers the adapter under the new label |
| `apiKeyEnv` | route's `credentialRef` | credential reference; overrides the route for turns and side calls |
| `baseURL` | route's `baseUrl` | endpoint base; overrides the route for turns and side calls |
| `reasoningEfforts` | `off, low, high, max` | efforts the selector offers |
| `reasoningEffort` | `high` | default effort; must be one of `reasoningEfforts` |
| `maxTokens` | 256000 | default output cap; a catalog model's own cap wins |
| `defaultContextWindow` | 1000000 | context capacity when the model has no exact value |
| `models` | `[]` | advisory catalog (`id`, `name`, `description`, `contextWindow`, `maxTokens`, `inputModalities`, default `['text']`) |

Full shape: [config catalog](../../../docs/config-catalog.md#freddie-llm-gm).

## Settings and route override

The plugin config doubles as the `llm-gm` settings namespace (Models page). A live `baseURL` or `apiKeyEnv` registers an override on `engine.routes` (`GmRoutes.override`), so one setting steers both turns and side calls; disposing the plugin removes the override. Model discovery returns the catalog when no base URL is requested and otherwise lists `GET {baseURL}/models` with the resolved key.

The bundle row (`packages/bundle/base/cordis.patch.yml`) fronts the `deepseek-official` route: `DEEPSEEK_BASE_URL`, `DEEPSEEK_MODEL`, `DEEPSEEK_MODEL_NAME` and `DEEPSEEK_API_KEY` keep their meaning.

## Side-call stream

`GmAdapter.stream` runs one gm-lib `callModel` through `engine.call` and bridges its deltas to `StreamChunk`s (`streamReply`): block-start, text and reasoning deltas live, tool-call blocks at the end, `usage`, then one terminal `finish` (`max-tokens`, `refused`, or `EMPTY_RESPONSE` included). `purpose: 'session-title'` requests effort `off`, which the agent-gm transport rewrites to `thinking: {type: 'disabled'}`. The route's `max_tokens` comes from the request's `maxTokens`.

## Model Experience

### Side-call request

#### What the model sees

The system prompt, message history and tool schemas of the side call, in gm-lib's request shape. Images become text placeholders: this adapter is text-only on the wire.

#### Token effect

Provider tokenization governs; reasoning is replayed as `reasoning_content`; the output cap is the logged `maxTokens`.

#### KV Cache effect

An unchanged prefix is eligible for provider cache reuse; usage reports cached tokens separately (gm-lib subtracts them from prompt tokens). Changing route or model changes the cache domain.

### Side-call response

#### What the model sees

Reasoning, text and tool-call arguments become harness chunks that the caller logs and assembles.

#### Token effect

Generated tokens follow the logged effort and `maxTokens`.

#### KV Cache effect

Retained blocks append to the next request and keep its earlier prefix reusable.

## Known Limitations and Deferred Work

- No `temperature`, `thinking: enabled` toggle, stop sequences or `x-freddie-*` headers on side calls; gm-lib's request body carries `max_tokens`, `reasoning_effort` and `tool_choice: auto` only.
- No Files API or image upload; images are placeholders in side calls.
- No stream idle watchdog; side calls use gm-lib's own retry, since they sit outside the agent loop's `agent/request-error` retry boundary.
- Only model discovery sends attribution headers.
- Retry policy: this plugin supplies none, so `llm-retry` has no policy source.
