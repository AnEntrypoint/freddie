# Agent Note: a parent's open subagents are bounded, closable, and closed when idle

Status: implemented

## Problem

A user watching a superagent root saw its peer's sidebar row grow to "8 subagents" and keep growing: each `subagent` call in `backgroundMode: continuable` creates a durable child session that nothing ever finishes with. Reading the code corrected the first guess. The in-memory Activation is not the leak: `watchSettlement` already releases it as soon as the child is idle with an empty inbox, so memory and live drivers stay bounded. What grows without bound is the durable child record, which `list_agents` shows as `ready` forever and the sidebar counts as a subagent forever, so a model that starts "a fresh sweep" every cycle, or a root that tells its peer to, only ever adds rows. The model had no way to say it was finished with a child (`interrupt_agent` stops one turn and nothing else), and nothing told it to reuse one.

The root itself does not start peers per cycle: `cycle` and `status` only read, `instruct` follows up an existing peer, and `start` rejected a repeated name (`EXISTS`). It did accept a second name for a folder that already had a peer, which is the one path that multiplies peers on one project.

Measured on the real headless CLI with a scripted provider and `subagent` called once per step: 10 attempts made 10 child sessions before; with the defaults, 10 attempts make 6 and refuse 4, each refusal returned to the model as an errored result.

## Decision

**Open children are bounded at the start path.** `tool-subagent` gains `maxChildren` (default 6) and `idleRetireMs` (default 600000) and passes them as `bounds` on every continuable start. `SubagentRuntime.startContinuable` admits a bounded start per parent, one at a time: it counts the parent's non-retired continuable children plus starts already reserved and rejects at the limit with `TOO_MANY_CHILDREN`, the message addressed to the model (`N subagents are already open for this session (the limit is M). Reuse one with send_message (list_agents shows them), or close one you are finished with using close_agent, before starting another.`). Serializing admission and reserving the id until the start settles keeps sibling starts in one assistant message from overshooting; checking in the operation, not the schema, is what makes the cap hold. The agent team roster passes no bounds: teammates have their own member limit and lifecycle, and the shipped bundles never mount both.

**Retirement is a record in the parent's log.** `SubagentRuntime.retire(parent, childId)` releases a resident Activation (cancelling a running turn) and appends the log-only, `ignorable` event `subagent/retirement { childId, retired }` to the parent's session; a `subagentRetirement` projection folds it last-wins into `{ retired: [...] }`, and `listChildren()` rows carry `retired`. The model closes a child with the new `close_agent` tool, and `list_agents` hides closed children unless `include_closed`. A `send_message` to a retired child cold-resumes it, is admitted against the cap like a start (so close-and-reopen cannot dodge the limit), and appends `retired: false` only after the message is accepted.

**Idle children close themselves.** When a bounded parent's child settles, the manager arms one timer of `idleRetireMs`; when it fires with the child non-resident and the parent live, it records the retirement. A message cancels the timer. Children left open by an earlier process are armed the next time that parent starts a bounded child or lists. `0` disables it.

**The text says it once, in the owning section.** `tool-subagent`'s `tool:subagent` prompt section states the limit and the reuse and close advice, and only mentions `send_message` or `close_agent` when those tools are visible. The root's `superagent:peers` section tells it to read `status` first, `instruct` the peer it has, ask a peer to continue with its existing subagents and close finished ones, and never expect a cycle to need new peers; gm-lib's `ORCHESTRATE_RULES` is reused unmodified. `status` reports each peer's subagents as `{open, running, closed}`. `start` now refuses a second peer for a folder (`DIR_IN_USE`, naming the existing peer).

**The sidebar splits the count.** `ui-superagent` reads `projectionValues.subagentRetirement` of the peer row: closed children are dimmed and a project with none running reads `3 open, 12 done` instead of `15 subagents`.

### Defaults

`maxChildren: 6` is the number of independent workstreams a model can usefully coordinate from one conversation: successive sweeps are work a single child can be sent in turn, so six leaves room for parallel delegation without letting a loop reach double digits. It is a config key so a deployment that fans out wider raises it. `idleRetireMs: 600000` (ten minutes) is longer than a model's usual think-and-follow-up gap, so a child it is still working with is not closed under it, and short enough that an abandoned one leaves the open set within the session; a closed child loses nothing, because `send_message` reopens it.

## Alternatives considered

**Counting only resident Activations.** They already settle immediately, so a cap on them never binds a model that starts children one at a time, which is the observed pattern.

**Writing the retirement into the child's log.** The cold-list cache rung treats a child's identity as final once the descriptor is past the fork seed; a mutable flag there would force a log read per cold child on every listing, and retiring a cold child would need a resume just to append. The parent is always live when it decides, and a resumed child needs no cleanup because reopening is another parent event.

**One service-level `maxChildren`.** Simpler and restart-proof, but it would also cap the agent team's teammates, which have their own limit and are not closable from a model tool. Per-start `bounds` keep the decision with the caller that owns the policy; the cost is that revival admission and timers use the last bounds the live parent supplied.

**`interrupt_agent` with `dispose: true`.** It would give one tool two meanings (stop a turn, retire a child), and a closed child needs the listing and reopen vocabulary anyway.

**Deleting the child session.** The user asked to see what subagents did, and the log is the evidence; retirement removes only the claim on the open set.

## Consequences

- Durable child sessions are not deleted; the sidebar still lists closed children (dimmed, counted as done) until the user removes them.
- A parent that never made a bounded start in this process has no remembered bounds, so a `send_message` to its old children is not capped and nothing arms a timer for them until it starts one.
- Timers are armed only for parents live in this process, so a cold peer's children stay open until it is next used.
- `list_agents` `descendants` also hides closed children; deeper children are retired only by their own parent.
- `subagent/retirement` is in `KNOWN_SESSION_EVENT_TYPES` and `ignorable`, so older builds read the log without it and show every child open.
- The thebird page host passes the keys through its `standard` preset and gains the `close_agent` tool; its vendored copy picks both up on the next re-vendor, and its host test skips the end-to-end bound check until then.

## Verification

`apps/cli/test/subagent-bounds.js` drives the real headless profile with the tool rows re-enabled (`maxChildren: 3`, `idleRetireMs: 4000`): the first three starts succeed and the next two are refused with the message above; `close_agent` frees a slot and the next start succeeds; `send_message` to the closed child is refused at the cap; after the idle interval every child is closed, `list_agents` shows `(no subagents)`, a `send_message` cold-resumes the first, its answer reaches the parent, and the parent's log holds the `subagent/retirement` events. Before the change the same script made 6 children and `close_agent` was an unknown tool. In a scratch copy of the thebird page host re-vendored from this tree the same bound (6 open, 2 refused, one retired) and the folder rule pass through the real host.
