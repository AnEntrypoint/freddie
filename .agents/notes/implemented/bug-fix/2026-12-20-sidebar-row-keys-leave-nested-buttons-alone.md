# Agent Note: sidebar row keys leave nested buttons alone

Status: implemented

## Problem

A Workspace or Session row in the sidebar is a focusable `treeitem` whose `keydown` handler opens the Session or toggles the Workspace on Enter and Space. The row also contains its own buttons: the **Session actions** and **Workspace actions** menu anchors and **New session in** a Workspace. Their key presses bubbled into the row handler, which called `preventDefault()` and acted on the row, so the browser never synthesized the button's click. With the keyboard alone, Enter on **Session actions** opened the Session and moved focus to the composer; Rename, Fork, Archive and Delete were unreachable without a pointer.

## Decision

Both row handlers in `ui-workspace/src/client/rows/Rows.js` act only when the event target is the row itself (`e.target === e.currentTarget`), the guard `ui-superagent`'s `SuperagentTree` rows already use. Keys on a nested button keep their native activation.

## Alternatives considered

**Stop propagation in each nested button.** Every present and future button inside a row would need the same handler; a guard in the one row handler covers them all.

**Move the action buttons out of the `treeitem`.** That fixes nesting at the cost of restructuring the row layout, hover card and drag handling for a defect a one-line guard removes.

## Consequences

Keyboard users reach every row action. The row still owns Enter and Space when it has focus itself, so opening a Session from the tree is unchanged.
