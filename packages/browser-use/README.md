# browser-use/ — browser-use capability group

Browser-use providers let models inspect and operate web pages. One provider holds the slot; it owns its operations, tools and platform requirements.

| Package | Role | ctx key |
|---|---|---|
| [`browser-use/`](browser-use/README.md) | Exclusive named provider registration | `ctx.browserUse` |
| [`browser-use-agent-browser/`](browser-use-agent-browser/README.md) | Provider and `browser` tool over the agent-browser program | — |

The base bundle mounts both. The design is in the [providers Agent Note](../../.agents/notes/implemented/feature/2026-12-22-agent-desktop-and-agent-browser-providers.md).
