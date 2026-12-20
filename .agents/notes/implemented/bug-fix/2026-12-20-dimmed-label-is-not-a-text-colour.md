# Agent Note: the dimmed label token is not a text colour

Status: implemented

## Problem

`--freddie-alias-label-dimmed` is `neutral-bluish-200` in light mode and `neutral-bluish-750` in dark mode: a near-background tint meant for disabled controls and borders. Five rules used it for text a user must read. The agent-preset id under each preset card measured 1.26:1 in both schemes and was effectively invisible; the input-trigger menu's "Loading" row, and the placeholders of the primitive `Input`, the provider form and the preset form inputs, rendered at the same 1.26:1 in light mode.

## Decision

Those rules use readable label tokens: the preset card id uses `label-secondary` (5.9:1 light, 11:1 dark on the card); the loading row and the three placeholders use `label-caption`, the token the composer placeholder already uses. `label-dimmed` stays on disabled-state text and borders, where WCAG exempts inactive controls.

## Alternatives considered

**Lighten `label-dimmed` itself.** Its border and disabled uses depend on it staying faint; raising it would make disabled controls look enabled.

**Use `label-tertiary` for the preset id.** It measures 3.7:1 on white, below AA for 11 px text.

## Consequences

Preset ids, loading rows and placeholders are legible in both schemes. Disabled controls keep their faint treatment.
