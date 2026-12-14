# Agent Note: dynamic package start failures are bounded and actionable

Status: implemented

## Problem

Driving `tool-cordis` end to end with a scripted model showed that a failed or odd `cordis_run` told the model too little, or nothing, to repair itself:

- A Host half whose `apply()` never settled blocked `cordis_run`, and so the turn, forever; only an abort could end it.
- A vm-realm throw is not `instanceof Error`, so the start path rebuilt the message with `String(error)`: every failure read `Error: Error: boom`, and the user-code stack was lost.
- A failed update stopped the previous Run but the tool error said neither that nor how to restore it.
- A Host half declaring `inject` services that do not exist is parked by Cordis; `cordis_run` still rendered "is running", hiding that `apply()` had not run.
- A tool name such as `Bad Name!` registered silently, although a provider rejects every request that lists it, so one bad Package could brick the session.
- The tool-name collision message, the Web tool-row map, the `cordis` preset skill and the toolset README named tools (`cordis_runtime_inspect`, `cordis_mount`, `cordis_inspect what:"..."`) that no longer exist.

## Decision

- `settleTimeoutMs` (runner config, default 30000) and the run's abort signal bound the start of a Host half. On expiry the run fails with a message that says to register long work through `ctx.on` / `ctx.effect`; the fiber's disposal is requested but not awaited, since it cannot quiesce while `apply()` is pending.
- `lifecycle.js` re-wraps a foreign-realm throw by its `message` and `stack`.
- A failed Host-half `cordis_run` is a tool error carrying the phase, up to six `cordis-dyn-*` stack frames, whether `currentPackageId` is still running, the exact rollback call, and the repair steps. Mode and lookup refusals keep their own one-line text.
- A successful run renders the Host half's state: applied with its provided services, or WAITING with the missing keys.
- `harness.defineTool` rejects names outside `[A-Za-z0-9_-]{1,64}` at the sandbox boundary.
- The `cordis_run` description states that a failed update leaves the previous Run stopped. Stale tool names are replaced; the toolset README now describes the seven shipped tools.

## Alternatives considered

**Restart the previous Run automatically when an update fails.** It hides which version is live and contradicts the documented "update stops the old Run first" lifecycle the prompt and tool description teach; the explicit rollback call in the error keeps one rule.

**Reuse `vmTimeoutMs` for the async bound.** That field bounds synchronous CPU in the vm and defaults to 5 seconds; a legitimate `apply()` that awaits a service start needs a separate, longer bound.

**Validate tool names in `ToolRegistry.register`.** Every first-party tool already uses valid names and MCP names are sanitized elsewhere, so the registry would gain a check no current caller needs; the model-written boundary is the sandbox.

## Consequences

- A hung or throwing Host half is diagnosable from one tool result, and a wedged fiber is abandoned inside the `cordis-dynamic` group until the process exits.
- Rolling back after a failed update is one explicit call; nothing is restored silently.
