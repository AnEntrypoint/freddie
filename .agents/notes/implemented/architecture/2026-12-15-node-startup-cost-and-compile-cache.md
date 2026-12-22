# Agent Note: Node startup cost, compile cache and deferred work

Status: implemented

## Problem

`freddie --profile web` took about 1.5 s from process start to the `freddie web:` line and `--profile headless` about 0.85 s to its first model request on a 4-core box. The sampled profile showed one single-threaded stream of work: about 850 modules (5.8 MB of source) compiled, resolved and linked on every launch, the web child re-executed under `--expose-internals`, a full chokidar scan of the workspace `src/` directories before the web server reported ready, the client import graph lexed and every client tree read twice, the `node:http` ESM facade loading Node's internal undici, and `sharp` and `turndown` (with `domino`) loaded before any image or HTML fetch.

## Decision

- `apps/cli/src/bin.js` enables Node's compile cache in `$FREDDIE_HOME/cache/compile` for profile launches and flushes it after `main()` returns, so a web process killed after boot still leaves a warm cache. Node validates each entry against the source's content hash, so a same-size edit recompiles.
- The web profile starts its `--expose-internals` child from `launch.js` before loading the runtime and commander; `main()` keeps its own check as the fallback.
- The web profile mounts `hmr` with `root: []` and `profile-boot` adds the `src/` roots through the new `hmr.watchRoots` after boot.
- `client-modules` lexes the import closure only for `immediately` rows (the only consumers of `scripts`) and exposes `scannedAt(id)`; `client-hmr` arms a watcher before its snapshot and rescans a tree only when a file changed within two seconds before the scan or later.
- `runtime-node` reads `node:http` and `node:https` with `process.getBuiltinModule`, which skips the ESM facade that evaluated every lazy getter on `node:http` and loaded internal undici.
- `attachment-local` (`sharp`) and `tool-web` (`turndown`) load their native or heavy dependency at first use through `createRequire`.
- The loader asks `hasTasks()` instead of materialising every task per entry, and `typert-loader` and `client-modules` build the mounted-name set once per flush.
- The Cordis context proxy creates its "without inject" and "without provide" errors where it throws them. It used to create one, with a stack trace, on every service read. `internal/get`, `internal/set`, `accessor` and `reflect.set` therefore no longer receive an `error` argument, and the message and the first stack frame a plugin author sees are unchanged.
- `scripts/bench-startup.mjs` is the repeatable measurement.

## Alternatives considered

**A persisted module-resolution cache.** A `registerHooks` resolve hook that replays recorded results saved roughly 60 to 100 ms, but a cached result stays wrong after a dependency upgrade or a moved workspace file and nothing cheap detects that, so it was dropped.

**`--max-semi-space-size` or `--min-semi-space-size` for the web child.** `--min-semi-space-size=16` cut scavenge pauses from about 85 ms to 55 ms over the first three seconds and added about 16 MB of RSS; the wall gain was inside the noise, so it was dropped. The headless path cannot take the flag without a re-exec.

**Skipping the parent process.** `--expose-internals` is a launch flag, so the child has to be a new process; only the parent's own work was cut.

**Caching the client scan by file stat.** It would remove the remaining read-and-hash pass (about 30 ms) but makes a content revision depend on timestamps.

## Consequences

Medians of ten interleaved runs on a shared 4-core box (this branch against origin/main, `node scripts/bench-startup.mjs --runs 10 --compare`; ms, wall):

| Surface | Base | Now |
| --- | --- | --- |
| web cold (fresh home) | 1434 | 1002 |
| web warm (cache primed) | 1219 | 700 |
| headless cold | 818 | 785 |
| headless warm | 699 | 632 |

Creating the context errors only when thrown was measured later on its own, on a busy box: median CPU time to the URL line fell from 1130 to 1060 ms (web warm, ten interleaved runs).

Peak RSS fell from 194 to 162 MB (web) and 168 to 153 MB (headless). The largest single saving is the compile cache. The first launch in a fresh `$FREDDIE_HOME` pays no extra wall time and writes about 5 MB. `hmr` starts watching later, so an edit in the first second after the URL line is not reloaded. A host that sets `NODE_DISABLE_COMPILE_CACHE` or has an unwritable home runs as before (the unwritable case prints one stderr line). What remains is module loading (resolution, link, compile) and the plugin applies on one thread; the web profile still polls the watched `src/` directories (`usePolling: true`), which costs about 14% of a core while idle.
