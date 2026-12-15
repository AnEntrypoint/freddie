# Agent Note: the Superagent tree hides archived sessions, so no row is a dead click

Status: implemented

## Problem

User report from the web-xfce desktop (Freddie window on the in-page host): after a refresh the sidebar shows the Superagent tree (root chat, peer projects, subagents), but clicking a root, a peer or a subagent does nothing: no row becomes selected and the main pane stays on the empty New Session composer with the placeholder "Choose a workspace to start".

Reproduced with a stub provider, on both hosts:

- Node: `apps/cli/test/superagent-tree-open.js` boots `freddie --profile web` with a scripted model (a superagent root that starts two peers and instructs them), archives one peer through `workspace.archiveSession`, loads the page in Chromium and clicks every tree row.
- In-page host: the web-xfce desktop (`?sandbox=default&backend=<thebird site>`) with the Freddie window, seeded over the UI frame's tunnel transport (root, two peers, three subagents from a scripted provider), the full desktop page reloaded, then each row clicked with a real mouse click.

Everything that is not archived opens, cold after a reload, early or late, with a persisted selection of any kind, with eight subagents under one peer. The one case that fails, with no console error, is a row whose session id is in `workspace.archivedSessionIds`: the click selects it, `WorkspaceRuntime.project` sees the current session in the archive set on the next list notification and calls `sessions.clear()`. The pane falls back to the hero composer with no workspace chip, exactly the reported screenshot. It fails the same live and after a reload; the archive set is host state, so a reload only brings it back.

Cause: `deriveSuperagentTree` read the global session list and never consulted the archive set, while every other navigation surface (workspace groups, Ungrouped, search, the flat list) hides archived members and the runtime clears an archived selection by design (runtime README, `WorkspaceListState.archivedSessionIds`). The Superagent tree drew rows the runtime refuses to show.

What could not be shown: how the reporter's sessions came to be archived. The tree only looks broken after an archive, and nothing in the host or the client archives on its own; the only writers are the row menu's Archive action and `workspace.archiveSession`. If the reporter's rows were not archived, this fix does not explain their case. No other failing path was found: `select` throws only for an id in neither the summaries nor a navigation address, and every tree row comes from the summaries, so it cannot be reached from a rendered row.

## Decision

The owning seam is the tree, not the runtime rule. `SuperagentTree` reads `useWorkspaces(state => state.archivedSessionIds)` and `withoutArchived(list, archivedSessionIds)` drops those ids from `list.ids` before `deriveSuperagentTree` runs, so an archived root, project or subagent leaves the tree with its subtree, in step with the archive echo and with a reload. Changing `project()` to let an archived session be opened was rejected: the contract says archived sessions have no viewing surface and the rule covers the local echo, another tab's frame and a reconnect baseline.

## Verification

`node apps/cli/test/superagent-tree-open.js` (needs Playwright and Chromium: `PLAYWRIGHT_MODULE=/opt/node-tools/node_modules/playwright CHROME_BIN=/usr/bin/chromium xvfb-run -a node apps/cli/test/superagent-tree-open.js`; headed under an X display, headless without one). Before the change it printed `the Superagent tree lists the archived peer ...` and `clicking the project row ... opened nothing`; after, every listed row opens and the archived peer is not listed. `startWeb` in `apps/cli/test/support/web.js` gained an `overlays` option so a witness can swap `session-query-sqlite` for the base `session-query` where libsql is not installed.

On the in-page host the web-xfce Freddie UI snapshot (`web/vendor/freddie-ui`) must be re-crawled from a Freddie that carries this change; before that, the desktop keeps the old tree.
