# Agent Note: the bash description defers to the host's statement

Status: implemented

## Problem

The previous wording ("do not rely on variables or functions surviving between calls, since whether they do depends on the host shell") was accurate but read as "fresh shell, no state". A page-host audit found the model then avoided exports and variables that work there (exports and variables persist for the page load, the directory resets, functions and options last one call), while Node hosts differ again (`tool-bash-persistent` keeps one shell, `tool-bash` spawns one per call).

## Decision

The description says only what holds on every host and points at the authority for the rest: every call starts in `workdir`, so `cd` never carries over; whether shell variables persist depends on the host, so the model relies on the host's own statement (a system-prompt section when the host differs, as the page host's `thebird:shell` section is) and otherwise puts what a later call needs in files or re-exports it. Functions and options are no longer named: the host statement covers them.

## Alternatives considered

**A per-host description.** Still rejected, as in [the earlier note](2026-12-14-bash-description-states-what-persists.md): descriptions sit in the cached tool prefix and the host shell is not this package's to describe.

**Telling the model variables persist.** True on the page host and `tool-bash-persistent`, false for per-call local shells; a wrong default costs a failed command, so the sentence defers instead.

## Consequences

`docs/tool-catalog.md` carries the same sentence; no snapshot or pinned copy of the old text exists in the repository (searched for the old sentence).
