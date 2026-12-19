# Agent Note: Headless reports every unfinished turn on stderr

Status: implemented

## Problem

`freddie --profile headless` wrote the last assistant text plus a newline to stdout unconditionally, so a failed run left a blank line on stdout. Only an `error` turn end wrote to stderr: a `max-tokens` ending exited 1 with stderr empty, so a script saw a failure with no explanation, and `blocked`, `aborted` and `interrupted` were equally silent.

## Decision

Stdout carries only assistant text and stays empty when there is none. Every final turn-end reason other than `completed` writes one `freddie: <kind>: …` line to stderr and exits 1; `TurnEndReasonMap` is merge-extensible, so an unknown kind falls through to a line naming it.

## Alternatives considered

**Suppress the partial text of a `max-tokens` reply.** The partial reply is the model's real output and a caller may still want it; the stderr line and exit code already mark it incomplete.

## Consequences

Verified live with a scripted provider: an HTTP 400 run printed `""` on stdout (was `"\n"`) and its error line on stderr; a `finish_reason: length` run with no text printed `""` on stdout (was `"\n"`) and `freddie: max-tokens: …` on stderr (was empty), exit 1; a completed run still printed its text and exited 0 with stderr empty.
