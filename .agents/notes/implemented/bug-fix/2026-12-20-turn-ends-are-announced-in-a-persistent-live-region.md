# Agent Note: turn ends are announced in a persistent live region

Status: implemented

## Problem

The chat's only live region was the turn-status row, which exists while a turn runs and is removed when it ends. A screen-reader user heard `Deep diving...` and then nothing: completion and a user stop were silent, and a failure was announced only by its inline `role="status"` error row, which is missing when the reader has scrolled history so the tail is not mounted.

## Decision

`ChatView` mounts a `freddie-turn-announcer` element for its whole life: a visually hidden, polite, atomic `role="status"` region outside the scroller. After each render it reads the latest `turn/end` from the chat timeline. The first value seen once the session is `open` is a baseline; each later `turn/end` (by seq) is announced once, by replacing the region's child with the reason's text: completed, stopped (`aborted`, any cause), failed, output token limit, or a generic ended label for any other reason. Failure and token-limit rows carry `data-turn-status-row` with their turn; when that row is in the DOM the region stays silent, because the row's own status role already announced it.

## Alternatives considered

**Keep the turn-status row mounted after the turn.** It would have to change from a progress indicator to a result line and stay visible in the flow, which the turn tail already covers visually.

**Announce failures in the region and drop the rows' status role.** It would also silence history rows, but changes how existing error and retry rows behave; the narrower rule keeps one announcement per failure without touching them.

**Announce on the running bit.** `running` can drop before the closing event arrives, and it carries no reason.

## Consequences

Every live turn end is announced exactly once, including completion and stop. A failure whose row is mounted is announced by that row only. Loading history or reopening a session announces nothing.
