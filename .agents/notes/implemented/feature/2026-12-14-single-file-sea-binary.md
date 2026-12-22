# Agent Note: the headless CLI ships as a single-file Node executable

Status: implemented

## Problem

Freddie runs from a checkout (`pnpm freddie`) or an npm install. A user without Node 24, pnpm and a resolved 218-package workspace cannot run it, and a release page cannot offer one download per OS and architecture. The goal is one self-contained file per target (Linux, macOS and Windows on x64 and arm64) that boots the `headless` and `web` profiles.

Two single-file runtimes were considered. txiki.js (`tjs compile`) gives a 9.6 MB binary that starts in 15 ms, but Freddie reaches Node through the 24-module runtime adapter and a ledger that Freddie itself recorded when it carried a txiki runtime (removed in `f5329a7b`; `git show f5329a7b^` restores its Agent Notes). A Node single executable (SEA) is the Node binary with the bundle injected, so every Node API the adapter wraps is present.

## Decision

`node scripts/binary/build.mjs --out <file>` produces the executable; `node scripts/binary/smoke.mjs --binary <file>` witnesses it. Per target OS, run the build on that OS and architecture with Node 24 from nodejs.org (the official binary carries the SEA fuse):

- Linux x64 or arm64: `node scripts/binary/build.mjs --out dist/freddie-linux-x64`.
- macOS arm64 or x64: the same command; the script removes the Node signature before injection and ad-hoc signs after (`codesign --sign -`), which Apple Silicon requires.
- Windows x64 or arm64: `node scripts/binary/build.mjs --out dist/freddie-win32-x64`; the script appends `.exe`.
- Cross-injection from one host: `--node <target node binary> --target <linux|darwin|win32> --ripgrep <target rg> --no-code-cache`. The blob is platform independent when no code cache is requested; macOS still needs `codesign` on a Mac.

How it works:

- esbuild (0.28.2) and postject (1.0.0-alpha.6) install on demand into a temp directory, never into the workspace.
- The entry (`scripts/binary/entry.js`) installs a runtime, replaces `ModuleLoader.fromInternal` with a static module map, and calls the same `main()` as `apps/cli/src/bin.js`.
- The map has one lazy `import()` per plugin package that the `base`, `headless`, `web-app` and `agent-team-profile` bundle patches and the shipped agent presets name, plus the two directory pickers that `directory-picker-auto` chooses at run time; esbuild bundles each. The map's `hot: false` makes profile-boot disable the hmr row and the user-patch watchers.
- Files the CLI reads relative to `import.meta.url` (`apps/cli/package.json`, the bundle manifests and `cordis.patch.yml`, the agent-preset tree) are embedded as text and served by `scripts/binary/vfs.js` through the runtime's `fs` and `fs/promises`. esbuild rewrites each file's `import.meta.url` to a virtual `file:///C:/$freddie/<repo path>` URL.
- The two worker entries (`code-runtime-worker-thread`, `workflow-worker-thread`) are bundled separately; the runtime's `Worker` starts them from embedded source with `eval: true`. The build fails when a bundled module names a `worker.js` that is not listed.
- `@freddie/freddie-typert-loader` is replaced by `scripts/binary/typert-loader.js`, which registers the same manifests from a build-time map instead of resolving `package.json` files.
- The browser client is bundled by `scripts/binary/client.mjs`: it boots the web profile from the checkout, reads the served import map and boot graph, and lets esbuild fetch every module through them, so the page needs 13 requests instead of 862. The files are SEA assets (or files beside `freddie.cjs`), addressed through the virtual filesystem under `apps/web/`. The four source-serving plugins (`client-modules`, `client-css-manifest`, `client-vendor-modules`, `client-hmr`) are replaced: one stub publishes the boot graph of the mounted plugins, the others do nothing. A client import whose name is computed at run time cannot be bundled, so `api-remotes` names its two optional contributions literally.
- `--script <directory>` writes `freddie.cjs`, the client files, and `node-pty` and `sharp` for `--target` and `--arch` instead of an executable. Ripgrep then comes from `PATH`. The browser Linux machine of thebird uses this form for arm64.
- ripgrep is embedded as a SEA asset and extracted to the temp directory on first use (`stubs/ripgrep.js`); the build takes the host platform's `@vscode/ripgrep` binary or `--ripgrep`.
- `sharp` and `node-pty` resolve to stubs that throw a named error when called. Session search uses the embedded Node's `node:sqlite`.
- `apps/cli/src/main.js` exports `main()` so the launcher has one implementation.

What the binary does not support:

- Image attachments (sharp) and PTY sessions (node-pty) in the single file: each fails with the stub's error at use. The `--script` form has both.
- The `landlock-run` launcher is not embedded, and no landlock prebuild exists in this checkout, so on a host without bubblewrap (Linux) or `sandbox-exec` (macOS) the default `workspace-write` mode refuses `bash` exactly as the Node run does; `FREDDIE_PERMISSION_MODE=danger-full-access` runs it. Windows has no sandbox backend.
- `freddie plugin`, client hot reload and opening the default browser (the URL is printed instead): out-of-tree profile plugins cannot resolve against a static map (a name missing from the map fails with `no module bundled for <name>`).
- Code Mode `run_code` needs `module.stripTypeScriptTypes`, which the embedded Node provides; it prints Node's experimental warning on stderr.

## Alternatives considered

**txiki.js (`tjs compile`).** Rejected for now. The syntax is not the blocker: txiki 26.11.0 parses the esbuild bundle (`using` is lowered by esbuild, and native `using`, `await using`, `Symbol.dispose`, static blocks, `Array.fromAsync`, `Promise.withResolvers`, iterator helpers and top-level await all work). The blockers are runtime APIs: there is no synchronous filesystem (the headless boot path alone calls `readFileSync`, `existsSync`, `readdirSync`, `mkdirSync` and `symlinkSync` before the first model request, 62 `readFileSync` and 14 `spawnSync` call sites in total); `Atomics.wait` throws `cannot block in this thread` on the main thread, so a sync shim must run Freddie in a worker that blocks on a helper thread (verified to work in a worker); there is no `process`, `Buffer` (129 uses), `AsyncLocalStorage` (used by `core/agent` and the runtime seam; an approximation mixes async contexts), `node:vm`, `worker_threads` or `stripTypeScriptTypes`; `undici` (110 bundled files) would be replaced by txiki `fetch` with no proxy dispatcher; ripgrep and every native module cannot be embedded in a `tjs compile` output. Freddie carried a txiki runtime and removed it. Revisit when txiki ships synchronous file APIs and an `AsyncLocalStorage` equivalent.

**Bun or Deno compile.** Not evaluated: they replace the engine that the repository's Node 24 floor and the `node:` seam target, and Bun's `compile` has its own module-resolution differences.

**`pkg`-style snapshotting of `node_modules`.** The search code already knows a `pkg` sidecar ripgrep, but pkg is deprecated upstream and its snapshot format is separate from Node's own SEA support.

**Extracting the source tree to a cache directory and running real Node.** Keeps native packages working, but ships a runtime directory instead of one file and makes the first run slow.

**ESM main (`mainFormat: module`).** Rejected by the Node 24.22.3 single-executable loader tested here; the CommonJS bundle needs no top-level await because `entry.js` calls `main().catch(...)`.

## Verification

On Linux x64 with Node 24.22.3:

- `freddie --version` prints `0.1.1-rc.2`, `--help` prints the launcher usage, and `--profile headless --dump-config` is byte-identical to the Node run (383 lines, 91 plugin rows).
- `scripts/binary/smoke.mjs` completes a headless turn against a loopback stub OpenAI-compatible server (a 503 retried by `llm-retry`, a `write` tool call creating the file, the answer on stdout).
- A scripted turn runs `read`, `glob`, `grep` (the embedded ripgrep), `bash` and `run_code` (a bundled worker running `tools.glob`) with the same tool results under the binary and under `node apps/cli/src/bin.js`.
- Size: 140.1 MB on a 126.9 MB Node base (the blob adds 13.1 MB, including the V8 code cache and the 5.7 MB ripgrep). Startup: `--version` takes 130 to 145 ms without the code cache and 53 to 70 ms with it (the default when the base binary is the running Node); `node apps/cli/src/bin.js --version` takes 70 to 90 ms.
- Not run: macOS and Windows builds, arm64 targets, and the landlock and bubblewrap sandbox backends.

## Consequences

- One download per target, no Node install, same launcher behavior. The cost is a 130 MB file and a CommonJS bundle that must be rebuilt for every Freddie change; the package set is a build-time snapshot.
- Plugins that the profile layers add after the build never load; `--patch` overlays and the user layer may change config but not the package set.
- A new `new Worker(...)` module, a new native dependency or a new `import.meta.url` asset read is invisible until the binary runs; the build fails only for unlisted workers, and `smoke.mjs` covers the model turn and one tool, not every tool.
- Code-cache blobs are tied to the Node version and architecture that made them, so cross-target builds use `--no-code-cache` and start more slowly.
