# Agent Note: choice menus announce their checked item

Status: implemented

## Problem

The `Menu` primitive drew a check mark beside the current choice of every menu that passes `selectedId` or `selectedIds` (the composer's access mode, agent presets, the workspace picker, the Settings permission row, the Enter-behaviour row, the sidebar's group and order options), but every item stayed a plain `menuitem` with no `aria-checked`. A screen reader heard four equal actions and no current value. The model picker, which renders its own list, already used `menuitemradio`.

## Decision

A menu given `selectedId` or `selectedIds` is a choice menu. Its `items` without a submenu render as `menuitemradio` with `aria-checked` set from the same comparison that draws the check mark. `footer` entries (the workspace picker's Add workspace action) and submenu parents stay `menuitem`. Arrow-key focus moves through both roles. A menu without either prop is unchanged.

## Alternatives considered

**A per-entry flag.** Owners would have to restate what `selectedId` already says, and the existing owners would each need an edit to become accessible.

**`menuitemcheckbox` for `selectedIds`.** The sidebar's two-group menu picks one value per group, which is radio semantics; no current owner toggles independent values.

## Consequences

Every current selection menu announces its value with no owner change. An owner that mixes actions into `items` of a choice menu must move them to `footer` to keep them announced as actions.
