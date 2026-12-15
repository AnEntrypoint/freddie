# @freddie/freddie-superagent

`ctx.superagent` serves the seven gm-lib superagent verbs for every root chat in the process. One service instance and one `gm-lib` module instance hold the peer registry of all roots; a root chat is any session whose agent calls `backendFor(rootAgent, signal)`, so any number of roots run at once and each sees only its own peers.

## Tree and identity

A root chat opens **peers**, a peer is a project folder, and a peer's own subagents or teammates hang under it:

```
root chat  ->  peer (project folder)  ->  subagent / teammate sessions
```

A peer is an ordinary session, not an `origin: 'subagent'` child, so the user can open it and type into it. Its header carries `cwd` = the project folder and `parentSession` = the root session id; `agentPreset` and the provider/model come from the root's selection. `delegationDepth` stays unset so a peer delegates like any session. Its session id is `peer-<name>-<8 hex>`, its title is the peer name, and a workspace for the folder exists (`ensureWorkspace`) and lists it.

The first event after the header is `superagent/peer` (`{version: 1, root, name, dir}`, `ignorable: true`). A root rebuilds its peer map lazily from live sessions and the persisted headers whose `parentSession` is the root, so a restart loses nothing. Two roots may use the same peer name: ids differ and each root has its own map.

## Service API

`backendFor(rootAgent, signal)` returns `{list, start, cycle, stop, status, instruct, journal}` bound to that root. Every method rejects with `SuperagentError` carrying a `code` (`BAD_NAME`, `NO_DIR`, `EXISTS`, `NO_PEER`, `NO_PROMPT`, `BUSY`, `SESSION_MISSING`).

| Method | Behavior |
|---|---|
| `list()` | `{peers: [name], projects: [folder]}`: this root's peers, the registered workspace folders and git or `AGENTS.md` folders beside the root's cwd. |
| `start(name, dir)` | Registers a peer (one per folder: a second name for a folder that already has a peer fails with `DIR_IN_USE` naming the existing peer, so a root cannot multiply peers on one project; an existing name fails with `EXISTS`): creates the session through `apiProxy.openSession`, appends `superagent/peer`, renames it. Name must match `PEER_NAME`; a relative `dir` resolves against the root's cwd and must be a directory. Returns `{name, dir, session}`. |
| `instruct(name, prompt)` | Appends the prompt to the peer as a `user/message` with source `{kind: 'coordinator', form: 'relay', senderSessionId: <root>}` through `agent.followup`, waits for the peer to go idle, and returns `{name, exitCode, text, stderr}` from the events after the send: `exitCode` 0 only when the turn completed, `text` the final assistant output, `stderr` `turn ended: <kind>` plus `: <message>` when the turn ended in an error. A running peer is refused with `BUSY` (the user may be typing in it). An aborted root call cancels the peer's turn. A peer that is not live resumes from its saved session; a missing saved session fails `SESSION_MISSING` instead of starting fresh. |
| `status(name?)` | `{peers: [{name, dir, session, sessionSaved, busy, turns, lastTurn?, subagents: {open, running, closed}}]}`; `open` counts the peer's non-retired continuable children, `closed` the retired ones (see [open-child bounds](../../subagent/subagent/README.md#open-child-bounds)). |
| `stop(name)` | Cancels the peer's running turn; `{name, stopped}`. |
| `journal(name, count?)` | `{name, entries}`: a `start` entry and one `turn` entry (`prompt`, `exitCode`, `text`, `stderr`) per root-sent turn, last `count` (default 10). |
| `cycle()` | `{peers, host: {freeMb, totalMb, load1, cpus}}`. |

`ApiProxyService.openSession({sessionId, dir, agentPreset?, parentSession?, agentOptions?})` is the in-process counterpart of `session.create`: it ensures the workspace for `dir`, composes the agent, records the lineage and attaches the session to the workspace.

## Session projection

When `ctx.sessionProjections` is mounted, the package registers the `superagent` unit (`stateVersion` 1). State is `null` for any session that is not a peer, else `{root, name, dir, prompts, lastPrompt, lastPromptAt, reply}`: a `superagent/peer` event initializes it, each root-sent relay `user/message` counts a prompt and sets `lastPrompt`, each `assistant/message` with text sets `reply`. Summaries are whitespace-collapsed and bounded by `boundContextSummary`. Clients read it as `projectionValues.superagent` on session rows and live frames; [`ui-superagent`](../../client/ui-superagent/README.md) draws it.

## Export shape

A service package: the default export is the `Superagent` class; `name` is `superagent`. It injects `agents`, `sessions`, `apiProxy` and `workspaceRegistry`, optionally reads `sessionPersistence`, `sessionTitle` and `subagents`, and is mounted by the web-app bundle because it needs the host API gateway.

## Runtimes

The service reaches the file system, paths and host figures only through `@freddie/freddie-runtime` (`fs-promises` `opendir` and `stat`, `path`, `os`), so it runs unchanged where that seam is installed by something other than Node. The thebird page host mounts it over the page's virtual file system: project folders are listed with `opendir`, and `cycle.host` carries whatever the installed runtime's `os` reports (the page engine's fixed shim values, not measured ones).

A root chat only exists on a session composed from an agent preset that carries [`tool-superagent`](../tool-superagent/README.md): the bundled `superagent` directory preset under Node, or the in-process `superagent` preset the page host declares ([Agent Note](../../../.agents/notes/implemented/feature/2026-12-14-superagent-root-chats-in-the-page-host.md)).

## Model Experience

None, as this package only serves `ctx.superagent`; the model-facing tools and prompt are [`tool-superagent`](../tool-superagent/README.md). The peer receives the root's prompt as an ordinary logged user message.

### Peer prompt

#### What the model sees

The peer's model sees the instruct prompt as a user message whose source is the root chat (the web UI labels it with the sending session). The root's model sees the `instruct` result, never the peer's tool calls.

#### Token effect

The prompt and the final text each enter one transcript: the prompt the peer's, the text the root's.

#### KV Cache effect

Append-only in both conversations. A resumed peer replays its saved history, which keeps its earlier prefix.

## Known Limitations and Deferred Work

- **`stop` cancels the turn only** — it calls `agent.cancel` on the peer; there is no recorded process id to kill and no process-level stop.
- **`cycle` is peers plus host memory** — gm-lib's gate tickets, specs and queue files have no Freddie counterpart, so they are absent.
- **A peer prompts the user for approvals** — peers use the session's approval policy and permission preset; an unattended root needs a permissive preset.
- **Peers do not inherit later root model switches** — provider and model are copied when the peer is created.
- **The registry is per process** — a peer started by one Freddie process and live in another is not coordinated.
