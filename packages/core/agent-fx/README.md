# @freddie/freddie-agent-fx

Agent engine over `fx:host/agent`. Loading this plugin registers `ctx.agentEngine`; the agent loop then hands each step to it instead of calling `ctx.llm.stream` itself. The base bundle loads it, and it is on only when the process is the fx binary (its executable is named `fx`); on Node the loop is unchanged. A profile patch with `disabled: true` opts out. The plugin is the adapter for the in-process agent surface freddie asked fx for: custom JS tools, a custom provider and per-request system context. It cannot run against fx 9b0167c8, whose `agent()` is a child-process wrapper that observes events; the witnesses run against fx a32a2e75.

## What a step does

`FxEngine.step({ request, turn, step, session, signal, runToolCall })` receives the request the loop already built and logged (`request/header`, system, tools, messages, provider, model):

- Builds an fx agent with `instructions` (the system context), `tools` (each freddie tool as a custom JS tool whose `execute` calls `runToolCall`), `nativeTools: false` and `customProvider` for the request's provider.
- Opens the fx session under the freddie session id with every message before the last user message as `context`, and prompts with the last user message. Earlier user messages (system prompt, time context) stay separate messages. A conversation that ends in a tool result is refused.
- Turns the fx event stream into session events as it arrives: `text_delta` and `reasoning_delta` write an `assistant/chunk` immediately (a `block-start` opens a block, each delta extends it, and `block-end` closes it when the kind changes or a tool starts), and `tool_start` writes its tool-call block at once. A `step_start` after the first writes `step/end` for the previous step and `step/start` for the next, numbered from the loop's step; the loop brackets the whole call with the first `step/start` and the last `step/end`. When the first custom tool of a batch is about to run, the message so far is finished (its open block is closed and a `finish` chunk written) and written as one `assistant/message`, so the message exists before its tool results, exactly as in the native loop. The final message is written when the turn ends.
- `runToolCall` is the loop's own tool pipeline for one call (`tool/call`, the permission and approval gates in `prepare`, dispatch, `tool/result`). Denials and approvals therefore happen inside the custom tool, and no blocking `beforeTool` hook is needed while fx's native tools stay off.
- A tool that concludes the turn aborts the fx prompt and completes the step. `max_output_tokens` ends the step as `max-tokens`; an error turn throws.
- A provider answer of 429 is classified `RATE_LIMIT` and a 5xx `SERVER`; other failures stay `UNKNOWN`. When the failed attempt committed no content of its own turn and step, the loop runs the `agent/request-error` waterfall with the provider's retry policy (`ctx.llm.retryPolicyOf`) and reruns the step on `retry`, as the native loop does (llm-retry, witnessed by `apps/cli/test/fx-retry-turn.js`).

## Contract, checked against fx 43302a0e

`test/fx-contract.js` runs a probe that imports no freddie package under fx's own edge binary (`FX_BIN`, default `/workspace/tmp/fx/edge-43302a0e/fx`; skipped when absent) against a local fake provider, and compares fx's behaviour with `test/fx-contract-fixture.json`:

- `agent(options)` takes `instructions`, `tools` (`{ name, description, inputSchema, execute(input, { signal, executionId }) }`), `nativeTools: false`, `model`, `customProvider` (`{ provider: { name, baseUrl, protocol, models }, credentials() }`) and, for a loopback provider, `allowLoopback: true` (without it `web_fetch` refuses non-public addresses).
- `agent.session(id, { context, instructions }).prompt(input, { signal })` returns an async iterable of `reasoning_delta`, `text_delta` and `tool_start { id, name, input }` events and a `result` promise of `{ stopReason, error? }`.
- Every `tool_start` of a model message arrives before the first `execute`, and `executionId` is the `tool_start` id. A tool result may be `{ content, isError }` with a parts array; fx joins the parts with a blank line. Freddie's message format is accepted as `context`.
- The model call **streams**: one `POST /chat/completions` per model message with `stream: true` and `stream_options.include_usage: true`; text, reasoning and tool-call deltas arrive as they are produced, and usage arrives on a `usage` event before the step ends.

The request body carries `model`, `messages`, `tools`, `stream` and `stream_options` as above, plus `max_tokens`, `reasoning_effort` and `thinking` from the request's config (the header the loop logs). It carries no `temperature` or `stop`, and reasoning blocks of earlier messages are not replayed. Events carry no usage and no per-call `request/header`: fx keeps the turn-start config for each of its model calls, so the header logged at the turn start is the one every call sends.

## Config

| Key | Type | Default | Meaning |
| --- | --- | --- | --- |
| `providers` | array | `[]` | One route per provider name the loop may request: `name`, `baseUrl`, `protocol` (`openai-chat-completions` or `anthropic-messages`), `models`, `credentialRef` resolved through `ctx.credentials` when fx asks for the key |

The plugin injects `credentials` and `fxAgent`; `fxAgent` is the host service exposing `agent(options)`, provided by profile boot when `fx:host/agent` loads. Without it the plugin fails loud at load.

## Model Experience

### Agent turn run by fx

#### What the model sees

The same system context, tool schemas and conversation the native loop sends: the request is built by the loop and logged before the engine runs. The model's wire request is made by fx, so the exact provider payload is fx's.

#### Token effect

Unchanged by this package; fx's loop adds no prompt text of its own while `nativeTools` is off.

#### KV Cache effect

The request prefix is the loop's. Whether fx keeps the prefix byte-stable across its model calls is fx's behavior and is not verified here.

## Known Limitations and Deferred Work

- **One freddie step is one fx prompt.** fx may call the model several times inside it; only the first call has a `request/header` event, the later calls appear as step boundaries, and steering and `next-step` inbox messages wait for the prompt to end.
- **Usage is on the step, not the message.** The event stream reports it on `usage` and `step_end` events; messages carry none.
- **fx gaps worked around in freddie.** fx's `stat` ignores `bigint: true` (the mode is a Number), so the fs-local probe coerces it; fx's `FileHandle.writeFile` in append mode writes at offset 0, so the jsonl session writer appends through `appendFile`. Repros are in the Agent Note 2026-12-01-agent-fx-tool-turn-on-fx.md.
