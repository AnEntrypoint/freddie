# Agent Note: Waking Team mail steers the Lead

Status: implemented

## Problem

A teammate's `followup_task` to the Lead is waking mail. The mailbox delivered it with `root.followup()`, which queues the message as the Lead's next turn. The Lead is usually mid-turn when that mail arrives, blocked in `wait_agent`, and the mail's durable edge wakes the wait, so `wait_agent` returned `{"timedOut":false}` while the message itself stayed in the `next-turn` queue. The Lead could not read it until it ended its turn.

A real headless Team run showed it. Three teammates sent their file contents with `followup_task`; the messages were queued and marked delivered at seq 389 to 400, during the Lead's first `wait_agent`, but entered only at seq 835, 1337 and 1495, each as its own turn after the Lead had already answered. The Lead answered from the subagent settlement notices instead, then spent three more turns acknowledging each message late. Quiet mail to the Lead did not have this problem: it uses `inject()`, which enters at the next model step.

## Decision

Waking mail to the Lead uses `root.steer()`: it joins the `next-step` inbox and wakes the driver. A running Lead reads it at its next model step, the one after the `wait_agent` it woke, and an idle Lead starts a turn on it, as before. Waking mail to a teammate is unchanged: it still becomes the teammate's next turn through the continuation owner, which also cold-resumes an inactive teammate. Delivery acknowledgement is unchanged, because the pending-inbox fold already covers both inbox targets.

## Alternatives considered

**Have `wait_agent` return the mail.** The message would then reach the model twice, once in the tool result and once when the queued turn ran, and a Lead that never waits would still read it late.

**Steer running teammates too.** A teammate's waking mail is assigned work, and the documented contract makes it the next turn so it does not redirect work underway.

## Consequences

Same real-model task after the change: each teammate message entered at the step after the `wait_agent` or `list_agents` call during which it arrived (seq 404, 453 and 526), and the Lead answered once, in turn 1, from the messages. Waking and quiet mail to the Lead now differ only in whether they wake an idle Lead.
