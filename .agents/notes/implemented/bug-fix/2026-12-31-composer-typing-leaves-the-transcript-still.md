# Agent Note: Typing in the sticky composer leaves the transcript where the reader put it

Status: implemented

## Problem

The conversation scroll body holds both the transcript and the composer seat stuck to its bottom edge, and declares `scroll-padding-block-end` equal to the seat's height so that whatever the browser scrolls into view is not hidden under the seat. The caret of a field in the seat sits inside that padded band by construction. Chromium applies the padding when it reveals the caret, and no scroll can move a stuck seat out of the band, so every keystroke scrolled the transcript down again until it reached the floor. A reader who had scrolled up lost 55px of their place per character and was carried back to the newest message.

## Decision

`ConversationRoot.css` sets the scroll body's `scroll-padding-block-end` to `0px` while focus is inside its own composer seat. Focus anywhere else keeps the clearance, so moving focus to a transcript control hidden under the composer still scrolls it clear.

## Alternatives considered

**Remove `scroll-padding-block-end`.** Stops the scrolling and also lets a transcript control that takes focus stay hidden under the composer.

**Move the clearance to `scroll-margin-block-end` on transcript content.** The margin goes on each target, so it needs a selector covering every focusable element any plugin renders into the transcript, and a missed one is hidden under the composer.

**Restore `scrollTop` from the InputBar around each edit.** Races the browser's own reveal and has to be repeated for every path that moves the caret: typing, paste, IME, arrow keys, undo.

**Move the composer out of the scroller.** Gives up the wheel-over-composer behavior the [sticky composer](2026-07-29-sticky-composer-conversation-scroll.md) exists for.

## Consequences

- The rule covers every field in the seat, including the text fields of an elected takeover card, and anything the composer's own popups scroll into view.
- While focus is in the seat, a scroll that brings transcript content into view gets no clearance.
