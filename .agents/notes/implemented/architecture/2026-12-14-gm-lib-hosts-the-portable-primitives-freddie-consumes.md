# Agent Note: gm-lib hosts the portable primitives Freddie consumes

Status: implemented

## Problem

[gm-lib owns the turn engine and the wire](2026-12-14-gm-lib-owns-the-turn-and-the-wire.md) listed permissions, subagents, compaction, instruction and skill loading and file edit policy as "kept separate on purpose", and Freddie still carried framework-free code that gm-lib had since ported or needed: the JSON-schema validator and the TypeScript and Python SDK renderers, subprocess spawning with bounded output and process-group termination, the process inspector and the credential scrub. Two copies of each drifted, and gm-lib's own Bash tool ran with the whole parent environment and unbounded output until it adopted Freddie's subprocess code. Separately, gm-lib retried inside `callModel` where Freddie's `llm-retry` could neither see nor log the retries.

## Decision

The boundary is pure functions and Node primitives, never Cordis services or session-log state. gm-lib exports them on narrow subpaths so a Freddie package never loads the TUI.

Lives in gm-lib and is consumed here:

- **`gm-lib/schema`**: `assertSupportedJsonSchema`, `assertObjectJsonSchema`, `validateJsonSchemaValue`, `isJsonSchemaRecord`, `isPlainJsonArray`, `jsonSchemaToTs`, `jsonSchemaToPy`, `renderToolsSdk`, `renderToolsSdkPy`. `@freddie/freddie-tools` `json-schema.js` wraps the assertions and rethrows gm-lib's plain-`Error` `JsonSchemaError` as Freddie's `HarnessError` subclass (same message, code and `violations`); the validator and both renderers are re-exported from `index.js`. `ts-types.js` and `py-types.js` no longer exist. Output was diffed byte-identical against the former copies over every schema the headless profile registers plus a tricky set (`oneOf`, `const`, `enum`, `additionalProperties`, nested arrays, cycles, deep nesting, non-plain objects), covering the assertions, both renderers, the validator on 29 values per schema, the helper predicates and the error shape.
- **`gm-lib/node/subprocess`**: `spawnSubprocess`, `childEnv`, `scrubbedParentEnv`, `createProcessInspector`, `linuxProcessGroupHasLiveMembers`. `subprocess-local` calls `spawnSubprocess` with the installed runtime's `process.env` as `parentEnv` and `dropEnvPrefixes: ['FREDDIE_']`; `spawn.js` and `process-inspector.js` no longer exist. `@freddie/freddie-subprocess` `scrubbedParentEnv()` wraps gm-lib's. The spill directory stays Freddie's (a `freddie-subprocess-*` directory made by `subprocess-local`) because gm-lib's default directory is removed at process exit and a bash result can name a spill file that a later process reads.
- **`callModel` retry ownership**: `agent-gm` sets the provider's `retry: { attempts: 1 }` for the first model request of each engine step, so `llm-retry` is the only retry owner there. gm-lib's `onEvent` transport events (`transport.start`, `transport.response`, `transport.error`) and the `Retry-After` header turn the failure into an `LlmError` (`RATE_LIMIT`, `SERVER`, `TRANSPORT`), which the loop's `agent/request-error` waterfall retries and records as `llm/retry`. Later model requests of the same step and `llm-gm` side calls keep gm-lib's retry, because the loop refuses to retry a step that already committed a reply and a raw `ctx.llm.stream()` has no retry boundary.

Deliberately still Freddie's:

- **`usageOf` in `agent-gm`**: gm-lib's `usageOf` maps the raw OpenAI or Anthropic usage object; Freddie's maps the usage gm-lib has already normalised and defaults the token counts to zero. Passing normalised usage to gm-lib's returns `{}`.
- **`tool-str-replace-editor`**: the shipped `minimal` preset mounts it as one of its two tools, and the [single-editor note](../simplification/2026-08-10-default-presets-single-editor.md) rejects removing it. gm-lib's `edit_file` has another name and schema, so the model-visible roster would change.
- File edit guards and CRLF policy (`@freddie/freddie-fs`), permissions and approvals, subagents, compaction, instruction and skill loading, the session log and every Cordis service: unchanged from the earlier note.
- The runtime adapter: `subprocess-local` still takes `process.env`, temp directories and path joins from `@freddie/freddie-runtime`, but `spawnSubprocess` imports `node:child_process`, `node:fs` and `node:timers/promises` itself. An embedded runtime that replaces those modules through the adapter must provide them to gm-lib as well.
- `terminal.js` and `node-pty`: native, Node-only and not in gm-lib.

## Pin bump

One gm-lib commit is named in five Freddie `package.json` files (`agent-gm`, `llm-gm`, `tools`, `subprocess`, `subprocess-local`), in thebird-almostnode's `package.json` and in web-xfce's `web/vendor/gm-events/manifest.json`. Bump all together:

1. Push the gm-lib commit to its default branch first; a squash merge can orphan a pinned commit.
2. Replace the sha in every `github:AnEntrypoint/gm-lib#<sha>` specifier. In web-xfce run `scripts/vendor-gm-events.mjs` with `GM_LIB_COMMIT` to refresh the vendored event-sources file and its `sha256`.
3. Run `pnpm install --lockfile-only`, or edit `pnpm-lock.yaml` by hand: each importer's `specifier` and `version`, the `packages:` and `snapshots:` keys, and the `integrity`, which is the sha512 of the codeload tarball: `curl -sL https://codeload.github.com/AnEntrypoint/gm-lib/tar.gz/<sha> | openssl dgst -sha512 -binary | openssl base64 -A`, prefixed `sha512-`.
4. Prove the lock with `pnpm install --frozen-lockfile`.
5. The `gm-lib`, `gm-lib/env`, `gm-lib/schema` and `gm-lib/node/subprocess` rows of `importmap.json` carry the hash-suffixed pnpm directory of the pinned commit: regenerate with `node scripts/gen-importmap.js --write`, read the diff, and commit the whole file; `node scripts/gen-importmap.js` without `--write` exits 0 once it matches. Keeping only the `gm-lib*` lines leaves the file drifted, and a row that resolves outside `node_modules` (such as `../gm-lib/src/index.js` from a linked sibling checkout) must not be committed.
6. Re-run the witnesses below.

## Alternatives considered

**Move the whole subprocess provider, including `terminal.js`.** Rejected: node-pty is a native dependency and gm-lib's Bash tool has no terminal.

**Keep gm-lib's retry and read its events only for logging.** Rejected: a 429 or 5xx absorbed inside `callModel` never reaches `llm-retry`, so per-provider `retryPolicy` is a no-op for exactly the codes it exists for, and the retries are absent from the session log.

**Set `attempts: 1` for every gm-lib call.** Rejected: after the first reply the agent loop cannot retry the step, and side calls (titles, compaction) sit outside the loop's retry boundary, so they would lose all retry.

**Re-export gm-lib's `JsonSchemaError` unchanged.** Rejected: `workflow-worker-thread` tests `instanceof JsonSchemaError` on Freddie's class, and error reporting reads `HarnessError` codes.

**Accept gm-lib's spill directory.** Rejected for the reason under the subprocess item above.

## Consequences

Freddie lost roughly 1,500 lines net (`json-schema.js`, `ts-types.js`, `py-types.js`, `spawn.js`, `process-inspector.js` and the scrub body) and gains one reviewed pin. The pure-function rationale in `tools` and `subprocess-local` `AGENTS.md` now describes gm-lib modules.

Behavior changes: a 429, 5xx or network failure on the first model request of a step is retried by `llm-retry` under its policy (default five retries, 500 ms to 10 s, `Retry-After` honoured) and appears as `llm/retry` events, where before gm-lib retried silently up to five attempts; other statuses stay plain errors. The result of `collected.*.finalize()` gains `head`, `tail`, `totalBytes` and `omittedBytes`; spill files are named `gm-subprocess-*` inside the `freddie-subprocess-*` directory. The process inspector's unsupported-platform message lost its `subprocess-local:` prefix. `@freddie/freddie-tools` no longer depends on `@freddie/freddie-values`, and `subprocess-local` no longer depends on `@freddie/freddie-timeout`.

## Testing

`packages/core/agent-gm/test/engine-retry-ownership.mjs` pins the single request, the classification and the retry kept for later model requests; a live headless boot against a stub provider that answers 429 with `Retry-After: 1` and then 503 produced two `llm/retry` events (`RATE_LIMIT` with `providerRetryAfterMs: 1000`, `SERVER`), gaps of about one second, and three chat requests in all. A spawn drill through `LocalSubprocessRuntime` gave identical results before and after the swap: a 5 MB stream bounded to 1000 bytes with a 5 MB spill file, a spill past its cap discarded, `*KEY*`, `*TOKEN*` and `FREDDIE_*` absent from the child while an explicit `env` entry wins, an abort killing the group and its background child, a TERM-trapping child killed after the grace, stdin data, and stdin-wait detection. A live bash tool call through the headless profile saw `KEYS=0` and returned a bounded result naming its spill file. The headless request's 35 tool schemas were byte-identical before and after the schema swap.
