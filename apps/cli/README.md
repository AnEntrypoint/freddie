# `@freddie/freddie`

The `freddie` command is the product launcher for profiles: ordered stacks of plugin-bundle patch layers under the user's own overrides. [`src/args.js`](src/args.js) owns the command grammar, and [`src/bin.js`](src/bin.js) loads only the selected runner. Invalid commands, options from another mode, configuration errors, and boot failures exit nonzero. A composition error (an unknown profile, a missing or malformed `--patch` overlay or patch file) prints its one `freddie: …` line, with no stack, before anything boots. Once a profile boots, every `ctx.logger.error` prints to stderr as `freddie: [<logger name>] <message>`, stack included; warnings, info and debug stay in the logger's in-memory buffer, so a plugin that fails to start or to reload is visible without making routine runs noisy.

## Entry modes

| Command | Purpose |
|---|---|
| `freddie --profile <name>` or `freddie <name>` | Boot the named profile under `$FREDDIE_HOME/profiles/<name>`; without `--profile` the first argument is the profile and the rest go to the app. |
| `freddie --profile headless "job"` | Run one fresh persisted session, print the final answer, and exit. |
| `freddie web` | Alias of `--profile web`. |
| `freddie plugin --profile <name> <pnpm args>` | Manage a profile's plugins by forwarding to pnpm in the profile directory. |

The invoking directory is the default workspace root. The `web` and `headless` profiles auto-initialize on first use from shipped templates; any other profile must be created through `freddie plugin`.

## App arguments

The launcher parses only its own flags and hands everything after them to the booted profile, where any injected app plugin may parse the shared immutable snapshot ([`freddie-cmdline`](../../packages/boot/cmdline/README.md)). Launcher flags therefore come first, and the first token the launcher does not recognize starts the app's arguments:

```sh
freddie --profile web --port 8080       # --port belongs to the web app
freddie --profile tui --resume <id>     # example, assuming the tui profile is installed; --resume belongs to the terminal app
freddie --profile headless "run the tests"
freddie --profile web --help            # the web app's flags, not the launcher's
freddie --help                          # the launcher's own help
```

## Profiles

A profile directory holds a `package.json` (out-of-tree plugin dependencies plus the profile manifest `freddie.profile` with its ordered `bundles` list) and a `cordis.patch.yml` (the user's own patch layer).

The tree composes over an empty root:
- each bundle's patch in `freddie.profile.bundles` order
- then the profile's `cordis.patch.yml`, then the home-level `$FREDDIE_HOME/cordis.patch.yml`
- then `--patch` overlays

Bundles named in `freddie.profile.bundles` resolve from the freddie installation first (`@freddie/freddie-base`, `@freddie/freddie-web-app`, `@freddie/freddie-headless`), then from the profile's own `node_modules`, where pnpm installs out-of-tree plugins.

Use `--dump-default-config` and `--dump-config` to inspect the composed tree without booting it.

The [CLI behavior reference](reference/README.md) owns exact layer precedence, flags, shutdown behavior, deployment defaults, and source execution.

## Startup

`freddie --profile web` starts a child with `--expose-internals` before it loads the runtime or the launcher: [`src/launch.js`](src/launch.js) `selectsWebProfile` reads only the launcher flags and a false negative falls back to the check in `main()`. The child holds an IPC channel to the launcher and shuts down gracefully when it closes, so stopping the launcher alone never leaves a server behind. A profile launch enables Node's compile cache in `$FREDDIE_HOME/cache/compile` (`NODE_DISABLE_COMPILE_CACHE` turns it off, `NODE_COMPILE_CACHE` is Node's own and wins at process start); Node keys each entry by the source's content hash, so an edited file recompiles and a stale entry cannot run. The web profile mounts `hmr` with no roots and adds the workspace `src/` directories through `hmr.watchRoots` once boot has finished. `node scripts/bench-startup.mjs` reports median time-to-URL for `web`, time-to-first-model-request for `headless` against a local stub provider, and peak RSS (`--compare <bin.js>` interleaves two checkouts).

## Development

The workspace is buildless: from the repository root, `pnpm freddie <args...>` runs `apps/cli/src/bin.js` directly under Node and forwards every argument — no build step is required, in a fresh checkout or otherwise; the [source-execution reference](reference/README.md#source-execution) owns the module-resolution contract.

## Parity witnesses for the Stage 5 cuts

These run the real CLI against a local fake streaming model server, under Node or edge.js, and are the "before the cut" half of each witness:

- `test/compaction-turn.js`: with tiny thresholds the first step boundary compacts: the summarizer request, the `compaction/start`, `summary`, `end` events (a second cycle ends with the shrink error), and the follow-up request carrying the `<compacted-summary>` message are recorded.
- `test/support/web.js` starts that server and the fake model. Every server the test support starts (`support/harness.js` and `support/web.js`) runs in its own process group (`support/procs.js`): it is killed as a group, which matters because the web profile re-executes itself with `--expose-internals` and killing only the parent leaves the real server running; it is killed again on exit, `SIGINT`, `SIGTERM`, `SIGHUP`, an uncaught error and an unhandled rejection; and after the kill the support waits for the group and for any process whose command line names the test's temporary directory to disappear, and fails the test if one does not. `test/web-leak.js` checks this: a server is visible while running, `assertGone` fails while it runs, and a normal stop, a forgotten stop, a failing test body and a `SIGTERM` each leave nothing behind (disabling the exit guard makes it fail).
- `test/support/harness.js` is the shared fake server and CLI runner these two use.
- `test/resolve-plugins.js`: every bundle row resolves to the same file under Node and `resolveFrom`.
