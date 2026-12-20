# Agent Note: the caption token renders the contrast its stylesheet declares

Status: implemented

## Problem

`ui-theme/src/styles/design-platform.css` declares `--freddie-alias-label-caption` as `neutral-bluish-700` in light mode and `neutral-bluish-500` in dark mode, but the `design-platform.css.js` text that `installThemeStyles` actually injects still carried `neutral-bluish-400` and `neutral-bluish-600`. The injected sheet wins, so every caption-coloured label rendered below WCAG AA: the composer's reasoning-effort label ("High") measured 2.13:1 on white and 3.76:1 on the dark composer, and the same token colours tool-row metadata, the composer placeholder and toolbar icons across about fifty rules.

## Decision

`design-platform.css.js` is regenerated as `export default JSON.stringify(<design-platform.css>)`, so the injected caption is 700 (light) and 500 (dark). Measured after the change: the effort label is 5.9:1 on white and 5.7:1 on the dark composer. The ui-theme README now states that each `.css.js` is the exact text of its `.css`.

## Alternatives considered

**Keep the injected 400/600 values and fix the `.css`.** Both values fail 4.5:1 for 12–14 px text on their surfaces; only the stylesheet's own values pass with existing palette steps.

**Introduce a new caption step.** The README reserves palette additions for design-owner approval, and the existing 700/500 steps already meet the threshold.

## Consequences

Caption text and icons read darker in light mode, close to `label-secondary`; hierarchy between the two now comes from size and placement. `label-tertiary` (`neutral-bluish-600`, 3.7:1 on white) is unchanged and still below AA in light mode; raising it collapses tertiary into secondary and is left to the design owner.
