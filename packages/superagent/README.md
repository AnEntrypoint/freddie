# superagent/ — superagent root chats

The superagent capability family: root chats that dispatch work to peer sessions, one per project folder, and read what they answer. Every peer is an ordinary Freddie session, so the session list, transcript, approvals and subagent catalog already cover it. The gm-lib verbs and tool table come from the portable `gm-lib` export; this group supplies the Freddie backend and the model-facing plugin.

| Package | Role | ctx key |
|---|---|---|
| [`superagent/`](superagent/README.md) | Peer registry per root chat, the seven verbs, the `superagent/peer` event and the `superagent` session projection. | `ctx.superagent` |
| [`tool-superagent/`](tool-superagent/README.md) | Registers the seven model tools and the orchestrate prompt sections from gm-lib's tool table. | (registers on `ctx.tools`, `ctx.systemPrompt`) |

The browser tree is the [`ui-superagent`](../client/ui-superagent/README.md) client package. The decision record is the [superagent root chats Agent Note](../../.agents/notes/implemented/feature/2026-12-14-superagent-root-chats-as-sessions.md).
