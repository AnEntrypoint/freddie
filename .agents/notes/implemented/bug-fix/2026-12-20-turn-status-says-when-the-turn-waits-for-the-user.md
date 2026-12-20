# Agent Note: the turn status says when the turn waits for the user

Status: implemented

## Problem

The chat tail's turn-status row read `Deep diving...` and pulsed for the whole running interval. A turn that asked the user a question (`ask_user_question`, a plan review) or waited for a tool approval is still running on the Host, so the row kept telling the user the agent was busy while the agent was in fact blocked on them, and a screen reader heard no change when the card appeared.

## Decision

`ChatView` reads the session snapshot's pending waits and passes the awaited kind to `freddie-turn-status`. With no pending wait the row is unchanged. A pending question, including a plan review, makes it read `Waiting for your answer`; a pending approval makes it read `Waiting for your approval`. A question outranks an approval, as the composer chain and the sidebar's leading status already rank them. The waiting row stops pulsing, keeps the elapsed clock and stays in the same `role="status"` live region, so the change of wording is announced politely. All three labels are `conversation` locale keys.

## Alternatives considered

**Hide the row while waiting.** The question or approval card already occupies the composer, but the conversation tail would then look finished while the turn and its clock are still open, and the live region would announce nothing.

**Distinguish a plan review.** The sidebar labels a plan review separately, but the card itself names it; one answer label keeps the status row's vocabulary to working, answer and approval.

## Consequences

The status row tells the user whose move it is. The clock still counts the whole turn, including the time spent waiting on the user.
