# Agent Note: sessions are deleted through the persistence seam and a `session/deleted` event

Status: implemented

## Problem

A user could archive a session but never delete one, and superagent rows (root, peer, subagent child) offered neither action. Storage had no delete verb at all: the `SessionPersistence` seam stopped at append and read, so removing a session meant removing files by hand and left the projection cache, artifacts, feedback rows, workspace account, archive set and superagent peer registry pointing at a log that no longer existed.

## Decision

Deletion is a capability seam with all three roles. The Definition is `SessionPersistence.delete(id)`; the Provider is the jsonl backend (the coordinator serializes it with the id's other writes, `deleteStored` removes the session directory and drops the header-index entry, so the removal survives a restart); the Consumer is the host API verb `session.delete({ sessionId, cascade? })` and the client `ctx.workspaces.deleteSession`.

The coordinator announces the removal with one `await ctx.parallel('session/deleted', id)`, and every holder of derived state subscribes: projection cache, artifacts and checkpoints, message feedback, workspace registry (account, ordering, archive set), superagent peer registry, session-controller indices, and the host stream, which pushes `host/session-deleted` so other tabs drop the row without a reload. A listener failure is a logged warning; the log is already gone and cannot be restored. The event is `parallel`, not `emit`, so delete resolves only after cleanup finished and a restart cannot observe half-cleaned state.

Semantics fixed here:

- **Cascade.** Owned children are headers whose `parentSession` is the target and that are subagents (`origin: 'subagent'`) or not forks (no `seedLength`), transitively: superagent peers and subagents, never forks. Deletion goes leaves first, target last. `cascade` is a boolean; without it a parent with owned children is refused (`session-has-children`, with the count). The UI always sends `cascade: true` after its dialog states the child count. A child can be deleted alone; the parent's log keeps a harmless dangling reference that list and status tolerate.
- **Running refusal.** The target or any victim with a `running` Agent fails the whole call with `session-running` before anything is removed ("stop it first"). Persistence additionally refuses a session that is still live.
- **Live idle sessions.** Closed through `ctx.agents.release(id)`; live subagent children are retired through `ctx.subagents` first. This forced the agent registry to keep the `AgentHandle` of what it creates, which narrows the earlier rule that a disposer is only a consumer capability: release is the one registry-side exception and only disposes the handle for the exact registry entry.
- **Trust.** `session.delete` sits in `UNPINNED_BY_DECISION` beside `session.create`/`fork` (the same caller can already prompt the session's tools); `workspace.unarchiveSession`, added so archive is reversible, is pinned with `workspace.*`.
- **UI.** A danger "Delete session" item on every session row, root, peer and subagent row, one shared `renderConfirmModal` (reused by the workspace delete dialog), and an Archived disclosure with Unarchive in both trees.

A backend that mirrors into another store owns that store's cleanup in its own `deleteStored`: the page host's backend removes its OPFS log and calls `gmSessions.remove(id)`, which removes the gm session record, because `gmSessions.scan` and `import` would otherwise re-list and re-import the deleted session on the next list or load.

## Alternatives considered

**Delete as a tombstone.** Would keep a replayable log and make every list, search and import skip tombstones; users asked for deletion, and a tombstone leaves the data.

**Cascade by default.** A parent with peers would silently delete projects the user may have wanted; the explicit flag and counted dialog keep that a decision.

**Cascading forks too.** A fork is an independent conversation seeded from a prefix; deleting the source must not take it.

**Per-consumer polling for vanished sessions.** The sqlite query index already diffs `listSnapshots`, so it needed nothing, but the rest hold state keyed by session id; an event is the one place a new derived store attaches.

## Consequences

A new store keyed by session id must subscribe to `session/deleted`. Per-session spill files and attachments outside the log are not removed. A projection-cache write racing a delete could re-put a stale row for a session with no log; the row is unreachable and identity-checked. A fork of a peer that copies the `superagent/peer` first event is counted as an owned child by the client dialog although the Host does not cascade it.
