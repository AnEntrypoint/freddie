# Agent Note: Logger errors reach stderr

Status: implemented

## Problem

On the Node profiles, `ctx.logger` had one exporter, an in-memory buffer that nothing reads. A plugin that threw while starting or reloading went FAILED without a trace: in the [hot-reload defect](../bug-fix/2026-12-19-hot-reload-keeps-team-tools-and-remote-services.md), new sessions silently lost ten tools, and the only record of the cause was in that buffer. The [config-inspect note](2026-12-14-config-inspect-provider-for-self-edits.md) had left a console exporter as a product decision, since every warning would reach the output the user reads.

## Decision

The user chose errors only. `runProfile` registers an exporter on the host context before the plugin tree loads. It writes each `error` message to stderr as `freddie: [<logger name>] <message>`, with the stack, and leaves `warn`, `info` and `debug` in the buffer. stdout stays the answer channel in headless and the protocol channel in ACP. The browser client keeps its own console exporter (warnings and above).

## Alternatives considered

**Warnings too.** Routine conditions log as warnings (a deferred reload, a cleanup that failed after the fact). Printing them would make normal runs noisy, which is what the earlier note avoided.

**A log file under `$FREDDIE_HOME`.** Durable, but nobody watches it while a run misbehaves, and it needs rotation.

## Consequences

Verified live:
- A headless run against a fake provider wrote 0 bytes to stderr.
- `freddie web` start-up plus a session wrote 0 bytes.
- Making `tool-agent-team`'s `apply` throw and letting the hot reload pick it up printed `freddie: [tool-agent-team] Error: probe: tool-agent-team failed to start` with its stack.
- Restoring the file reloaded the plugin, and new sessions again listed 35 tools.
