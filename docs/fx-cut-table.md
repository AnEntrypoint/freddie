# fx cut table (stage 0, freddie half)

Ledger: the txiki engine was removed; edge.js is the engine. Txiki-specific sections and lines were deleted with the removal; this line is the record.

## Totals

| decision | packages now | source lines now | packages before this pass |
|---|---|---|---|
| cut | 87 | 42402 | 87 |
| move | 157 | 142549 | 158 |
| drop | 0 | 0 | 0 |
| total | 244 | 184951 | 245 |

## Cut table

| decision | family | packages | lines | fx evidence | reason | packages in the row |
|---|---|---|---|---|---|---|
| cut | browser-experimental | 5 | 825 | fx/src/tools/browser | fx has a native Browser tool | browser-use, computer-use, experimental-browser-use-browserskill, experimental-browser-use-chrome-devtools-mcp, experimental-browser-use-runtime |
| cut | code-runtime | 2 | 1184 | fx/src/core/runcode | fx runs code natively | code-runtime, code-runtime-worker-thread |
| cut | compaction | 5 | 1631 | fx/src/core/compactor | fx has a native compactor | command-compact, compaction, compaction-basic, compaction-image-offload, compaction-tool-result-pruner |
| cut | context-attachments | 2 | 945 | fx/src/core/image | fx reads images natively | attachment, attachment-local |
| cut | context-attachments | 3 | 219 | fx/src/core/output | fx retains tool output natively | spill, spill-local, spill-policy |
| cut | context-attachments | 1 | 1335 | fx/src/builtins/instruction_watch.zig | fx watches instruction files natively | agent-instructions |
| cut | delegation-planning | 14 | 7373 | fx/src/core/subagent | fx has native subagents, goals, todo and cron | command-goal, goal, goal-round-driver, plan-mode, schedule, subagent, subagent-fork-in-process, subagent-in-process-driver, subagent-spawn-in-process, tool-goal, tool-subagent, tool-subagent-control, tool-subagent-report, tool-todo |
| cut | files | 5 | 2853 | fx/src/tools/filesystem | fx has native file tools | fs, fs-local, tool-fs, tool-fs-search, tool-str-replace-editor |
| cut | host-transport | 1 | 588 | fx/src/acp | fx has a native ACP server | acp |
| cut | interaction-permissions | 6 | 1936 | fx/src/core/permissions | fx has a native permission gate and approval flow | auto-review, commands, permission-presets, tool-ask-user, user-approval, user-questions |
| cut | loop-composition | 10 | 6718 | fx/src/core/agent | fx has the native agent loop, session and tool dispatch | agent, agent-default-model, agent-loop, agent-tool-presentation, repeat-tool-reminder, scope, session, system-prompt, timeout-guard, tools |
| cut | mcp | 1 | 695 | fx/src/mcp | fx has a native MCP client | mcp-client |
| cut | model | 5 | 5891 | fx/src/builtins/providers.zig | fx has native providers, including an anthropic-messages codec | llm, llm-deepseek, llm-pi-ai, llm-retry, token-meter |
| cut | shell-jobs | 12 | 4099 | fx/src/core/shell_command | fx has native shell, jobs and terminal | bash-local, jobs, jobs-local, shell, shell-env, subprocess, subprocess-local, terminal, terminal-bash, tool-bash, tool-bash-persistent, tool-jobs |
| cut | skills | 3 | 1734 | fx/src/core/skills | fx has native skills | skill, skill-filesystem, tool-skill |
| cut | state-policy | 1 | 693 | fx/src/core/workspace | fx has a native workspace model | workspace |
| cut | state-policy | 1 | 215 | fx/src/core/auth | fx has native auth | authorization |
| cut | state-policy | 2 | 700 | fx/src/core/auth | fx has native credentials | credentials, credentials-local |
| cut | state-policy | 3 | 796 | fx/src/core/feedback | fx has native feedback | anonymous-user-id, command-feedback, message-feedback |
| cut | state-policy | 2 | 765 | fx/src/core/config | fx has native settings | settings, settings-file |
| cut | web | 3 | 1207 | fx/src/tools/web | fx has native FetchURL and WebSearch | tool-web, web, web-fetch-http |
| move | code-runtime | 1 | 4503 | - | Cordis extension runner; fx has no Cordis | cordis-host-runner |
| move | code-runtime | 1 | 5835 | - | Cordis extension tool; fx has no Cordis | tool-cordis |
| move | composition-boot | 20 | 7313 | - | Cordis composition, profiles and boot are freddie-owned; fx has no Cordis (docs/fx-split.md, composition-boot) | acp-app, agent-presets, app-boot, base, cmdline, config-editor, cordis, cordis-plugin-group, cordis-plugin-hmr, cordis-plugin-include, cordis-plugin-loader, cordis-plugin-timer, cosmokit, freddie, headless, persona, plugin-manager, schemastery, sdk-app, web-app |
| move | composition-boot | 1 | 117 | - | Cordis logger exporter: renders Cordis log messages (plugin label, level prefix, time, colors, diff) through console, and has a browser build; fx logging is the run_code console byte sink (src/core/runcode/runcode.zig) and a debug trace (src/core/shared/debug_trace.zig), neither renders Cordis messages | cordis-plugin-logger-console |
| move | composition-boot | 1 | 300 | - | generic adapter over the fx:host capability table: one Cordis service per present capability through a Proxy; replaces per-capability packages | host-adapter |
| move | composition-boot | 1 | 2 | - | profile; fx has no Cordis | agent-team-profile |
| move | composition-boot | 1 | 8494 | - | rewritten on fx:host in stage 4; the only seam to the host | runtime |
| move | context-attachments | 3 | 1899 | - | freddie reference semantics | file-reference, file-reference-local, session-reference |
| move | context-attachments | 2 | 413 | - | no verified fx counterpart | time-context, tmux-context |
| move | delegation-planning | 2 | 1822 | - | fx has no agent-team workflow; superagent and tower are not compared | experimental-agent-team, experimental-tool-agent-team |
| move | delegation-planning | 1 | 396 | - | fx has no ralph loop | tool-ralph |
| move | delegation-planning | 3 | 1835 | - | fx has no workflow scripts | tool-workflow, workflow, workflow-worker-thread |
| move | files | 1 | 69 | - | freddie policy; no verified fx counterpart | fs-observation-policy |
| move | files | 1 | 116 | - | stays with the sandbox decision (gap G2) | fs-sandbox |
| move | gui | 53 | 75933 | - | GUI JavaScript stays; served and hot reloaded from the JS root | client-connection, client-css-manifest, client-file-upload, client-hmr, client-locale, client-modules, client-shortcuts, client-ui-agent-preset, client-ui-artifacts, client-ui-attachment, client-ui-brand-official, client-ui-commands, client-ui-conversation, client-ui-cordis, client-ui-deliverables, client-ui-directory-picker-browse, client-ui-directory-picker-native, client-ui-goal, client-ui-input-trigger, client-ui-jobs, client-ui-layout, client-ui-message-feedback, client-ui-model-selection, client-ui-open-in-app, client-ui-permission-presets, client-ui-plan, client-ui-primitives, client-ui-reference, client-ui-renderer, client-ui-settings, client-ui-settings-general, client-ui-settings-models, client-ui-settings-plugin-inventory, client-ui-settings-plugins, client-ui-settings-subagent, client-ui-settings-web-search, client-ui-sidebar, client-ui-skill, client-ui-slots, client-ui-subagent, client-ui-theme, client-ui-tool, client-ui-trajectory, client-ui-user-questions, client-ui-workflow-run, client-ui-workspace, client-ui-workspace-files, client-vendor-modules, client-web, cordis-client-runner, session-log-export, web-frontend, webjsx |
| move | gui | 1 | 5224 | - | rewritten on fx:host in stage 4; the only seam to the host | client-runtime |
| move | host-transport | 1 | 201 | - | freddie SDK JSON-RPC; libfx has its own protocol (docs/host-interface.md section 3) | sdk-protocol |
| move | host-transport | 17 | 8470 | - | web UI backend, controllers and pickers; served through fx:host serve (docs/host-interface.md section 4, planned, gap G3) | api-plugin-manager-controller, api-settings-controller, api-workspace-controller, api-workspace-files, host-apiproxy, host-directory-picker, host-directory-picker-auto, host-directory-picker-browse, host-directory-picker-native, host-frontend-static, host-open-in-app, host-plugin-inventory, host-product-telemetry-otel, host-webserver, sdk-jsonrpc-server, typert-loader, typert-protocol |
| move | sandbox | 3 | 449 | - | fx has no OS sandbox beyond the permission layer (gap G2); the freddie sandbox stays until fx supplies one | sandbox, sandbox-local, sandbox-policy |
| move | sandbox | 1 | 1025 | - | sandbox decision (gap G2) | node-addon-landlock-run-workspace |
| move | session-log | 16 | 7284 | - | event-sourced format kept only as the projection the web UI reads (gap G4: three session formats exist) | session-artifacts, session-checkpoint-policy, session-persistence, session-persistence-jsonl, session-projection, session-projection-cache, session-query, session-query-sqlite, session-stats, session-telemetry, session-telemetry-otel, session-title, session-title-all-prompts-llm, session-title-first-prompt-llm, session-title-llm, session-turn-outline |
| move | session-log | 1 | 1171 | - | reads the freddie session format | tool-session-query |
| move | shell-jobs | 1 | 96 | - | stays with the sandbox decision (gap G2) | bash-sandbox |
| move | skills | 1 | 47 | - | badge shown in the web UI | skill-badge |
| move | split | 7 | 6322 | - | agent host half moves with the web UI backend; client half is GUI JavaScript | api-gateway, api-remotes, job-controller, remote-stream, session-controller, terminal-controller, typert-registry |
| move | state-policy | 4 | 2106 | - | settings, credentials and storage stay freddie contracts until compared in stage 5 | inspector, storage |
| move | util | 12 | 1107 | - | shared primitives; copies follow the host interface in stage 4 | atomic-write, brand, crypto, deque, home-paths, http-proxy, launch-environment, native-command, output-retention, time, timeout, values |

## Deleted so far (stage 7)

- Demos: `packages/examples/acp-demo`, `packages/examples/agent-spine-demo`, the `examples` workspace (`freddie-examples`, `examples/acp-agent`, `examples/web-cordis`), `scripts/demo-code-mode.mjs`, `scripts/demo-cordis.mjs` and the three `demo:*` scripts (commit f8abae66).
- Windows-only: `pwsh-local`, `pwsh-sandbox`, `tool-pwsh`, `tool-pwsh-persistent`, `sandbox-windows-acl`; the `pwsh` dialect of `terminal-bash`; the Windows ACL path of `sandbox-local`; `windows-inspector.js` and the `koffi` dependency of `subprocess-local`; the `win32` gating on the bash rows of the base, web and headless bundles and the agent presets; CI moved from `windows-latest` under `pwsh` to `ubuntu-latest` (commit abdd8a93).
- Package shells: 26 directories under `packages/` that held only `node_modules` and no `package.json` (the plan said 16). None was tracked by git, so this is a disk cleanup with no commit.
- Decided by the cut rule: `framework/logger-console` is a **move**, not a drop. It is the Cordis logger's exporter (per-plugin label, level prefix, time, colors, diff, written through `console`, with a browser build). fx's own logging is the `run_code` console byte sink (`src/core/runcode/runcode.zig`) and a debug trace (`src/core/shared/debug_trace.zig`); neither renders Cordis log messages, so fx does not cover what it does. It stays as it is.
- Windows host code, second pass (commits 37fc9fd3, 8c96e7e3, bf49a3ae): `open-in-app` is macOS and Linux only; `fs-local`, `session-persistence-jsonl`, `directory-picker-native` and `subprocess-local` lost their Windows files and branches, which removes `koffi` from the dependency set; the `win32` branches in `apiproxy`, the browse and auto directory pickers, the terminal controller's shell list, `attachment-local`, `credentials-local`, `storage-json`, `tmux-context`, `fs-sandbox`, `launch-environment` and `workflow-worker-thread` are gone. What remains is deliberate: the browser-side keyboard profile `web:windows` (a Windows browser can use a macOS or Linux host), WSL (`powershell.exe` to open a path), a Windows client's path separators in `attachment-local`, and two release scripts.s
- YAGNI pass (2026-11-22): the optional invariant subsystem, which no shipped profile, bundle, test or example mounted (`@freddie/freddie-invariants` and the 218 `src/invariant.js` companions); 18 files nothing imported (empty type stubs, the orphaned onboarding modal); the superseded vendored copies `cordis@4.0.1`, `cordis-plugin-loader@1.0.2` and `cosmokit@1.8.2`; the cosmokit and webjsx names nothing imports; the schemas the typert host and remote-client manifests repeated. Source lines per family before and after are in PENDING_VALIDATION.md.

## The host adapter

`packages/host/host-adapter` (`@freddie/freddie-host-adapter`) is the generic adapter the plan asks for. `src/services.js` is the one table from host capability id to Cordis service name, host namespace, exposed members and callability; `createHostAdapter(host)` provides one service per capability the host reports present, as a Proxy that reads the host live and throws `FxUnsupported` for anything the capability does not cover. A capability the host lacks is not registered, so a plugin that injects it does not run. It is tested in plain Node against a stub host with the shape of `host-interface.d.ts` (eleven cases, five red checks); when fx publishes `fx:host` the same adapter takes the real module.

## node: imports outside the runtime

Shipped code has none. Every `node:` or bare built-in import in apps and in package and framework `src` directories goes through a runtime seam subpath (`@freddie/freddie-runtime/fs` and the rest), and `packages/util/runtime/test/aliases.js` fails on a new one, naming the seam to use. What remains is release and build tooling that runs under Node by definition: 96 imports in 29 files (47 in 14 files under `scripts/`, 38 in 12 files under `native/landlock-run`, 11 in 3 files under package `scripts/` directories). By module: path 27, fs 22, child_process 14, url 10, util 8, os 5, crypto 4, module 2, timers/promises 2, assert/strict 1, readline/promises 1. The two modules outside the runtime's 25 (`assert/strict`, `readline/promises`) are marked tooling in the alias table.

## Third-party packages the agent side needs

48 packages are runtime `dependencies` of the loaded set (versions as declared). The fx loader (host-interface.md section 5.2, `<root>/node_modules` resolution) has to serve the agent-side ones as ES modules, or they must be bundled or replaced by a native capability.

| package | version range | used by | agent-side or GUI |
|---|---|---|---|
| zod | ^4.4.3 | 18: api-plugin-manager-controller, api-settings-controller, api-workspace-controller, api-workspace-files, commands, cordis-host-runner ... | agent |
| clsx | ^2.1.1 | 14: client-ui-attachment, client-ui-commands, client-ui-conversation, client-ui-directory-picker-browse, client-ui-input-trigger, client-ui-model-selection ... | GUI |
| commander | ^15.0.0 | 5: acp-app, freddie, headless, sdk-app, web-app | agent |
| js-yaml | ^5.4.1 | 5: agent-presets, app-boot, config-editor, cordis-plugin-include, skill-filesystem | agent |
| chokidar | ^5.0.0 | 4: cordis-plugin-hmr, credentials-local, settings-file, skill-filesystem | agent |
| diff | ^9.0.0 | 3: client-ui-trajectory, client-vendor-modules, tool-fs | both |
| yaml | ^2.9.0 | 3: config-editor, credentials-local, settings-file | agent |
| @opentelemetry/api-logs | ^0.220.0 | 2: host-product-telemetry-otel, session-telemetry-otel | agent |
| @opentelemetry/exporter-logs-otlp-http | ^0.220.0 | 2: host-product-telemetry-otel, session-telemetry-otel | agent |
| @opentelemetry/resources | ^2.9.0 | 2: host-product-telemetry-otel, session-telemetry-otel | agent |
| @opentelemetry/sdk-logs | ^0.220.0 | 2: host-product-telemetry-otel, session-telemetry-otel | agent |
| @shikijs/langs | ^4.3.1 | 2: client-ui-primitives, client-vendor-modules | GUI |
| @tanstack/virtual-core | ^3.17.7 | 2: client-ui-trajectory, client-vendor-modules | GUI |
| anser | ^2.3.5 | 2: client-ui-primitives, client-vendor-modules | GUI |
| katex | ^0.16.47 | 2: client-ui-primitives, client-vendor-modules | GUI |
| mdast-util-from-markdown | ^2.0.3 | 2: client-ui-primitives, client-vendor-modules | GUI |
| mdast-util-gfm | ^3.1.0 | 2: client-ui-primitives, client-vendor-modules | GUI |
| mdast-util-math | ^3.0.0 | 2: client-ui-primitives, client-vendor-modules | GUI |
| micromark-core-commonmark | ^2.0.3 | 2: client-ui-primitives, client-vendor-modules | GUI |
| micromark-extension-gfm | ^3.0.0 | 2: client-ui-primitives, client-vendor-modules | GUI |
| micromark-extension-math | ^3.1.0 | 2: client-ui-primitives, client-vendor-modules | GUI |
| micromark-factory-space | ^2.0.1 | 2: client-ui-primitives, client-vendor-modules | GUI |
| micromark-util-character | ^2.1.1 | 2: client-ui-primitives, client-vendor-modules | GUI |
| micromark-util-classify-character | ^2.0.1 | 2: client-ui-primitives, client-vendor-modules | GUI |
| micromark-util-sanitize-uri | ^2.0.1 | 2: client-ui-primitives, client-vendor-modules | GUI |
| micromark-util-symbol | ^2.0.1 | 2: client-ui-primitives, client-vendor-modules | GUI |
| micromark-util-types | ^2.0.2 | 2: client-ui-primitives, client-vendor-modules | GUI |
| shiki | ^4.3.1 | 2: client-ui-primitives, client-vendor-modules | GUI |
| ws | ^8.21.0 | 2: client-connection, client-hmr | GUI |
| @agentclientprotocol/sdk | 0.25.1 | 1: acp | agent |
| @babel/code-frame | ^7.29.0 | 1: cordis-plugin-hmr | agent |
| @earendil-works/pi-ai | ^0.85.1 | 1: llm-pi-ai | agent |
| @joplin/turndown-plugin-gfm | ^1.0.67 | 1: tool-web | agent |
| @modelcontextprotocol/sdk | ^1.29.0 | 1: mcp-client | agent |
| @opentelemetry/api | ^1.9.1 | 1: session-telemetry-otel | agent |
| @vscode/ripgrep | ^1.18.0 | 1: tool-fs-search | agent |
| chrome-devtools-mcp | 1.9.0 | 1: experimental-browser-use-chrome-devtools-mcp | agent |
| es-module-lexer | ^3.0.3 | 1: client-modules | GUI |
| eventsource-parser | ^3.1.0 | 1: llm-deepseek | agent |
| fflate | ^0.8.2 | 1: host-apiproxy | agent |
| libsql-plugkit-client | github:AnEntrypoint/libsql-plugkit-client | 1: session-query-sqlite | agent |
| node-addon-require-builtin | ^0.1.4 | 1: freddie | agent |
| node-pty | 1.2.0-beta.15 | 1: subprocess-local | agent |
| open | ^11.0.0 | 1: web-app | agent |
| picomatch | ^4.0.3 | 1: cordis-plugin-hmr | agent |
| sharp | ^0.35.3 | 1: attachment-local | agent |
| turndown | ^7.2.4 | 1: tool-web | agent |
| undici | >=7.29.0 | 1: http-proxy | agent |

Replaceable by a native capability: `@vscode/ripgrep` (fx `grep_files`), `sharp` (fx `src/core/image`), `node-pty` (fx `pty`), `@modelcontextprotocol/sdk` and `@agentclientprotocol/sdk` (fx `src/mcp`, `src/acp`), `@earendil-works/pi-ai` and `eventsource-parser` (fx providers), `turndown` (fx `FetchURL`), `chrome-devtools-mcp` (fx `Browser`). Those go with their cut rows.

## What freddie needs from fx

1. **`import.meta.url`, `import.meta.dirname`, `import.meta.filename` and `import.meta.resolve`** in the fx loader. host-interface.md section 5.3 specifies only `import.meta.hot`. Evidence above: 25 files use `url`; one line in `packages/llm/llm` alone stops 76 package entries.
2. **`process.stdout`, `process.stderr` and `process.stdin`** from `fx:host`. host-interface.md lists `process_info` and `proc.exit` only. `cmdline` and `headless` fail on `process.stdout` today, and the SDK profile speaks JSON-RPC on stdio.
3. **`http.createServer` with the `upgrade` event and a raw socket**, or a decision that freddie's web backend moves to `serve({ websocket })`. host-interface.md section 4 specifies `serve` with a websocket handler (gap G3). Both callers (`host/webserver`, `runtime-diagnostics/inspector`) register an `upgrade` listener and hand `(request, socket, head)` to a WebSocket library, so the shape decides the rewrite.
4. **`zlib` with the zstd constants** (`ZSTD_c_checksumFlag` is read at import by `session-persistence-jsonl`; gap G10), plus brotli decode (`web-fetch-http`).
5. **`fs.watch`** (gap G5): chokidar is used by 4 agent-side packages (hmr, credentials-local, settings-file, skill-filesystem).
6. **Synchronous child process** (`spawnSync` 5 call sites, `execFileSync` 1; gap G7 covers streaming spawn only), **`AsyncLocalStorage`** (3 call sites; G12) and **`vm.createContext` / `runInContext`** (4 call sites; G13).
7. The status of `fx:host` itself (generated module, `fx js`, the import map). The survey above ran on gm's host because `fx:host` does not exist yet; the runtime rewrite starts when it does.

## Line ledger per family (before and after this pass)

Before is commit 7ac74a2e; after is the working tree of this pass. Counts are source lines as defined above, not documentation.

| family | packages before | packages after | source lines before | source lines after | removed |
|---|---|---|---|---|---|
| browser-experimental | 5 | 5 | 852 | 852 | 0 |
| code-runtime | 4 | 4 | 11821 | 11809 | 12 |
| compaction | 5 | 5 | 1978 | 1978 | 0 |
| composition-boot | 23 | 24 | 15224 | 15526 | -302 |
| context-attachments | 11 | 11 | 5089 | 5060 | 29 |
| delegation-planning | 20 | 20 | 12293 | 12262 | 31 |
| examples | 3 | 0 | 247 | 0 | 247 |
| files | 7 | 7 | 3229 | 3113 | 116 |
| gui | 54 | 54 | 81754 | 81749 | 5 |
| host-transport | 19 | 19 | 10056 | 9357 | 699 |
| interaction-permissions | 6 | 6 | 2128 | 2128 | 0 |
| loop-composition | 10 | 10 | 7184 | 7184 | 0 |
| mcp | 1 | 1 | 704 | 704 | 0 |
| model | 5 | 5 | 6153 | 6153 | 0 |
| sandbox | 8 | 7 | 3277 | 1769 | 1508 |
| session-log | 17 | 17 | 8774 | 8534 | 240 |
| shell-jobs | 17 | 13 | 5859 | 4338 | 1521 |
| skills | 4 | 4 | 1817 | 1811 | 6 |
| split | 7 | 7 | 6366 | 6345 | 21 |
| state-policy | 14 | 14 | 5737 | 5716 | 21 |
| util | 12 | 12 | 1174 | 1128 | 46 |
| web | 3 | 3 | 1234 | 1234 | 0 |
| total | 255 | 248 | 192950 | 188750 | 4200 |
