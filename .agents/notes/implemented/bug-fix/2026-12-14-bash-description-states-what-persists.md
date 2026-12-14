# Agent Note: the bash description says what carries between calls

Status: implemented

## Problem

`tool-bash` told the model "each call runs in a fresh shell: no state (cwd, variables, functions) persists". A tool audit on the in-page host found that exported variables did persist across calls while the directory reset, so the description was wrong there and the model could not tell which half to trust.

## Decision

The description states only what holds on every host: each call starts in `workdir` (default: the session directory), so `cd` does not carry; variables and functions may or may not survive, depending on the host shell, so the model must not rely on them. The in-page host's own docs record that its engine shell keeps variables.

## Alternatives considered

**A per-host description.** Descriptions are part of the cached tool prefix and the host shells are not a Service Definition detail this package owns; one statement true everywhere is enough for the model's decisions.
