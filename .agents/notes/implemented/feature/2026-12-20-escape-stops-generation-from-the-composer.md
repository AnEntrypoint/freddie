# Agent Note: Escape stops generation from the composer

Status: implemented

## Problem

Stopping a running turn needed the pointer or a Tab walk from the composer past the access, model and context controls to the Stop button. The shortcuts registry reserves Escape, so no window command can claim it, and the composer handled Escape only to close its own popups. The shortcut reference also listed none of the composer's fixed keys, so Enter, Shift+Enter and Cmd/Ctrl+Enter behavior was discoverable only by trying it.

## Decision

The composer textarea owns Escape. `ComposerFacade.dismissPopup()` now reports whether a command popup was open; InputBar's Escape branch closes the suggestion menu or the popup when either is open and stops there. Otherwise, while a primary session is running (the same condition that turns the primary button into Stop) and outside IME composition and key repeat, it calls the injected `stop`, the Stop button's own callback. The primary button carries `aria-keyshortcuts` (`Escape` while it stops, `Enter` while it sends).

ui-conversation also registers three fixed reference rows through `ctx.inject(['shortcuts'], ...)`: `composer.send` (Enter), `composer.newline` (Shift+Enter) and `composer.stop` (Escape), in the reference's **Input** group, their keycaps taken from `describeBinding` so they match the device's presentation.

## Alternatives considered

**A window-level `session.stop` command.** Escape is reserved for leaving fields and dialogs, and every other Web-allowed default (for example primary+Shift+Period) is a chord nobody would guess for "stop".

**Stop on any Escape while running, even with a menu open.** Users press Escape to close the suggestion menu; a single press must never do both.

## Consequences

A keyboard user stops a turn with one key without leaving the composer. A user who presses Escape out of habit while a turn runs, with no menu open, stops it; the turn ends as **Stopped**, the same as the button. Continuable subagent composers keep their separate interrupt control.
