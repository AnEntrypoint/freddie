# Agent Note: Cycle host figures say which are readings

Status: implemented

## Problem

`cycle().host` always carried `swapTotalMb`, `swapFreeMb`, `disk` and `orphans`, but swap and orphans are constants and `disk` falls back to zeros when `statfs` is missing (the page host answers ENOSYS). A dispatcher reading `swap 0, orphans []` could not tell a healthy host from a runtime that measures nothing.

## Decision

`host` gains `runtime` (`node` or `browser`) and `unmeasured`, the names of figures that are placeholders: `swap` and `orphans` always, `disk` when `statfs` threw. The shape stays fixed so gm-lib consumers keep working; the new fields are additive and required in Freddie's output schema.

`host.build` is optional: a host that knows the commit it was assembled from (the page host's vendor step stamps the bundle) passes it as `thebirdHost.build`, and a stale host then names itself in every reply. A Node host reports no build.

## Alternatives considered

- **Omit the placeholder fields.** Breaks the shared `cycle()` shape the gm wording promises.
- **Measure swap and orphans.** No runtime Freddie targets exposes them: Node has no portable swap figure, and a peer session has no process to orphan.

## Consequences

The figures stay honest without a schema break. The page host's disk becomes real the moment its `fs/promises` shim answers `statfs`, and `unmeasured` then drops `disk` by itself.

## Testing

Ran `cycle` against a node host: `runtime: node`, `unmeasured: [swap, orphans]`; against a path where `statfs` throws: `disk` is added.
