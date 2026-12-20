# Agent Note: process shutdown closes running turns before the tree disposes

Status: implemented

## Problem

A `SIGINT` during a headless model request exited 130 with `freddie: aborted: the turn was cancelled (disposed)`, yet the session log ended at the request events, with no `step/end` or `turn/end`. `freddie web` lost the same events on `SIGINT` and `SIGTERM`. Shutdown disposed the root fiber directly, and Cordis unloads sibling plugins concurrently: the session-persistence coordinator's `session/event` listener and its dispose flush ran beside the agent loop's lifecycle effect, which appends the closing events only after cancelling the turn. Persistence stopped listening first, so the closing events stayed in memory, and a later resume repaired the turn as `interrupted`.

## Decision

`runProfile` in `apps/cli/src/profile-boot.js` disposes the app in two ordered phases. `quiesceAgents` cancels every agent in `ctx.agents.list()` with `{ kind: 'disposed' }`, the cause the loop's own disposal uses, and awaits each `whenIdle()`; only then does the root fiber dispose. Each closing event is appended while persistence still listens, and persistence's dispose flush writes it. Every exit path shares this disposal: the shutdown controller (signals, launcher disconnect, `cmdline` exit, loader restart) and the `installFailLoud` release. The five-second shutdown timer covers both phases, so a wedged agent delays exit but cannot prevent it, and a second signal still forces exit at once.

## Alternatives considered

**Order sibling disposal in Cordis.** Disposing children sequentially in reverse mount order would fix this case but changes teardown timing for every plugin in every tree, and plugin mount order does not encode which plugin must outlive which.

**Make persistence wait for agents.** The coordinator would need to know the agent registry and delay its own teardown until agents are gone, coupling a storage seam to the loop and still racing a loop that unloads concurrently.

**Flush in the headless runner.** The runner already flushes after the turn, but its flush runs after persistence has gone, and `freddie web` has no runner.

## Consequences

An interrupted turn reads `aborted` with cause `disposed` from the log instead of being repaired as `interrupted` at resume. Exit codes and stderr are unchanged. Quiescing cancels pending inbox work as disposal already did. Work that a listener starts between the quiesce and the fiber dispose is still closed by the loop's own disposal, without the persistence guarantee.
