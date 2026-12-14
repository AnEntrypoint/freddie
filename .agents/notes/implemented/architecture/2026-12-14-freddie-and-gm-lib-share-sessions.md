# Agent Note: Freddie sessions and gm-lib sessions are one set of conversations

Status: implemented

## Problem

thebird's terminal runs gm-lib's TUI, whose sessions are gm-lib session records (`<workspace>/.gm/sessions/<id>.json`). Freddie in the same page kept its own event logs in OPFS. A conversation started in one was invisible in the other, although both are ways to talk to gm-lib.

## Decision

- Same id, two formats. A Freddie session `session-<uuid>` is a gm record of that name; a gm session `session_<uuid>` is a Freddie log of that name. Neither side renames.
- `@freddie/freddie-agent-gm` owns the conversion and the sink (`src/sessions.js`, service `ctx.gmSessions`), because it already owns the Freddie-to-gm-lib message mapping (`toGmMessages`). It exists only when the host provides `ctx.gmSessionHost`, a gm-lib host; Freddie never builds a gm-lib path, `createSessionStore(host)` does.
- Freddie to gm-lib is push: `step/end` and `turn/end` rewrite the record from the append-origin message events (the transcript the user saw, not the compacted surface).
- gm-lib to Freddie is pull, in the persistence backend: the page backend lists gm-only records as header rows, imports one into an OPFS log when it is loaded, and appends the tail when a stored log is a strict prefix of a longer record. The backend, not agent-gm, owns the pull because only a backend may write a session log before the session is live.
- Conflicts: the gm record is written only when it is a prefix of the Freddie view; otherwise it is left alone and a warning is logged. Histories that diverge are never merged.
- Existing Freddie sessions are mirrored once per page boot, in the background, the first time the backend lists.
- Shell state is not part of this change. In the thebird page Freddie's bash and gm's `Bash` already run in one shared tool shell, distinct from the interactive terminal shell ([thebird page-host doc](https://github.com/AnEntrypoint/thebird/blob/main/docs/freddie-page-host.md)); sharing the terminal's own shell would need the worker to route tool calls into it.

## Not done

- A live Freddie session does not receive gm-lib turns written after it loaded; it catches up on the next load from storage. A pre-step hook that appends the tail inside the open turn would need step numbers that do not collide with the loop's.
- Headless Node Freddie: no host provides `gmSessionHost` there, and Freddie's Node session store lives under its own home rather than `<workspace>/.gm/sessions`.
- Images in user messages are dropped on the way to gm-lib; gm user messages are text.

## Alternatives considered

**Make gm-lib the only store.** Rejected: Freddie's log carries chunks, usage, compaction and tool presentation that a gm record cannot hold.
**Import on every list.** Rejected: a list stays header-only; the full conversion runs when a session is opened.
**Write the mirror in the thebird page.** Rejected: a Freddie host other than the page would repeat it; the page only provides the host and the backend hooks.
