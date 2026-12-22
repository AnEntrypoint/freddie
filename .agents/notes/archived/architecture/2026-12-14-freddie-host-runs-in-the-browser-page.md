# Agent Note: the Freddie host runs in the browser page

Status: implemented
Archived: 2026-12-22

## Problem

The hosted GitHub Pages desktop has no server, so a Freddie host that needs Node cannot sit behind its web UI there. thebird already runs a Node-shaped engine, a shell and an OPFS file system inside the page; Freddie should be able to run its host over those instead of over a process.

## Decision

- The page host is not a Freddie package. thebird (`web/freddie/`, `scripts/vendor-freddie.mjs`) owns the composition: a runtime object assembled from its shims and installed once (`installRuntime`) before any module that reads it, a plugin roster, and an esbuild bundle of that roster built from a Freddie checkout, with the checkout's commit recorded beside the bundle. Freddie ships no browser host entry and no new package.
- Everything the page needs from the file system, the shell and credentials goes through Freddie's existing capability seams, provided by thebird-owned plugins: `ctx.fs` (`FileSystem`) over thebird's `fsOp`, `ctx.shell` (`ShellExecutor`) over thebird's bash, `ctx.credentials` (`CredentialProvider`) over the page settings. `tool-fs`, `fs-observation-policy`, `tool-bash`, the agent loop and `agent-gm` run unchanged. The plugin Loader imports roster names through `loader.internal`, a static name-to-module map, the seam the web client boot already uses.
- The minimal roster for one agent turn is fifteen entries: `llm`, `session`, `agent`, `agent-default-model`, `credentials`, `tools`, `system-prompt`, `fs`, `fs-observation-policy`, `tool-fs`, `shell`, `shell-env`, `tool-bash`, `agent-loop`, `agent-gm`. It excludes every Node-only plugin (`subprocess-local`, landlock, `attachment-local`, ripgrep search, OpenTelemetry, libsql query, chokidar watchers).
- Two portability fixes in Freddie, both at boundaries that assumed Node:
  - `freddie-llm` reads its version from `package.json` through a JSON import attribute instead of `createRequire(import.meta.url)`, which a bundle cannot satisfy and which ran at module load.
  - `agent-gm` defaults a provider's missing token counts to `0`. A provider that streams no `usage` made the engine record `undefined`, and the session refused the chunk as non-JSON-serializable, ending the turn.
- `@freddie/freddie-sandbox` still exports its policy vocabulary and the Node provider from one index, and `tool-bash` imports the vocabulary. The page bundle replaces `@freddie/node-addon-landlock-run` with an inert module; splitting the vocabulary into its own subpath would remove that replacement.

## Alternatives considered

**Reuse `fs-local` and `bash-local` over a Node-shaped runtime.** `fs-local` needs bigint `stat`, file handles, `link` and atomic renames; thebird's file system lives in the shell worker, and the page reaches it only through asynchronous `fsOp` calls. A seam provider over `fsOp` is smaller and honest about that boundary.

**Run the host inside the shell worker.** It would give the runtime synchronous file system access, but then the host shares a thread with the shell engine and the web client's transport has to cross a second worker boundary. Rejected for the first stage; the page-side host reaches the worker only through `fsOp` and the bash tool channel.

**A `runtime-thebird` package in Freddie.** The runtime is assembled from thebird's shims, which Freddie cannot depend on. Putting it in Freddie would need thebird as a dependency or a copy of its shims.

**Patch Freddie sources in the bundle build.** Rewriting `attribution.js` at build time hides a real portability defect; the source fix is one line.

## Consequences

- `AsyncLocalStorage` has no browser equivalent. thebird's replacement holds a store from `run()` until the operation settles. It is correct for one agent turn at a time and leaks the store to unrelated concurrent work, so concurrent agents in one page can see each other's initiator.
- A background shell command is refused (`ShellExecutor.start` throws); the page shell runs one command at a time.
- The pinned commit must be committed in this repository; the vendor script records whether the checkout was dirty.

## Verification

A real Chromium page (thebird's built site served with COOP and COEP) booted the roster and ran one agent turn on `meta/muse-ember-1.1:free`; `write` created `/workspace/hello.txt` through thebird's shell worker file system and the agent answered. The same bundle runs under Node against a stub OpenAI server in thebird's `test/freddie-host.test.mjs`.

## Follow-up: serving the web UI from the page

No Freddie source changed for this. The client already honours `globalThis.__FREDDIE_TRANSPORT__` and `AbstractApiClient` already speaks SSE over any `doFetch`, so the page host exposes `toFetchHandler(apiProxy).fetch` and the embedding desktop tunnels the client's `fetch` over `postMessage`. The host adds 13 roster entries for `apiProxy`: Freddie's `session-projection`, `subagent`, `session-query` (base engine), `terminal`, `user-questions`, `directory-picker-browse`, `workspace` and `host-apiproxy`, plus page-owned in-memory `storageDomain`, `sessionPersistence` and `attachments` providers, an `llm` adapter that only lists the configured model so `routeServed` accepts the agent-gm provider, and a `thebird_desktop` tool. The typert controllers stay Node-side, so those UI panels answer 404 in the page; sessions last for the page's life. Witnessed in Chromium by sending a prompt from the Freddie UI in a web-xfce window and reading the written file from thebird's `/workspace`.
