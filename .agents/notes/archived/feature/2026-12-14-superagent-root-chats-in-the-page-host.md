# Agent Note: Superagent root chats in the in-page thebird host

Status: implemented
Archived: 2026-12-22

## Problem

The deployed web-xfce desktop runs Freddie's web UI over an in-page host that thebird builds from Freddie sources (`web/freddie/` in thebird-almostnode, vendored as `web/vendor/freddie/host.js`). That host composed no agent-preset roster, no `superagent` service and no delegation tool, so the Superagent sidebar section was hidden (see [the follow-up of the root-chat note](../../implemented/feature/2026-12-14-superagent-root-chats-as-sessions.md#follow-up-the-section-follows-the-roster)) and root chats were unavailable there. Two obstacles stood behind that: the page host put every agent-level feature (files, shell, jobs, thebird tools) on the root context, where a root chat would inherit them, and `@freddie/freddie-superagent` imported `node:fs/promises`, `node:os` and `node:path` directly.

## Decision

**The page host mirrors the node composition: services at the root, agent features in presets.** The UI roster composes `@freddie/freddie-agent-presets` with no directory roots and `includeUserRoot: false`, and a small page plugin (`@thebird/freddie-presets`) declares two in-process presets through `agentPresets.register`:

- `standard` (the default): the persona, the thebird tools, `tool-fs`, `tool-bash`, `tool-jobs`, the `events` tools and the delegation tools (`tool-subagent` over the spawn provider, `send_message`, `interrupt_agent`, `list_agents`).
- `superagent`: the persona of the directory preset and `@freddie/freddie-tool-superagent`, nothing else.

The root context then holds no model-facing tool, so a root chat sees the seven dispatch tools and the orchestrate prompt sections only, exactly as under Node. The non-UI page roster (the `prompt()` entry used by thebird's own gm tools) stays flat.

**The service uses the runtime seam.** `@freddie/freddie-superagent` reads directories with `opendir`, checks folders with `stat`, resolves paths and reads host figures through `@freddie/freddie-runtime`, which gained `cpus`, `freemem`, `loadavg` and `totalmem` on its `os` subpath (the Node runtime and the page engine's `os` shim already provide them). A relative `start` folder now resolves against the root's cwd instead of the process cwd.

**The sessions the tree needs were already half there.** `session-projection` and `workspace` were on the roster; the host adds `superagent`, `subagent-spawn-in-process` (so peers can delegate and subagents appear under them), `session-title` with its deterministic first-words fallback (without it every root and subagent is titled with its workspace folder) and `session-projection-cache` (without it a reload lists roots with no peers, prompts or titles, because cold rows carry no projection values).

**Existing page sessions keep working.** A session that records no preset resumes on the default `standard` preset, which carries the tools it already had; the header is not rewritten.

## Alternatives considered

**Keep the agent features on the root and add only a `superagent` preset.** The root chat would inherit bash, files and the thebird tools and their prompt guidance, and a tool restriction hides schemas but not the guidance sections. It was the smaller diff and lost because the root prompt would describe tools the root may not use.

**Restrict the root's tools with `ctx.tools.restrict`.** It masks global tools only; per-agent registrations (`events`) and global prompt sections stay, so the root prompt and tool set would still differ from the Node root.

**Declare the superagent preset from `@freddie/freddie-superagent`.** The package would register the preset itself, but the Node composition already supplies a `superagent` directory preset and a registration never displaces a root-supplied id, so the two compositions would diverge by load order. The page host owns its presets next to the rows only it can name.

**Give the page its own dispatcher.** A page-only `ctx.superagent` over the page's gm sessions would bypass Freddie sessions and lose the tree, the projection and the resume path this work exists to reuse.

## Consequences

- Normal page sessions gain the delegation tools (21 to 25 tools in the live page) and get first-words titles; the vendored host bundles more packages (`agent-presets`, the subagent and superagent packages).
- `cycle.host` in the page reports the engine `os` shim's fixed values, not measurements.
- Both presets are declared in `web/freddie/roster.js` of thebird-almostnode; the persona text of `superagent` is duplicated from the directory preset and must change with it.
- The Freddie web UI snapshot in web-xfce needs no change: the roster-aware section was already vendored.

## Verification

The real desktop (web-xfce over a locally served thebird page host, Playwright, a scripted OpenAI-compatible model with a dummy key) shows the Superagent section; `+` starts two roots at once; each opens two projects and instructs both, one peer delegates to subagents, and the tree shows prompts, replies, busy state and subagents. Opening a peer shows its transcript with the root's relay message. A normal New Session runs `bash` in the page, a session created by the previous host bundle resumes, and after a page reload the tree is intact and a root instructs a cold peer from its saved session.
