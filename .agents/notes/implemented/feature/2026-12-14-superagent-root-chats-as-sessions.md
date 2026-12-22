# Agent Note: Superagent root chats whose peers are Freddie sessions

Status: implemented

## Problem

gm-lib's superagent is a dispatcher agent that drives peers, one per project folder, through seven tools. Its peers are child `gm -p` processes with their own transcripts, so inside Freddie none of the work it starts is visible: the user cannot see which prompts a root sent, what a peer answered, or what subagents it started, and cannot open a peer to read or join it. A root chat also had no entry in the web client, so starting one meant editing a profile.

The user asked for three things: the sessions a root opens and the prompts it sends are sessions in Freddie; the user can start root chats; and the process is maximally visible. Refinement: several roots run at once from one loaded gm-lib, each opens several projects, each project has several subagents, and the user sees chats appear and progress as the root works.

## Decision

A root chat is a session started with the `superagent` agent preset, whose only tool row is `@freddie/freddie-tool-superagent`. Its peers are ordinary Freddie sessions. The structure is `root chat -> peer (project folder) -> subagent session`; the first level is created by the superagent verbs and the second by the peer's own delegation tools.

**One service, many roots.** `ctx.superagent` (`@freddie/freddie-superagent`, mounted by the web-app bundle because it needs `apiProxy` and `workspaceRegistry`) holds a peer map per root session id and serves `backendFor(rootAgent, signal)`. The process imports `gm-lib` once; no root loads it again. A root's map rebuilds lazily from live sessions and persisted headers whose `parentSession` is the root, so restarts and cold roots work.

**A peer is a normal session in the project folder.** It is created through the new `ApiProxyService.openSession` with `parentSession` = root, `cwd` = folder, an attached Workspace, and the root's provider/model. It has no `origin`, so the user can open and prompt it, and no `delegationDepth`, so it delegates normally. The first event after the header is `superagent/peer` (`ignorable`), which marks the session as a peer and names it.

**`instruct` is a real turn.** It appends a `user/message` with source `{kind: 'coordinator', form: 'relay', senderSessionId}` through `agent.followup`, awaits `whenIdle`, and returns the turn's final assistant text with an exit code from the turn end. A running peer is refused. A missing saved session is an error, never a fresh start. Everything the peer's model sees is in its log, and the root sees only the tool result.

**gm-lib owns the shared parts.** Tool names, descriptions and schemas are `SUPERAGENT_TOOLS` in gm-lib's portable core, built there into gm-lib's own tools and here into Freddie tools; `ORCHESTRATE_RULES` is reused verbatim as the `superagent:orchestrate` prompt section with a short `superagent:peers` addendum. Freddie adds output schemas, renderers and pure `presentCall` presenters.

**Projection for visibility.** The `superagent` session projection folds the peer event, each relay prompt from the root and each assistant message into `{root, name, dir, prompts, lastPrompt, lastPromptAt, reply}`. The web client receives it on list rows and live frames without opening the session.

**The tree is a client package.** `@freddie/freddie-client-ui-superagent` fills a new `sidebar.superagent` slot with a collapsible tree built by a pure function over the session list, with busy dots, the last prompt and the latest reply per project, and the subagents under each project. Its `+` creates a session with `agentPreset: 'superagent'`; the client session manager now forwards `agentPreset` to `session.create`. The sidebar tree and Freddie's ordinary workspace list show the same sessions.

## Related fix

Cold list rows (after a restart) took the preset from the session header and ignored the `agent-preset/selected` event, so a preset picked on a blank session was lost. The `sessionListMetadata` projection now carries the selected preset (`stateVersion` 3) and both list paths read it.

## Alternatives considered

**Peers as continuable subagents of the root.** The continuable-subagent machinery already gives durable children, settlement notices and a catalog. It lost because the child's cwd is the parent's, the user cannot prompt `origin: 'subagent'` sessions, settlement notices would duplicate every `instruct` reply, and children are torn down with the parent, which contradicts peers that outlive a root chat and live in their own folder.

**One gm-lib instance and one peer file per root.** Running gm-lib's own `peers.json` registry per root repeats module loading and keeps peers as child processes, with no Freddie session behind them. It loses the visibility the user asked for.

**An `agent` parameter on `instruct` to address a peer's subagents.** The superagent contract is `instruct(name, prompt)`. Subagent visibility comes from the peer's own subagent tools and the session catalog, so the tool stays identical to gm-lib's.

**Detecting roots by a root event instead of the preset id.** A `superagent/root` event needs the root to write before the tree can show it, so a freshly created root would be invisible. The preset id is known at creation; it is a `rootPreset` config of the client package.

**Select the preset after creating a blank session.** The first client version did this through `agentPresets.select`. Creating the session with `agentPreset` records it in the header at creation and needs one call.

**Draw the tree inside the workspace browser.** The workspace browser groups by folder and hides `origin: 'subagent'` rows by design. A root's tree crosses folders, so it is a separate region above the workspaces.

## Consequences

- Peers, their prompts and replies are searchable, exportable and resumable like any session, and survive restarts with their projection.
- Several roots and several peers per root run together; the tree is the same structure the data has.
- The orchestrate rules are gm-flavoured (gate, specs, queue files) and two tool descriptions mention gm concepts; Freddie roots see text that names tools they do not have. A gm-lib split into generic dispatcher rules and gm host rules removes this.
- `stop` cancels a peer's turn without a process id; `cycle` omits gate tickets and specs.
- Peers use the session approval policy, so an unattended root needs a permissive permission preset.
- `relay` messages render in a peer transcript as a collapsed context injection; the tree and `journal` show the prompt text.
- Freddie's `gm-lib` dependency pins a commit. The tool table and `ORCHESTRATE_RULES` reuse needs the gm-lib commit that adds `SUPERAGENT_TOOLS`; until that commit is pushed the pin cannot carry a verifiable lockfile integrity, and the pin bump follows [the pin-bump procedure](../architecture/2026-12-14-gm-lib-hosts-the-portable-primitives-freddie-consumes.md#pin-bump).

## Verification

A stub OpenAI-compatible server drives the real web profile. Two roots run at once; each opens two projects, instructs both in one turn, and one peer starts two teammates; a third root exercises every verb. The sidebar tree shows both roots, their projects with live busy dots, prompts and replies, and the teammates under their peer; opening a peer or a teammate from the tree shows its transcript; `+` starts further roots; after a server restart the tree and projections return and a root instructs its cold peer, which resumes from its saved session.

## Follow-up: the section follows the roster

The deployed web-xfce desktop hosts Freddie's UI over the in-page thebird host, which composes no agent-preset roster. The `+` there failed with `agent-preset-conflict` ("records no agent preset, so it cannot be adopted under one"). `ui-superagent` now reads `agentPresets.list` and renders only when a working `rootPreset` preset exists, so a host without the roster shows no root-chat affordance. The in-page host now composes the roster and `ctx.superagent`: [superagent root chats in the page host](../../archived/feature/2026-12-14-superagent-root-chats-in-the-page-host.md).
