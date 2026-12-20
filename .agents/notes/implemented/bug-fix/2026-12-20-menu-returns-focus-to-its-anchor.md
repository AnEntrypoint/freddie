# Agent Note: menus return focus to their anchor

Status: implemented

## Problem

`Menu` (ui-primitives) moved focus into its items with the arrow keys but never brought it back. Escape from an item, or activating an item, removed the focused element with the list and focus fell to `body`. Worse, the sidebar's Rename action opens a `Modal` synchronously from `onSelect`; the modal records `document.activeElement` (the doomed item) as its return target, so confirming or cancelling the rename also left focus on `body`. Keyboard users lost their place after every menu action. Anchors also carried no menu-button state, so assistive technology could not tell that the **Session actions**, model or access-mode buttons open a menu or whether it was open.

## Decision

`Menu` owns the menu-button contract for whatever anchor its owner passes:

- When the menu closes while focus is in its list, focus returns to the anchor.
- Item activation focuses the anchor first (when focus was in the list), then calls `onSelect`, so a dialog opened from the selection restores focus to the anchor.
- After each render the anchor gets `aria-haspopup="menu"` unless it declares its own `aria-haspopup`, and `aria-expanded` mirrors `open` while that value is `menu`.

## Alternatives considered

**Fall back in `Modal` when its return target is detached.** `Modal` cannot know which element should take focus instead; only the menu knows its anchor.

**Have each owner focus its anchor in `onSelect`.** Every owner across nine packages would repeat the same code and any new menu would reintroduce the bug.

## Consequences

Every `Menu` in the client gains focus return and menu-button ARIA without owner changes. An anchor that is not focusable (or a menu without one) keeps the previous behavior. Mouse users see the same result, since focusing the anchor after a pointer selection does not draw a `:focus-visible` ring.
