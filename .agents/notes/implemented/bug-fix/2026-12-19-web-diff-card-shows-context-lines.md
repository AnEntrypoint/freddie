# Agent Note: Context lines in the web diff card

Status: implemented

## Problem

The `edit` tool's result diff is `computeHunkDiffs` (`packages/fs/tool-fs/src/diff.js`): each `structuredPatch` hunk becomes one `{path, oldText, newText}` pair whose two sides both carry the hunk's three context lines. [The web diff card](../feature/2026-07-30-web-diff-card.md) drew every old-side line as removed and every new-side line as added, so replacing one line under a heading showed the heading as deleted and re-added, and the footer counted the context as changes (`+2 -2` for a one-line edit). The host's payload is correct for its contract: a pair of sides, not a classified patch.

## Decision

`DiffBlock` compares each hunk's sides with `diffArrays` from `diff` (already vendored for the browser and used by `ui-trajectory`) and renders three row kinds: unchanged lines as two-space-indented context on the secondary label token, removed lines as `- `, added lines as `+ `. The footer counts only removed and added lines, and the copied text indents context with two spaces. A create (`oldText: null`) is all additions. A comparison whose edit distance passes 1000 lines stops early (`maxEditLength`) and the hunk falls back to the former whole-side rendering, so a huge rewrite cannot stall the page.

## Alternatives considered

**Send classified lines from the host.** A contract change to every `card: 'diff'` producer and to replay of stored results, for a comparison the client can make from data it already has.

**Trim only the common leading and trailing lines.** Covers the three-line context of a hunk but still misreports an interior unchanged line between two changes in one hunk.

## Consequences

Verified live against `freddie web` with the scripted provider: the `edit` of `line two` to `line 2` under `# Notes` renders `# Notes` as context, `- line two`, `+ line 2` with footer `+1 -1 · 1 file`; the `write` create still renders both lines as additions (`+2 -0`).
