# Agent Note: The page host lists sessions without reading them one by one

Status: implemented

## Problem

The in-page Freddie host answers its first `session.list` only after the workspace registry has indexed every stored session, and the registry did that with serial awaits: one OPFS round trip per session header, one `realpath` and `stat` round trip to the shell worker per header, and a `GmSessions.list()` that read and parsed every gm session record in full (`exists`, `read`, `JSON.parse`, one record at a time). `snapshots()` ran twice during start (workspace init and the first list), so a store of 40 one-prompt sessions cost 85 `exists` and 80 `read` worker calls and, measured with the CPU throttled 4x, 915 ms of `start()` and 393 ms to the first `session.list` answer, against 266 ms and 7 ms for an empty store. The cost grew with the number and size of sessions, not with what the first screen needs.

## Decision

- `workspace` resolves each distinct header `cwd` once (`resolveCwd`) and awaits all of them together; the registry applies the outcomes to the header index in header order, so the observable state is the serial result.
- `GmSessions.scan(wanted)` lists the record ids, stats the wanted records in parallel and reads only those whose `size:mtimeMs` revision changed, using gm-lib's own `createSessionStore(...).list()` on a host whose `list` answers the single record, so the summary format stays gm-lib's. `list()` is `scan()` without a filter. The page's `snapshots()` asks for summaries only of records that have no OPFS log; the ids alone decide which Freddie sessions are already mirrored.
- The page store keeps the directory handles it has opened and offers `files(path)` (one `entries()` pass, one `getFile()` per file, a lazy `head(limit)`); `snapshots()` reads files in parallel and keeps each session header in memory by file name, because a session header is written once at creation.
- The bundle is built with `zod` minus its `locales` namespace (198 KB minified of 1,195 KB), which the host never reads.
- The page starts the host on idle after it tells its parent it is ready, so the first tunnel request meets a running host, and opens the OPFS store in parallel with importing the bundle.
- The shell worker is spawned by an inline script in `terminal.html` and adopted by `shellClient`, instead of after the page bundle has been parsed and evaluated.

## Alternatives considered

**Code-splitting the preset packages behind dynamic `import()`.** Measured: only 72 KB of the 1.19 MB is reachable solely from the preset rows, the rest is shared with eager roster entries, and 30 chunks add a request waterfall; `import()` of the host got slower, so it was not kept.

**Deferring roster entries until after `start()` resolves and gating `fetch`.** The UI's first calls (`host.describe`, `session.list`, `agentPreset.list`, settings, workspaces) already depend on most services, so the gate would wait for the same entries.

**A persisted summary cache for gm records.** Removes the first-boot read entirely but adds an on-disk format that must track gm-lib's record shape; the in-memory revision cache already removes every read for sessions that Freddie mirrors.

**Making the cordis context cheaper** (it captures an `Error` stack for each injected property read, about 2,400 per boot and first prompt, and builds a Proxy per injected access). A fraction of `start()` CPU, but a framework change with a wide blast radius; left for a separate change.

## Consequences

- Sessions held in both stores cost no gm record read at boot; only gm-only sessions (written by the terminal's `gm`) and records that changed are read and parsed.
- A gm record rewritten with the same size and the same `mtimeMs` is served from the cache until the next change.
- A damaged gm record counts as mirrored (its id is listed) where it used to be skipped, so `backfill` does not rewrite it; the next Freddie turn overwrites it.
- The host settings (`provider`, `baseUrl`, `model`) are read when the host starts, which on a page with a parent is now at idle rather than at the first request.
- The held shell worker exists only on a cross-origin isolated page; otherwise `shellClient` spawns as before.
