# Agent Note: An aborted turn records a plain copy of its cancel cause

Status: implemented

## Problem

`agent.cancel(cause)` hands its `AgentCancelCause` object to the turn's `AbortController`. When the cancel lands while a model request is in flight, Node's `fetch` rejects with that same object and attaches a non-enumerable `stack` property to it. The loop then appended `turn/end` with `{ kind: 'aborted', reason: signal.reason }`, and `Session.append` refused the data as not JSON (`snapshotJsonValue` rejects non-enumerable own keys). The turn never closed: the log ended at `step/end`, a later load repaired it as `interrupted`, and a continuable subagent closed or interrupted mid-request was announced to its parent as having `finished`, because its settlement read a log with no `turn/end` as completed.

## Decision

The catch in `ReactLoopAgent.turn` records `reason: { ...signal.reason }`: a fresh object holding the cause's own enumerable fields (`kind`, and `reason` for a hook cause). Whatever a transport attaches to the live signal reason stays on the runtime object and never reaches the durable event, so every aborted turn ends with `{ kind: 'aborted', reason: { kind: 'parent' | 'user' | 'hook' | 'disposed', ... } }` as [session.md](../../../../docs/subsystems/session.md) documents.

## Alternatives considered

**Give the `AbortController` a copy of the cause.** The copy is what `signal.reason` returns, so `fetch` would mutate the copy instead and the durable record would still carry it.

**Freeze the cause before aborting.** `fetch` defines `stack` on the reason it rejects with; on a frozen object that definition throws inside the transport and replaces the abort with an unrelated `TypeError`.

**Loosen `snapshotJsonValue` to ignore non-enumerable keys.** It guards every session event against runtime objects; widening it for one producer would let other non-plain values into the log.

## Consequences

Cancelling a root or child agent during a model request now writes `turn/end` with the aborted cause, so the log closes without crash repair and the parent's settlement notice says the subagent `was stopped before it finished`. Verified live with a scripted provider: `interrupt_agent` and `close_agent` on a child whose model reply was still pending each produced `turn/end {"kind":"aborted","reason":{"kind":"parent"}}` in the child log, where before the log stopped at `step/end`.
