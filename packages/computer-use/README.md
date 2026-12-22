# computer-use/ — computer-use capability group

Computer-use providers let models observe and operate a desktop. One provider holds the slot; it owns its operations, tools and platform requirements.

| Package | Role | ctx key |
|---|---|---|
| [`computer-use/`](computer-use/README.md) | Exclusive named provider registration | `ctx.computerUse` |
| [`computer-use-freefall/`](computer-use-freefall/README.md) | Provider and `desktop` tool over Freefall | — |

The base bundle mounts both. The design is in the [Freefall Agent Note](../../.agents/notes/implemented/feature/2026-12-22-freefall-computer-use-provider.md).
