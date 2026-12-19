# Agent Note: Superagent cycle returns the whole dispatch state

Status: implemented

## Problem

The `cycle` tool's description (ported verbatim from gm-lib's
`SUPERAGENT_TOOLS`) promises "the whole dispatch state in one call: peers,
gate tickets, spec and queue files, decisions and host memory", and the
gm-lib node backend's `cycle()` delivers exactly that shape. The Freddie
backend returned only `{peers, host:{freeMb,totalMb,load1,cpus}}` — the
service README recorded this as a known limitation ("`cycle` is peers plus
host memory — gm-lib's gate tickets, specs and queue files have no Freddie
counterpart, so they are absent"). A dispatcher therefore could not trust
one call: every cycle needed separate file reads, and an absent section
was indistinguishable from an empty one.

Separately, `list_projects` scanned the root cwd's own children for
project markers, while its documented contract says "the project folders
beside the workspace" and gm-lib's `list()` scans `resolve(root, '..')`.
A sibling project of the workspace root (for example a peer folder beside
`/workspace`) was invisible until `start` registered it as a workspace,
after which it appeared — reading as a discovery bug.

## Decision

`cycle()` mirrors gm-lib's node shape through the existing
`@freddie/freddie-runtime` seam: `gate {running, queued, recent, dir}`
from `<home>/.gm/gate/{tickets/*.json,history.jsonl}`, `specs` stems and
`queues` numbered-item counts and `decisions` ledger lines from
`<cwd>/specs/`, and `host` extended with `swapTotalMb`/`swapFreeMb`,
`disk {totalMb, freeMb}` via `statfs`, `orphans`, and `cwd`. Sections the
host cannot read report explicit empties (`gate` counts 0 with
`recent: []`, `specs: []`, `queues: {}`, `decisions: []`, swap/disk `0`,
`orphans: []`) rather than being omitted, so the shape is stable and an
empty section is distinguishable from an unimplemented one. Corrupt
ticket or history lines are skipped, never fatal to the read, and so is a
line that parses to anything but an object with string `id`, `label` and
`status`: the tool's output schema requires those three, so one foreign
or `null` line would otherwise fail the whole `cycle` call.

`list()` scans both the parent of the root cwd (the documented
beside-the-workspace case) and the cwd itself (marked children of an
unmarked root), one level each, unioned with the workspace registry and
deduped. The marker rule (`.git` or `AGENTS.md`) is unchanged.

The frame `readFile` addition to the governed page-runtime fs-promises
table is a page-host follow-up: until it lands, the page host degrades
the file-backed sections to the explicit empties above, which is still a
strict improvement over omitting them. The Node host needs nothing.

## Alternatives considered

**Leave `cycle` as peers-plus-memory and fix the description instead.**
The description is gm-lib's portable contract shared with the node
backend, and the dispatcher rules (`ORCHESTRATE_RULES`) instruct
dispatchers to act on gate tickets, specs, queues and decisions every
cycle; weakening the description would fork the portable contract to
excuse one backend.

**Port gm-lib's gate module wholesale.** The Freddie service has no
process spawn, slot locks or ticket writes on this seam; `cycle` only
reads. Reading `<home>/.gm/gate` directly mirrors gm-lib's on-disk format
without importing its execution machinery.

**Scan only the parent (pure gm-lib parity).** A root whose cwd is itself
unmarked (no `AGENTS.md`/`.git` at the root) would lose its marked
children, which the previous behavior surfaced and operators rely on.
Scanning both levels keeps gm-lib parity for the beside case without
regressing the inside case; the cost is one extra directory listing.

**Fabricate swap/orphan figures on the page host.** The page runtime's
`os` shim invents memory figures already; inventing swap or process
tables would present fiction as host state. Explicit `0`/`[]` says
"not measurable here" honestly; a real figure requires a runtime seam
that measures one.

## Consequences

A root chat's `cycle` now answers the dispatcher's per-cycle questions
in one call on Node hosts, and the tool-superagent output schema declares
every section so strict validation cannot drift from the payload. The
README's known-limitation entries for `cycle` are rewritten to describe
the runtime-dependent detail instead of the missing sections. The page
host still needs `readFile` (and ideally `statfs`) governed to light up
the file-backed sections there; until then it reports honest empties —
the audit that motivated this note ran against that host, so its
fresh-`cycle` verification must be re-run after the page-host follow-up.
