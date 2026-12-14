# Agent Note: remove what the four real uses never reach

Status: implemented

## Problem

The workspace had grown to 240 manifest packages and about 154,700 lines of `src` for four real uses: the headless CLI profile, the `freddie web` server profile, the in-browser page host (the thebird-almostnode bundle) and the xfce UI snapshot (web-xfce). A large part of that code was not reachable from any of them: packages no bundle row, dependency or import named, bundle rows shipped disabled, whole transports (ACP and the SDK) with no consumer in this repository or in the downstream repositories, a telemetry chain with no sink, and fixture-only code paths behind query flags.

Dead code is not free in a pre-release repository that edits by "foundation over blast radius": every unreachable package still has to be installed, linted by `publint`, catalogued in hand-maintained docs, and kept consistent through renames.

The reachability test applied to each candidate was: is it named by a bundle row that is enabled in `headless`, `web`, or the page-host roster, or imported (transitively) by a package that is? A candidate that failed the test and had no named owner decision pending was removed.

## Decision

The removal shipped in six commits, each gated by the same checks (install, manifest sync, bundle-row check, doc budgets, doc package names, `publint`, the regenerated `--dump-default-config` dumps, a live `freddie web` boot with API probes, the xfce UI snapshot vendor, and the thebird stub-provider tests against a freshly vendored 38-plugin page host).

1. **Unreferenced.** `packages/schedule/schedule`, `framework/logger-console`, `framework/cordis-cli`, `scripts/stage5-providers-blast-radius.js`, two stale docs (`edgejs-seam-deletion`, `PENDING_VALIDATION`), `docs/subsystems/schedule.md` and two proposed notes about work that was never built. The cordis tutorial no longer launches through `cordis-cli`; it provides its own `launch.js`.
2. **Disabled or dormant.** The three `experimental/browser-use-*` implementations (the empty browser-use and computer-use slot packages stay), `packages/mcp` (`mcp-client`), `product-telemetry-otel`, `session-title-all-prompts-llm`, `skill-badge`, `compaction-image-offload`, `runtime-diagnostics` (`inspector`), and `llm-pi-ai`.
3. **ACP and SDK.** `packages/acp`, `packages/sdk` (`protocol`, `server`), the `acp-app` and `sdk-app` bundles and profiles, their dumps, and the orphan `apps/cli/test/acp-*.json` fixtures. A pre-check grep found no consumer in this repository, thebird-almostnode, web-xfce, birdman or gm-lib. The `cmdline` `exitOnStdinEnd`/`stdio` option existed only for them and went too, as did the AGENTS rule that the SDK projects the loop.
4. **Telemetry chain.** `session-telemetry`, `session-telemetry-otel`, `identity` (`anonymous-user-id`) and `command-feedback`; the `FREDDIE_TELEMETRY_DISABLED` handling in `apps/cli`; the `feedback/record` known event; and the `x-freddie-user-id` header `llm-deepseek` sent. `message-feedback` and `ui-message-feedback` stay: they are user-facing.
5. **Dead code in kept packages.** The client connection `?fixture` mode (`fixture.js` and its loader), the `?fixtureLineage` header lineage in `ui-subagent` (`SubagentHeaderLineage` and its CSS, which only loaded under that flag, so the `freddie-subagent-header-lineage` slot pointed at an element that was never defined in production), `subagent/src/out-of-process.js` (unreferenced), and `session-persistence`'s `conformance.js`, which moved to `session-persistence-jsonl/test/conformance-suite.js` because the jsonl backend is its only caller.
6. **Shared helpers.** `@freddie/freddie-values` gained `isRecord`, `messageOf`, `isENOENT`, `assertPositiveInteger(owner, name, value)` and `assertPositiveFinite(owner, name, value)`, and the byte-identical (or message-identical, via `owner`) local copies moved there. `ui-primitives` re-exports `assertNever` from values instead of keeping its own copy. Copies whose behaviour differs stay local, as listed in the values README.

`agent-gm` provides `agentEngine` and delegates every turn to gm-lib. That made the loop's own provider path, and `llm-pi-ai` with it, dormant, which is why `llm-pi-ai` was removable in wave 2.

SDK and ACP surfaces, and every other deleted package, live in git history: restoring one is a revert of its wave's commit, not a rewrite.

### What was deliberately kept

These are not dead by the reachability test, or the call belongs to the owner:

- **`tool-cordis` and the cordis presets** (owner decision pending).
- **`agent-team`** versus the tool-subagent design (owner decision pending).
- **`code-runtime`** packages (owner decision pending).
- The empty browser-use and computer-use slot packages, and `message-feedback`.

## Provider unification (wave 5)

`agent-gm` already ran every turn through gm-lib, so `llm-deepseek` (1,837 `src` lines) served only side calls (titles, compaction, review), model metadata and the settings section. It is replaced by `llm-gm`, an `ctx.llm` provider over `agent-gm`'s route table.

- **Routes live in `agent-gm`** (`engine.routes`, with `override()`); `llm-gm`'s settings section (`baseURL`, `apiKeyEnv`) overrides the route for turns and side calls alike, so one key and one base URL serve both. `GmEngine.call` is the single `callModel` wrapper and classifies HTTP 400 context overflow as `LlmError`, which makes compaction's recovery reachable on turns; `thinkingOff` maps effort `off` to `thinking: {type: 'disabled'}`.
- **A separate package.** The web page registers its own `llm` adapter under the same provider name, so putting this adapter in `agent-gm` would collide there; `llm-gm` is not in the page roster, which does not change (`llm-deepseek` was never in it).
- **`agent-loop` requires an engine.** The non-engine model-request body is deleted; `buildRequest` stays (the engine path uses it for the request header). Without an engine the loop does not load.
- **Also deleted:** the request-image offload helpers in `llm/content.js` and the `eventsource-parser` dependency.
- **Behaviour changes on side calls:** no `thinking: enabled` on the summarizer, no `temperature` (review), no `x-freddie-*` headers, no Files API or image upload (images become placeholders), no stream idle watchdog; `tool_choice: auto` is sent when tools are present.
- **Left as found:** turn images are not converted by `toGmMessages` (the attachment `readImageRequest` path is now consumer-less and kept as the fix path); `llm-retry` has no policy source and is a deletion candidate; `normalizeApiKey`, `isQuotaExceededError` and `QUOTA_EXCEEDED_CODE` are unused.

## Alternatives considered

**Keep the dormant packages behind disabled bundle rows.** Rejected: a disabled row still has to install, lint and stay in the catalogs, and nothing exercises it, so it rots silently.

**Delete only what is provably unreferenced.** Rejected: that is wave 1. The valuable removals (`llm-pi-ai`, ACP, the SDK, telemetry) are referenced by manifests and docs but unreachable from a real use, so a grep for importers cannot find them.

**Consolidate every duplicated helper into values.** Rejected for the copies that differ in behaviour (`isRecord` accepting arrays in `chunk-rows.js`, `fs-local`'s `instanceof`-checked `isENOENT`, message-specific `assertNever`, the three unrelated `abortError`s and five unrelated `formatDuration`s). Merging them would change an error message or a rendered string for no gain.

**Keep `SubagentHeaderLineage` as a feature to be wired later.** Rejected: nothing loaded it in production, and the compact tree's data (`subagentsByParent`, `indexSubagentDescendants`) remains in the client runtime for whoever re-adds it from history.

## Consequences

The manifest went from 240 to 218 packages and `src` from about 154,700 to about 140,250 lines (waves: -1,492, -5,390, -1,246, -565, -3,957, -89, -1,684). `publint` lints 209 packages instead of 228. The importmap lost 42 entries and the lockfile its unreachable snapshots.

The cost: ACP and SDK consumers (none known) must restore them from history; users lose the header subagent-lineage dropdown that was never reachable without a query flag; `FREDDIE_TELEMETRY_DISABLED` no longer exists because nothing reads it.

Downstream bundles must re-vendor: the page host (thebird-almostnode's `web/vendor/freddie`) and the web-xfce `web/vendor/freddie-ui` snapshot, whose client-connection and ui-subagent content hashes change.

Several older implemented and proposed notes describe packages removed here (ACP, SDK, telemetry, `llm-pi-ai`, MCP). They are history that this note supersedes; they were not rewritten.
