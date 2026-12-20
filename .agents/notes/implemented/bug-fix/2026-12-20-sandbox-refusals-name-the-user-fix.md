# Agent Note: Sandbox refusals name the fix a user can apply

Status: implemented

## Problem

On a host with no sandbox backend, the default `workspace-write` mode refuses every bash command. The refusal ended with `otherwise switch the consumer to danger-full-access`. "Consumer" is this codebase's seam vocabulary, not a user-facing term, and nothing said how to switch. A real headless model relayed it verbatim to the user as "switch the consumer to danger-full-access (the error's own suggestion)" without being able to say how. Its escalation retry then failed with `requires approval, but no approval channel is available`, which did not say the command had not run or that another retry would fail the same way.

## Decision

`SandboxUnavailableError` states that the command did not run and why, then gives the fixes: install bubblewrap or use a Landlock-enforcing kernel (Linux), make sandbox-exec usable (macOS), or switch the session to the danger-full-access permission mode, naming `FREDDIE_PERMISSION_MODE=danger-full-access` at launch. An escalation whose approval is `unavailable` says the session has no approval channel to ask the user, that the command or operation did not run, and that retrying with `sandbox_permissions` fails the same way.

## Alternatives considered

**A config field for the remedy text.** Every shipped profile reads the permission mode from `FREDDIE_PERMISSION_MODE`, so one fixed text is correct today; a deployment that changes the launcher can still replace the plugin.

**Hide the escalation hint when no approval channel exists.** The approval service decides availability per request; tools cannot know in advance that a request will find no answerer.

## Consequences

A model on a sandbox-less host tells the user the exact setting to change. Verified live in `freddie --profile headless` on this host, which has no sandbox backend: before, the final answer told the user to "switch the consumer to danger-full-access"; after, it told them to start Freddie with `FREDDIE_PERMISSION_MODE=danger-full-access`, install bubblewrap or a Landlock kernel, or enable an approval channel, and that it did not work around the refusal. `test/policy-witness-fixture.json` is re-recorded with the new texts.
