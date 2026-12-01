# `@freddie/freddie`

The `freddie` command is the product launcher for profiles: ordered stacks of plugin-bundle patch layers under the user's own overrides. [`src/args.js`](src/args.js) owns the command grammar, and [`src/bin.js`](src/bin.js) loads only the selected runner. Invalid commands, options from another mode, configuration errors, and boot failures exit nonzero.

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

## Development

The workspace is buildless: from the repository root, `pnpm freddie <args...>` runs `apps/cli/src/bin.js` directly under Node and forwards every argument — no build step is required, in a fresh checkout or otherwise; the [source-execution reference](reference/README.md#source-execution) owns the module-resolution contract.

## Parity witnesses for the Stage 5 cuts

These run the real CLI against a local fake streaming model server, under Node or edge.js, and are the "before the cut" half of each witness:

- `test/fx-headless-turn.js`: under fx freddie with node absent from PATH, `--profile headless "say hi"` prints the streamed answer through the default agent-fx engine; the server sees a bearer key, a usage-reporting stream, a system prompt and the tool list.
- `test/fx-agent-turn.js`: the tool turn through the default engine on fx: the model calls `read` on a workspace file and then answers. It compares the stdout, the session log's event-type sequence, the tool call and result, and that the file contents reached the follow-up request, against `test/agent-turn-fixture.json`.
- `test/fx-retry-turn.js`: the first tool-carrying task request is answered 429; the engine retries it through llm-retry's request-error waterfall, and the turn answers with the retry's stream.
- `test/fx-compaction-turn.js`: a long turn on fx compacts through beforeStep: the compaction events, the summarizer request, and the next request carrying the `<compacted-summary>` message and fewer messages than the uncompacted conversation, against `test/fx-compaction-turn-fixture.json`.
- `test/tools-turn.js`: one model message calls `read` (whole file, a range, a missing file), `glob`, `grep`, `write`, `edit` (a hit and a miss), a `write` outside every writable root (denied with the sandbox escalation text) and `todo_write`. It compares each tool result and the files left behind with `test/tools-turn-fixture.json`; the same run under `FREDDIE_PERMISSION_MODE=danger-full-access` fails because the denied write succeeds.
- `test/compaction-turn.js`: with tiny thresholds the first step boundary compacts: the summarizer request, the `compaction/start`, `summary`, `end` events (a second cycle ends with the shrink error), and the follow-up request carrying the `<compacted-summary>` message are recorded.
- `test/fx-subagents-turn.js`: the lead calls `spawn_teammate` and `wait_agent`; the child session (descriptor, its own request with one extra tool), the lead's tool results and the completion message the lead receives are recorded. The child's reply is delayed so the wait is deterministic.
- `test/acp-turn.js`: `--profile acp` over stdio: `initialize`, `session/new`, a text prompt, a prompt whose model calls `read`, and a prompt for an unknown session (JSON-RPC error `-32602`). The streamed `session/update` messages and responses are recorded; the current behaviour streams message chunks only, with no tool-call updates.
- `test/escalation-turn.js` and `test/acp-escalation.js`: a write outside every writable root is denied with the escalation hint; the retry with `sandbox_permissions` and a justification asks for approval. Headless has no approval channel and answers `unavailable`; over ACP the client receives `session/request_permission` for the `tool_call` it already saw, and allowing it creates the file. A retry without a justification is rejected as an invalid escalation.
- `test/web-turn.js`: the web profile started on a free port, driven over its HTTP API the way the UI is: `host.describe`, `session.create`, `session.prompt` with a tool turn, `session.history` (event sequence, the presenter views of the tool call and result, the projections block and the turn outline), `session.rename`, `session.list`, `session.fork` and its history, `session.models`, `session.cancel` on an idle session, and the error answers for an unknown session and a bad payload. Nothing here needs a browser; the client modules are not covered.
- `test/support/web.js` starts that server and the fake model. Every server the test support starts (`support/harness.js` and `support/web.js`) runs in its own process group (`support/procs.js`): it is killed as a group, which matters because the web profile re-executes itself with `--expose-internals` and killing only the parent leaves the real server running; it is killed again on exit, `SIGINT`, `SIGTERM`, `SIGHUP`, an uncaught error and an unhandled rejection; and after the kill the support waits for the group and for any process whose command line names the test's temporary directory to disappear, and fails the test if one does not. `test/web-leak.js` checks this: a server is visible while running, `assertGone` fails while it runs, and a normal stop, a forgotten stop, a failing test body and a `SIGTERM` each leave nothing behind (disabling the exit guard makes it fail).
- `test/support/harness.js` is the shared fake server and CLI runner these two use.
- `test/resolve-plugins.js`: every bundle row resolves to the same file under Node and `resolveFrom`.
