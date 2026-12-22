# @freddie/freddie-harness-codex

The harness `codex`: a turn is one `codex app-server` process that Freddie drives with JSON-RPC over stdio (`thread/start` or `thread/resume`, then `turn/start`).

## Configuration

- `command` (default `[codex]`): the program and its first arguments; `app-server` follows them.
- `passEnv` (default `OPENAI_API_KEY`, `CODEX_API_KEY`): the credential variables that the process may inherit. A computer where the user signed in with `codex login` needs none.

## Permission mode

The Codex sandbox gets the permission mode of the session under the same name (`read-only`, `workspace-write`, `danger-full-access`). Codex asks when a command needs more than its sandbox gives, except in `danger-full-access`, where it never asks.

## Saved conversations

`sessions` is `thread/list` for the folder, limited to the conversations that a person or a program started, without those of Codex's own subagents.

## Model Experience

None of its own: the prompt of the turn is the prompt that [`agent-harness`](../agent-harness/README.md) builds, and Codex adds its own system prompt, tools and project instructions.

## Known Limitations and Deferred Work

- **Requests other than approvals are refused.** Codex can ask its client to answer a question of a tool or to fetch a token; Freddie answers that it does not support them.
- **A file change is shown as the list of its changes**, in the call `apply_patch`, not as a diff card.
