# Agent Note: a Config inspect provider shows whether a self-edit took effect

Status: implemented

## Problem

An agent that persists a plugin or a setting writes a row into the profile `cordis.patch.yml`. The web profile (and any boot with module hot loading) applies each save transactionally and keeps the previous tree when the candidate is rejected, but the rejection only reaches `ctx.logger`, whose sole exporter is an in-memory buffer; nothing is written to stderr or shown to the model. A scripted run saved a plugin with a syntax error: the previous version kept running and the model had no way to learn that its edit had been refused.

Two further facts are not discoverable from the code the model reads: a plugin file outside the profile directory cannot resolve `@freddie/freddie-*` imports (the flat fallback is `$FREDDIE_HOME/profiles/node_modules`), and a mounted plugin file that changes in place is not re-read, because HMR watches only workspace `src` directories.

## Decision

The runner registers a host inspect provider `Config` on `ctx.cordisInspect`. `listEntries` projects `ctx.loader.entries()` (id, module, enablement, fiber phase, `waitingFor`); `listReloadFailures` returns the last 20 `hmr/config-update-failed` events recorded since boot. The toolset prompt points to both, and the `editing-cordis-compositions` skill documents the persistence procedure: plugin file inside the profile directory, `insert` row, `config` as a complete override, a new file name to swap a mounted plugin live, and the boot-time failure of a row that cannot import.

## Alternatives considered

**Steer every agent when a reload fails.** The patch layer is global, preset-mounted toolsets would each deliver a copy, and a steering message cannot say which session made the edit; a query the editing agent calls after its own write has none of those problems.

**Add a console exporter to the host logger.** It would surface every warning, including routine ones, on the TUI and headless output the user reads, which is a product decision beyond this change.

**Put the provider in `tool-cordis`.** Providers there register per mount through `registerShared`, so the first mount's closure serves later mounts and can outlive its scope; the runner is the one process-wide instance.

## Consequences

- A model can verify a patch-layer edit in two read-only calls and repair a rejected one on the next step.
- The failure ring holds messages only for the process lifetime, and a save that fails before the Loader runs (unreadable file) is recorded the same way because it takes the same event.
- Config edits to services other plugins inject, such as the `system-prompt` persona, still restart those dependents and end the running turn; the skill states it.
