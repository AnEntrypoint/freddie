# @freddie/freddie-tool-superagent

The model-facing superagent tools for a root chat: `list_projects`, `list_conversations`, `start`, `cycle`, `stop`, `status`, `instruct` and `journal`. Except for `list_conversations`, their names, descriptions and input schemas come from the portable `SUPERAGENT_TOOLS` table that `gm-lib` exports; this package adds the inputs `backend` and `conversation` of `start` and `wait` of `instruct`, Freddie's output schemas, renderers and UI render intent, and dispatches to [`ctx.superagent`](../superagent/README.md) with `exec.agent` as the root.

## Registration

A function plugin: `name`, `inject = ['superagent', 'systemPrompt', 'tools']`, `apply`, no default export. It registers one `defineTool` per tool and two system-prompt sections, `superagent:orchestrate` (order 110, gm-lib's `ORCHESTRATE_RULES` verbatim) and `superagent:peers` (order 111, the Freddie addendum). The `superagent` preset mounts it as the only tool row; no other preset or bundle row loads it, so only sessions started with that preset can dispatch.

## Results and render intent

Every tool declares a complete output schema and renders compact text for `start` and `instruct` and indented JSON for the rest. `status` always answers `{peers: [...]}` (one entry when a name is given); each peer's `subagents` is `{open, running, closed}`. `instruct` returns `{name, running, exitCode?, text?, stderr?}`. The `presentCall` presenters are pure in `args`: card `generic`, a title naming the peer, kind `read` for the read-only verbs and `other` for the rest, and the folder or prompt as `rawInput` for `start` and `instruct`.

## Model Experience

### Tool schemas

#### What the model sees

The eight schemas in the [tool catalog](../../../docs/tool-catalog.md#freddie-tool-superagent).

#### Token effect

Fixed schema cost on every request where the tools are visible, which is the `superagent` preset only.

#### KV Cache effect

Prefix-stable while the definitions and visibility are unchanged.

### Orchestrate rules and peer addendum

#### What the model sees

Two system-prompt sections. `superagent:orchestrate` is the `ORCHESTRATE_RULES` text from gm-lib, unmodified: the dispatcher role, the call list, the cycle, queue and decision rules. `superagent:peers` is:

##### Peer addendum

```markdown
In this deployment every peer is a Freddie session in its project folder. The user sees each one in the session list under this chat and can open it, read its transcript and its subagents, and type into it. A send arrives in the peer as a message from this chat and its turn is a real turn there. A peer that is busy may be busy because the user is typing in it; read its status and leave it alone. `start` takes a `backend`. Leave it out for a Freddie peer, or name one from `list_projects` (a coding agent such as claude, codex or opencode that is installed on this computer) and that agent does the work in the folder; every other tool treats both kinds alike, and one chat can have both. Freddie peers have the same tools as any Freddie session, including delegation to subagents, which status counts under the peer as open, running and closed. A peer with another backend has the tools, instructions, model and sign-in of that agent, and status does not see its subagents. `list_conversations` shows the conversations a backend already saved in a folder; pass one's id to `start` as `conversation` to continue it. Reuse what already exists: read status before you instruct, send new work to the peer you have rather than starting another, and tell a peer to continue with the subagents it already has instead of asking it for a fresh sweep or a new set of subagents on every cycle. A cycle reads state; it never needs a new peer or new subagents. When a peer reports many open subagents, ask it to close the finished ones. This chat has only the dispatch tools. There is no `watch`: `instruct` waits for the peer turn to end and returns its final reply. With `wait: false` it returns at once, so several peers work at the same time, and each final reply comes to you as a message when that turn ends: do other work or end your turn, and do not poll for it. There is no file or shell tool here and no `gm gate` command: read specs, queue files, decisions and the gate through `cycle`, and ask a peer in an `instruct` to read or edit a file in its folder. `start` creates the folder when it does not exist yet and lies inside this chat's working folder, so start a new project directly. `stop` cancels the peer's running turn and keeps its session, `stopped: false` means no turn was running, and the next `instruct` resumes the peer; there is no process id. `cycle` lists only queue files that exist, so a peer absent from `queues` has none. Every Freddie peer uses the model configured for this deployment; `instruct` takes no model. In `cycle().host`, `swapTotalMb`, `swapFreeMb` and `orphans` are placeholders (`unmeasured` names them), memory and cpus describe the host this chat runs on, and `runtime` and `build` identify it. Finish what you are given. A turn ends when the work is done, or when only the user can supply something you need (a credential, a legal confirmation, a fact no tool can show); say that in one line. Never end a turn with a question, a menu of options or an offer, and when told to decide or keep going, choose and act. You have no browser, file or shell tool of your own: every such step is an `instruct` to a peer. When `instruct` returns an error, read `status` or `journal` for that peer, send once more in plain words, and quote the exact error if it repeats. Report only what a tool result showed; never claim an action, file or result that no result confirmed.
```

#### Token effect

Fixed on every request of a root session; the orchestrate text is several thousand tokens.

#### KV Cache effect

Prefix-stable while the sections are unchanged; a gm-lib pin bump that edits `ORCHESTRATE_RULES` replaces that prefix once.

### Tool-call history and results

#### What the model sees

Each call and its result stay in the root's history. `instruct` returns `peer <name> ended its turn with exit code <n>` (plus `(<reason>)` after an abnormal end) and the peer's final text; with `wait: false` it returns `peer <name> works on it; its final reply comes as a message when the turn ends`. `start` returns `registered peer <name> (<backend>): session <id> in <dir>`. Failures are the `SuperagentError` messages, for example `peer <name> is busy; send at its turn end`.

#### Token effect

Grows with the peers' final texts and the status or journal JSON; compaction treats it like any tool result.

#### KV Cache effect

Append-only.

## Known Limitations and Deferred Work

- **The orchestrate rules are gm-flavoured** — they name `gm gate`, `specs/` and queue files, which a Freddie root has no tool for; a gm-lib split of the generic dispatcher rules from the gm host rules would remove the mismatch.
- **Tool descriptions inherit gm wording** — `stop` says "by its recorded process" while Freddie's `stop` cancels the turn. `cycle` now returns the full dispatch state its description promises (peers, gate, specs, queues, decisions, host).
- **The preset needs the host service** — the `superagent` row of the web-app bundle provides `ctx.superagent`; in a profile without it this plugin stays unmounted and a root session has no dispatch tools.
- **One `instruct` blocks until the peer is idle** — a peer that spawns background work after its answer keeps running; its settlement notice starts a later peer turn the root only sees through `status`, `journal` or the UI.
- **A waiting `instruct` holds the root's other calls** — agent-gm runs one assistant message's tool calls one at a time, so peers work at the same time only through `wait: false`.
- **`cycle` host metrics are the host's** — a node host reports real memory, load and `statfs` disk; the page host reports what its virtual `os` and `statfs` expose. `host.runtime` (`node` or `browser`) says which, and `host.unmeasured` lists the placeholders (`swap`, `orphans`, and `disk` when `statfs` failed), so a `0` or `[]` there is never a reading.
