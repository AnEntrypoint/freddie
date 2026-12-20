# Agent Note: Session content search runs on Node's built-in SQLite

Status: implemented

## Problem

`@freddie/freddie-session-query-sqlite` opened its FTS5 index through the `libsql-plugkit-client` Git dependency. That client loads `libsql.wasm` from `~/.agentplug/plugins` or its own `bin/`, while its postinstall script downloads an unsigned `plugkit.wasm` from the latest plugkit-bin release, checks only its size, and writes a file the client never reads. The workspace denied that script, so no install path supplied the runtime file: on every host without a separately provisioned `libsql.wasm`, the first web sidebar search and every `session_search` tool call failed with `plugkit-client: libsql.wasm not found`. The npm `plugkit-wasm` package carries only a 138 MB `plugkit.wasm`, not `libsql.wasm`.

The client also had no shared-memory VFS, so `journalMode: wal` silently fell back, and it read JSON `null` bindings back as the string `"null"`, which the package worked around by rewriting `null` placeholders into literal `NULL`. The single-file binary stubbed it out, so search never worked there.

## Decision

The index opens a `DatabaseSync` from Node's built-in `node:sqlite`, which ships FTS5 and needs no flag on the supported engine floor (`>=24`). It is reached through a new `sqlite` seam of `@freddie/freddie-runtime` (`src/sqlite.js`, exporting `DatabaseSync`), which `@freddie/freddie-runtime-node` fills from `node:sqlite`; `openSearchDatabase` imports the seam lazily, so `openAt: never` and an unsearched `first-search` open no handle. The schema, version, application id, reset guard and query SQL are unchanged.

The `libsql-plugkit-client` dependency, its `allowBuilds` row, its import-map row and the binary's stub are removed. `journalMode` is applied as written, so a file index in `wal` mode runs with `-wal`/`-shm` sidecars, and `null` binds natively.

This replaces the earlier installer policy (pin the client, deny its installer, rely on a system-supplied `libsql.wasm`), whose reasoning still holds: the installer downloaded an unverified artifact that did not satisfy the client's runtime resolution, so approving it was never an option.

## Alternatives considered

**Approve the client's postinstall.** It downloads an unsigned latest release, verifies nothing but size, and installs `plugkit.wasm`, which the client does not load; search would still fail.

**Provision `libsql.wasm` from a Freddie script or pass `wasmPath`.** No verified distribution of `libsql.wasm` exists in any registry the workspace uses, so Freddie would own fetching and pinning a binary for one consumer while Node already embeds SQLite with FTS5.

**Keep relying on a system-supplied `~/.agentplug` runtime.** Search then works only on hosts that happen to run the gm toolchain, and fails at the first query elsewhere, which is the defect.

**Import `node:sqlite` directly in the package.** Shipped code reaches Node built-ins only through `@freddie/freddie-runtime` seams (`packages/util/runtime/test/aliases.js` enforces it), so another runtime can supply or omit SQLite explicitly.

## Consequences

- Session content search works on a fresh checkout, in the web sidebar and through the `session_search` tools, and in the single-file binary, with no download, native addon or WASI module.
- `pnpm install --lockfile-only` and `pnpm install --frozen-lockfile` cover the whole workspace again; no filter excludes this package.
- Every SQLite call is synchronous on the event loop, as the wasm client's calls already were.
- A runtime other than Node must provide `sqlite.DatabaseSync` before a composition mounts this package with search enabled.

## Verification

Before the change, a web profile with a prompted session answered `session.search` for a word in that session with `internal`: `session-search SQLite index failed to open: plugkit-client: libsql.wasm not found`. After it, the same search returns the session with the matching snippet, before and after a restart; a headless `session_search` tool call returns the earlier session's hit; a file index opened with `wal` reports `journal_mode = wal` with owner-only `0600` files, and `null` binds round-trip as `null`.
