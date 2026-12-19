# Agent Note: The gate falls back to the OS home

Status: implemented

## Problem

[The dispatch-state note](2026-12-15-superagent-cycle-dispatch-state.md) has `cycle` read gate tickets from `<home>/.gm/gate` because that mirrors where gm-lib keeps them. On Node no `host` or `thebirdHost` service supplies a home, so [the home-string fallback](2026-12-16-cycle-gate-home-string.md) read `<root cwd>/.gm/gate`, while gm-lib's `gm gate` command writes `os.homedir()/.gm/gate`. A ticket queued with `gm gate` never appeared in a Node root's `cycle`; neither note gave a reason for the cwd location, so the dispatch-state note's reasoning still holds and the fallback contradicted it.

## Decision

The home is the first of `host.home`, `thebirdHost.home`, the runtime's `os.homedir()` (through `@freddie/freddie-runtime/os`, so a runtime without one skips it) and the root session's cwd. The page host keeps its `thebirdHost.home`; a Node host now reads the directory `gm gate` writes.

## Alternatives considered

**Keep the cwd and document it.** It would keep `cycle` and `gm gate` disagreeing on every Node host, and the dispatcher rules tell roots to act on gate tickets.

## Consequences

Verified live against `freddie --profile web` on Node 24 with a scripted root calling `cycle`, a ticket under `$HOME/.gm/gate/tickets` and another under the workspace: before, `gate.dir` was `<workspace>/.gm/gate`; after, it is `$HOME/.gm/gate` with the home ticket counted as queued.
