# Agent Note: The gate home is a string or a function

Status: implemented

## Problem

`gateOf` called `host.home?.()` and `thebirdHost.home?.()`. The page host's `thebirdHost.home` is the string `/workspace`, so the optional call threw `home is not a function` and the whole `cycle` tool errored on the deployed page. The local page-host test passed because its stub host had no `home` at all.

## Decision

A `homeOf` helper accepts a string or a function returning one from `host` and then `thebirdHost`, and falls back to the root session's cwd. `gate.dir` already reports which directory won. [The gate falls back to the OS home](2026-12-19-cycle-gate-falls-back-to-the-os-home.md) inserts the runtime's home directory before that cwd fallback.

## Alternatives considered

- **Normalise the page host's `home` to a function.** Fixes one host and leaves the next with the same trap.

## Testing

Reproduced on the deployed page by running the root `cycle` tool against a scripted provider: `this.ctx.get(...)?.home is not a function`. The page-host test now gives its stub host a string `home` and reads a populated workspace.
