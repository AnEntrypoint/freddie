# Agent Note: the composer textarea carries the suggestion highlight

Status: implemented

## Problem

The `/` and `@` suggestion menu keeps focus in the composer textarea and moves a highlight with the arrow keys. MenuView put `aria-activedescendant` on the listbox, which never has focus, and gave the listbox no id; the textarea had no `aria-controls`, `aria-activedescendant` or `aria-autocomplete`. A screen reader user heard nothing when the menu opened or when the arrow keys changed the highlighted command or file.

## Decision

The listbox gets a per-instance id. While the menu is open, MenuView writes `aria-autocomplete="list"`, `aria-controls=<listbox id>` and `aria-activedescendant=<highlighted option id>` onto the textarea inside the surrounding `[data-composer-card]` (the same container it already consults for outside-pointer dismissal), and removes them when the menu closes or MenuView disconnects. The textarea's implicit `textbox` role supports both `aria-activedescendant` and `aria-autocomplete`, so no `combobox` role is forced onto a multi-line field.

## Alternatives considered

**Let InputBar (ui-conversation) render the attributes from a new `menu` hook.** InputBar would then need ui-input-trigger's private option-id scheme, splitting one ARIA relationship between two packages; MenuView already owns the ids, the listbox and the highlight.

**Give the textarea `role="combobox"`.** ARIA in HTML allows no role on `textarea`, and its textbox role already supports active-descendant semantics.

## Consequences

Assistive technology announces the highlighted suggestion as the arrow keys move it. MenuView now writes three attributes onto an element another package renders; InputBar never declares them, so its webjsx diff leaves them alone.
