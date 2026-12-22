# @freddie/freddie-harness-claude

The harness `claude`: a turn is one `claude --print` process with `stream-json` input and output, partial messages, and permission requests over the same stream. A later turn continues the conversation with `--resume`.

## Configuration

- `command` (default `[claude]`): the program and its first arguments.
- `passEnv` (default `ANTHROPIC_API_KEY`, `ANTHROPIC_AUTH_TOKEN`, `CLAUDE_CODE_OAUTH_TOKEN`): the credential variables that the process may inherit. A computer where the user signed in with `claude` needs none.

## Permission mode

| Session | Claude Code |
|---|---|
| `read-only` | Asks for every call that changes something. |
| `workspace-write` | Accepts edits in the folder, and runs commands without asking where its own sandbox can hold them; asks for the rest. |
| `danger-full-access` | Every request is allowed by Freddie. |

Its tool `AskUserQuestion` is switched off, because Freddie has no answer for it in the middle of a call; the model asks in its reply instead.

## Saved conversations

`sessions` reads the files of the folder in `~/.claude/projects` (or `$CLAUDE_CONFIG_DIR/projects`), where the interactive program keeps its own too, and takes the first prompt as the title.

## Model Experience

None of its own: the prompt of the turn is the prompt that [`agent-harness`](../agent-harness/README.md) builds, and Claude Code adds its own system prompt, tools and project instructions.

## Known Limitations and Deferred Work

- **Subagents of Claude Code are not shown.** The transcript has the call that started one and its result, not the messages in between.
- **The files of the saved conversations have no published format.** A title that cannot be read leaves its conversation out of the list.
