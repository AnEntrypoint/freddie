# Agent Note: A hot reload keeps the team tools and the Remote services

Status: implemented

## Problem

In `freddie web`, editing a source file while a session existed left the server worse after the hot reload, with nothing logged. Touching `packages/fs/tool-fs/src/read.js` once was enough:

- New sessions lost the ten team and subagent tools (`spawn_teammate`, `team_task_*`, `send_message`, `wait_agent` and the rest): 35 tools before the reload, 25 after, until a restart.
- `@` mentions stopped offering files: `/api/fileReferences/list` answered 404.

Two independent defects caused this.

**The registry listed an agent mid-teardown.** The reload restarts `AgentLoop`, whose fiber owns each agent's scope fiber. An agent stays in `ctx.agents` until the owner's teardown reaches its unregistration, which comes after the scope fiber has stopped. In that window `tool-agent-team` and `file-reference-local` were re-applied, and their startup loop over `ctx.agents.list()` registered into that agent's `agent.ctx`, which threw `cannot create effect on inactive context`. The whole plugin fiber went FAILED, so its `agent/created` listener was gone and no later agent got the tools or the mention prompt. The error reached only `ctx.logger`, whose sole server exporter is an in-memory buffer.

**Remote markers lived in module state.** `typert-protocol` kept `@Remote` markers in a module-private `WeakMap`. The reload re-evaluated that module, so the reloaded `LocalFileReferenceService` was marked in a new map, while the Gateway, which was not reloaded, read the old one, found no Remote method and answered 404. `TypertLookupFailure` had the same split: the Gateway's `instanceof` check would miss a failure thrown by a reloaded service.

## Decision

- `AgentRegistry.list()` returns only agents whose scope fiber is ACTIVE. `get()`, `roots()` and `isOwnedBy()` still see an agent until it is removed, because they answer routing and ownership questions during the final drain.
- Remote markers are a non-enumerable own property of the Service prototype, keyed by `Symbol.for('freddie.typert.remote-markers')`. `TypertLookupFailure` answers `instanceof` by a `Symbol.for('freddie.typert.lookup-failure')` brand. Every copy of the module reads the same markers and recognises the same failures, as Cordis does for its context brand.

## Alternatives considered

**Guard each consumer.** `tool-agent-team`, `file-reference-local`, `goal-round-driver` and `agent-team` all install through `list()`. A check in each leaves the next consumer to repeat the failure.

**Unregister the agent before its scope stops.** The factory's lifecycle chain places the unregistration deliberately, so the agent stays registered while its final turn drains.

**Add a console exporter to the server logger.** It would have made the failure visible. The [config-inspect note](../feature/2026-12-14-config-inspect-provider-for-self-edits.md) leaves that as a product decision, and it would not have prevented either defect. The user then chose errors only, which the [logger errors note](../feature/2026-12-19-logger-errors-reach-stderr.md) adds.

## Consequences

Verified live in `freddie web` with a fake provider, before and after the fix. A session existed, then three reloads were triggered by touching `tool-fs/src/read.js`, `core/tools/src/index.js` and `file-reference-local/src/index.js`. A new session afterwards listed 35 tools, and `@not` offered 8 files, the same as on a fresh server; before the fix it was 25 tools and a 404. Two module copies loaded with different query strings show the mechanism directly: before the fix, copy B saw none of copy A's markers and `instanceof` failed; after it, both work and the prototype gains no enumerable key.
