# @freddie/freddie-superagent

`ctx.superagent` serves the gm-lib superagent verbs, and `conversations`, for every root chat in the process. One service instance and one `gm-lib` module instance hold the peer registry of all roots; a root chat is any session whose agent calls `backendFor(rootAgent, signal)`, so any number of roots run at once and each sees only its own peers.

## Tree and identity

A root chat opens **peers**, a peer is a project folder, and a peer's own subagents or teammates hang under it:

```
root chat  ->  peer (project folder)  ->  subagent / teammate sessions
```

A peer is an ordinary session, not an `origin: 'subagent'` child, so the user can open it and type into it. Its header carries `cwd` = the project folder and `parentSession` = the root session id; The provider and model come from the root's selection. `delegationDepth` stays unset so a peer delegates like any session. Its session id is `peer-<name>-<8 hex>`, its title is the peer name, and a workspace for the folder exists (`ensureWorkspace`) and lists it.

The first event after the header is `superagent/peer` (`{version: 1, root, name, dir, backend?}`, `ignorable: true`; an event without `backend` is a `freddie` peer). A root rebuilds its peer map lazily from live sessions and the persisted headers whose `parentSession` is the root, so a restart loses nothing. Two roots may use the same peer name: ids differ and each root has its own map.

## Backends

The backend `freddie` is Freddie's own engine and the default. Every harness of [`ctx.harnesses`](../../harness/harness/README.md) is a backend under its name: the peer is opened with the agent preset of the same id, which mounts [`agent-harness`](../../harness/agent-harness/README.md), and every method below treats both kinds alike. A harness that is not installed fails `start` with `NOT_INSTALLED`, and a deployment without the service has only `freddie`. A harness of your own needs its plugin row and a preset directory with the same id.

## Service API

`backendFor(rootAgent, signal)` returns `{list, start, conversations, cycle, stop, status, instruct, journal}` bound to that root. Every method rejects with `SuperagentError` carrying a `code` and a message that says the next step (`NO_PEER` lists the peers that exist, `BAD_NAME` suggests a valid name, `EXISTS` and `DIR_IN_USE` name the peer to instruct, `BUSY` points at status and journal) (`BAD_NAME`, `NO_DIR`, `EXISTS`, `NO_PEER`, `NO_PROMPT`, `NO_BACKEND`, `BUSY`, `SESSION_MISSING`), or with the `HarnessError` of the backend.

| Method | Behavior |
|---|---|
| `list()` | `{peers: [name], projects: [folder], backends: [{name, title, installed}]}`: this root's peers, the registered workspace folders and git or `AGENTS.md` folders beside the root's cwd and one level inside it (a marked root appears once). |
| `start({name, dir, backend?, conversation?})` | Registers a peer (one per folder: a second name for a folder that already has a peer fails with `DIR_IN_USE` naming the existing peer, so a root cannot multiply peers on one project; an existing name fails with `EXISTS`): creates the session through `apiProxy.openSession`, appends `superagent/peer`, renames it. Name must match `PEER_NAME`; a relative `dir` resolves against the root's cwd and must be a directory; a folder that does not exist yet is created (`mkdir -p`) when it lies inside the root's cwd, because a dispatcher has no shell to create a project folder itself, and a missing folder outside the root's cwd or a path that is a file fails `NO_DIR`. `conversation` is the id of a saved conversation of an outside backend, which the peer then continues. Returns `{name, dir, backend, session}`. |
| `conversations({dir, backend, count?})` | `{backend, dir, conversations: [{id, title, at?}]}`: what an outside backend saved for the folder, newest first, at most `count` (default 10). |
| `instruct({name, prompt, wait?})` | Appends the prompt to the peer as a `user/message` with source `{kind: 'coordinator', form: 'relay', senderSessionId: <root>}` through `agent.followup`, waits for the peer to go idle, and returns `{name, running: false, exitCode, text, stderr}` from the events after the send: `exitCode` 0 only when the turn completed, `text` the final assistant output, `stderr` `turn ended: <kind>` plus `: <message>` when the turn ended in an error. A running peer is refused with `BUSY` (the user may be typing in it). An aborted root call cancels the peer's turn. A peer that is not live resumes from its saved session; a missing saved session fails `SESSION_MISSING` instead of starting fresh. With `wait: false` it returns `{name, running: true}` at once, the root's abort leaves the peer alone, and the final reply arrives in the root as a user message with source `{kind: 'plugin', plugin: 'superagent', form: 'notice'}`, which starts a turn of an idle root. |
| `status(name?)` | `{peers: [{name, dir, backend, session, sessionSaved, busy, turns, lastTurn?: {at, exitCode, text}, subagents: {open, running, closed}}]}`; `lastTurn.text` is the reply, cut at 2000 characters with a marker (`journal` has the whole text); `open` counts the peer's non-retired continuable children, `closed` the retired ones (see [open-child bounds](../../subagent/subagent/README.md#open-child-bounds)). |
| `stop(name)` | Cancels the peer's running turn; `{name, stopped}`. |
| `journal(name, count?)` | `{name, entries}`: a `start` entry and one `turn` entry (`prompt`, `exitCode`, `text`, `stderr`) per root-sent turn, last `count` (default 10). |
| `cycle()` | The whole dispatch state in one call, mirroring gm-lib's `createSuperagent().cycle()`: `{peers, gate: {running, queued, recent: [{id, label, status, exitCode?, tree?, createdAt?}] (last 5 of history.jsonl), dir}, specs: [stem], queues: {peer: numbered-item count}, decisions: [ledger lines], host: {freeMb, totalMb, load1, cpus, swapTotalMb, swapFreeMb, disk: {totalMb, freeMb}, orphans: [pid], cwd, runtime, unmeasured: [name]}}`. Gate tickets are read from `<home>/.gm/gate/tickets/*.json` plus `history.jsonl` (a ticket or history line that does not parse, or is not an object with string `id`, `label` and `status`, is skipped, so a ticket mid-write or a foreign line never fails the read), where `<home>` is the first of `host.home`, `thebirdHost.home` (each a string or a function returning one), the runtime's home directory (`os.homedir()`, where gm-lib's `gm gate` writes on Node) and the root session's cwd, and `gate.dir` reports the directory that won; specs/queues/decisions from `<root cwd>/specs/`. A host whose runtime has no file reading reports explicit empties (`gate {running:0, queued:0, recent:[], dir}`, `specs: []`, `queues: {}`, `decisions: []`) rather than omitting sections; swap and orphans are `0`/`[]` because no runtime Freddie targets exposes them, and `disk` falls back to `{totalMb: 0, freeMb: 0}` when `statfs` is unavailable. `host.build` (optional) is the 12-character Freddie commit a page host was vendored from, so a reply from a stale host names its build. `host.runtime` is `node` or `browser` (the page host) and `host.unmeasured` names every figure that is a placeholder rather than a reading (`swap`, `orphans` always; `disk` when `statfs` failed), so a `0` is never mistaken for a measurement. |

`ApiProxyService.openSession({sessionId, dir, agentPreset?, parentSession?, agentOptions?})` is the in-process counterpart of `session.create`: it ensures the workspace for `dir`, composes the agent, records the lineage and attaches the session to the workspace.

## Session projection

When `ctx.sessionProjections` is mounted, the package registers the `superagent` unit (`stateVersion` 2). State is `null` for any session that is not a peer, else `{root, name, dir, backend, prompts, lastPrompt, lastPromptAt, reply}`: a `superagent/peer` event initializes it, each root-sent relay `user/message` counts a prompt and sets `lastPrompt`, each `assistant/message` with text sets `reply`. Summaries are whitespace-collapsed and bounded by `boundContextSummary`. Clients read it as `projectionValues.superagent` on session rows and live frames; [`ui-superagent`](../../client/ui-superagent/README.md) draws it.

## Export shape

A service package: the default export is the `Superagent` class; `name` is `superagent`. It injects `agents`, `sessions`, `apiProxy` and `workspaceRegistry`, optionally reads `harnesses`, `sessionPersistence`, `sessionTitle` and `subagents`, and is mounted by the web-app bundle because it needs the host API gateway.

## Runtimes

The service reaches the file system, paths and host figures only through `@freddie/freddie-runtime` (`fs-promises` `opendir`, `readFile`, `stat` and `statfs`, `path`, `os`), so it runs unchanged where that seam is installed by something other than Node. The thebird page host mounts it over the page's virtual file system: project folders are listed with `opendir`, and `cycle.host` carries whatever the installed runtime's `os` reports (the page engine's fixed shim values, not measured ones). A page runtime without `readFile` (the governed fs-promises proxy refuses unlisted surface by name) reads gate/specs/queues/decisions as explicit empties; adding `readFile` to that runtime's governed table is the page-host follow-up.

A root chat only exists on a session composed from an agent preset that carries [`tool-superagent`](../tool-superagent/README.md): the bundled `superagent` directory preset.

## Model Experience

None, as this package only serves `ctx.superagent`; the model-facing tools and prompt are [`tool-superagent`](../tool-superagent/README.md). The peer receives the root's prompt as an ordinary logged user message.

### Peer prompt

#### What the model sees

The peer's model sees the instruct prompt as a user message whose source is the root chat (the web UI labels it with the sending session). The root's model sees the `instruct` result, or the notice `Peer <name> ended its turn with exit code <n>.` followed by the final reply, never the peer's tool calls. What the model of an outside backend sees is in [`agent-harness`](../../harness/agent-harness/README.md#model-experience).

#### Token effect

The prompt and the final text each enter one transcript: the prompt the peer's, the text the root's.

#### KV Cache effect

Append-only in both conversations. A resumed peer replays its saved history, which keeps its earlier prefix.

## Known Limitations and Deferred Work

- **`stop` cancels the turn only** — it calls `agent.cancel` on the peer; there is no recorded process id to kill and no process-level stop.
- **`cycle` host detail is runtime-dependent** — swap, disk and orphan processes are reported where the installed runtime exposes them (`statfs` for disk); a runtime without them reports explicit `0`/`[]` so a dispatcher can trust the shape without mistaking absence for emptiness. Gate/specs/queues/decisions are read through the same file seam the page host governs.
- **A peer prompts the user for approvals** — peers use the session's approval policy and permission preset; an unattended root needs a permissive preset.
- **Peers do not inherit later root model switches** — provider and model are copied when the peer is created. An outside backend uses its own model.
- **A `wait: false` turn is reported by the process that sent it** — after a restart of Freddie in the middle of it, the root reads the outcome from `status` or `journal`.
- **The registry is per process** — a peer started by one Freddie process and live in another is not coordinated.
