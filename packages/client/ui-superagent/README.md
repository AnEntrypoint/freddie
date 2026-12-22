# @freddie/freddie-client-ui-superagent

The sidebar Superagent section: every root chat with the project sessions it opened and the subagents inside them, live, plus an action that starts a new root chat. It fills the `sidebar.superagent` hole that [`ui-sidebar`](../ui-sidebar/README.md) declares between New Session and the workspace region.

## Tree

`deriveSuperagentTree` (`src/client/tree.js`, pure) turns the global `useSessions` snapshot into `root -> project -> subagent` nodes:

- **Roots** are rows whose `agentPreset` equals `rootPreset` and whose origin is not `subagent`, in list order. A root with no prompt yet shows `New root chat`.
- **Projects** are rows whose `parentId` is a root and whose `projectionValues.superagent` is set (the projection of [`freddie-superagent`](../../superagent/superagent/README.md)). They sort by name and show the folder name, a busy dot, the last prompt the root sent, and the peer's latest reply, which doubles as live progress while the peer runs. A project's hover title is its folder. A quiet badge names the [backend](../../superagent/superagent/README.md#backends) that runs the peer (`freddie`, `claude`, …), and the row carries it as `data-superagent-backend`.
- **Subagents** are `origin: 'subagent'` rows under a project (or under another subagent), shown with their title, busy dot and a running count on the project row. A subagent the parent closed (listed in the parent's `projectionValues.subagentRetirement.retired`, see [open-child bounds](../../subagent/subagent/README.md#open-child-bounds)) is drawn dimmed and counted as done: with none running the project badge reads `3 open, 12 done` instead of `15 subagents`.

Every root, project and subagent row carries an actions menu (ellipsis button shown on hover or focus) with **Archive** and **Delete**. Archiving hides a row and everything under it (`deriveSuperagentTree(list, rootPreset, archivedSessionIds)` takes the registry archive set); the **Archived (n)** disclosure at the bottom (`deriveSuperagentArchived`) lists archived roots, projects and subagents with **Unarchive** and **Delete**. Delete opens the shared `renderConfirmModal` stating how many owned child sessions go with it (`ownedSessionDescendants`) and calls `ctx.workspaces.deleteSession(id, { cascade: true })`; a subagent row deletes only itself. The Delete item is disabled (`Delete (stop it first)`) while the row or any descendant is running, and the Host refuses the same case with `session-running`.

Dots use the shared `StateDot`: running, waiting for the user, errored, idle. A row opens its session; chevrons collapse a root, a project or a subagent with children (kept per element, not persisted). New rows appear as `host/session-added` frames and projection pushes arrive, with no refresh.

## Availability

The section renders only when `agentPresets.list` returns a working preset named `rootPreset`. A host that composes no preset roster (the in-page host inside thebird) shows nothing, so the `+` never offers a root chat the host would refuse with `agent-preset-conflict`. The roster is read at load and again on `connection/reset`.

## Starting a root chat

The header `+` creates a session with `agentPreset: rootPreset` through `ctx.sessions.create` and opens it. The workspace is the current root's, else the newest root's, else the current ordinary session's, else the recent workspace; with none, the action falls back to the New Session page. A failure shows under the header.

## Configuration

`rootPreset` (default `superagent`) names the preset whose sessions are roots; it must match the preset directory that mounts `tool-superagent`.

## Known Limitations and Deferred Work

- **Roots are found by preset id** — a root with a different preset is not listed, and a non-root session started with the root preset is.
- **Relay prompts render as a collapsed context injection in the peer's transcript** — the conversation view does not draw a `coordinator` relay as a user bubble; the tree and the `journal` tool show the prompt.
- **The collapsed rail stacks the Superagent icon above its "+"**, on the same 36px column as the other rail buttons, so the add button stays inside the rail.
- **Collapse state is not persisted** and the section scrolls inside a bounded area (46% of the viewport), so very large trees need scrolling.
- **Subagent rows show their title only** — their own prompts are not projected.
