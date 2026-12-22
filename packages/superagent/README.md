# superagent/ — superagent root chats

The superagent capability family: root chats that dispatch work to peer sessions, one per project folder, and read what they answer. Every peer is an ordinary Freddie session, so the session list, transcript, approvals and subagent catalog already cover it. Its turns run in Freddie's own engine or in another coding agent from [`ctx.harnesses`](../harness/README.md). The gm-lib verbs and tool table come from the portable `gm-lib` export; this group supplies the service behind them and the model-facing plugin.

| Package | Role | ctx key |
|---|---|---|
| [`superagent/`](superagent/README.md) | Peer registry per root chat, its verbs, the `superagent/peer` event and the `superagent` session projection. | `ctx.superagent` |
| [`tool-superagent/`](tool-superagent/README.md) | Registers the model tools and the orchestrate prompt sections from gm-lib's tool table. | (registers on `ctx.tools`, `ctx.systemPrompt`) |

The browser tree is the [`ui-superagent`](../client/ui-superagent/README.md) client package. The decision records are the [superagent root chats Agent Note](../../.agents/notes/implemented/feature/2026-12-14-superagent-root-chats-as-sessions.md) and, for the backends, the [harness Agent Note](../../.agents/notes/implemented/feature/2026-12-22-turns-in-other-coding-agents.md).
