# harness/ — turns that run in another coding agent

The harness capability family: a Freddie session whose turns run in a coding agent that is already installed on the computer, over that agent's own machine interface and with its own sign-in, model and tools. The session stays an ordinary Freddie session, so its log, transcript, approvals, stop, resume and session list are the ones every session has. [`gm-lib`](../core/agent-gm/README.md) runs Freddie's own agents and is not involved.

| Package | Role | ctx key |
|---|---|---|
| [`harness/`](harness/README.md) | Service Definition: the registry of harnesses, their processes, the line protocol and the `harness/session` event. | `ctx.harnesses` |
| [`harness-claude/`](harness-claude/README.md) | Provider: Claude Code over its `stream-json` interface. | (registers on `ctx.harnesses`) |
| [`harness-codex/`](harness-codex/README.md) | Provider: Codex over `codex app-server`. | (registers on `ctx.harnesses`) |
| [`harness-acp/`](harness-acp/README.md) | Provider: any agent that speaks the Agent Client Protocol; the base bundle mounts it for opencode. | (registers on `ctx.harnesses`) |
| [`agent-harness/`](agent-harness/README.md) | Consumer: the agent engine that runs the turns of one session in one harness. | (answers `agent/engine`) |

[`freddie-superagent`](../superagent/superagent/README.md) is the second consumer: it lists the harnesses as backends of its peers. The decision record is the [harness Agent Note](../../.agents/notes/implemented/feature/2026-12-22-turns-in-other-coding-agents.md).
