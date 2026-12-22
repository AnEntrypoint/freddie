# @freddie/freddie-harness

`ctx.harnesses` is the registry of the coding agents of other makers that this deployment can run a turn in. The base bundle mounts it with its providers; a harness that is not installed costs nothing until something asks for it.

## Service API

| Method | Behavior |
|---|---|
| `register(harness)` | Adds a harness for the lifetime of the calling fiber and returns the disposer. A second harness with the same name fails with `HARNESS_TAKEN`. |
| `get(name)` | The harness, or `UNKNOWN_HARNESS` with the names that exist. |
| `list()` | `[{name, title, installed, problem?}]`; `installed` says whether the program resolves on this computer now, and `problem` says why not. |
| `programOf(harness, signal)` | The absolute path of the program, or `NOT_INSTALLED` with what to do. |
| `open(harness, {args, dir, env, signal})` | Starts the program in `dir` through `ctx.subprocess` and returns its `LineProcess`. The abort signal stops the whole process tree. |

Every failure is a `HarnessError` with a `code`: the ones above, `PROTOCOL` (a line that is not JSON or a protocol version that does not fit), `ENDED` (the process ended before its turn did, with its exit code and the start of its stderr), `REFUSED` (the harness answered a request with an error), `TURN_FAILED`, `TEXT_ONLY`, `NO_RESUME`, `NO_LIST`, `NO_MODEL_CHOICE` and `NO_SANDBOX_POLICY`.

## Harness contract

A provider registers an object:

| Member | Meaning |
|---|---|
| `name`, `title` | The id that presets and backends use, and the text for people. |
| `command` | The program and its first arguments. The program is a name on `PATH` or an absolute path. |
| `passEnv` | Names of the credential variables that the process may inherit. The subprocess service removes every other credential. |
| `run({dir, id, model, prompt, sandbox, signal, sink})` | Runs one turn in a new process and resolves with `{kind: 'completed' \| 'max-tokens'}` when it ends. `id` continues a conversation; without it the harness starts one. `sandbox` is the permission mode of the session. |
| `sessions({dir, limit, signal})` | The saved conversations of a folder, newest first: `[{id, title, at?}]`. |

The turn reports to `sink` in the order of the harness: `entered(id)` once the harness took the prompt, `text(kind, delta)` with kind `text` or `reasoning`, `message()` at the end of one assistant message, `calls([{id, name, input}])`, `result({id, text, isError})`, `usage(usage)`, and `approve({callId, toolName, reason})`, which resolves to whether the call may run.

`JsonRpc(process, {answer, notified})` is the JSON-RPC client that the Codex and Agent Client Protocol providers share.

## The `harness/session` event

`{harness, id}`, `ignorable: true`. It says that the conversation `id` of that harness has every user message before it. `enterConversation(session, {harness, id})` appends it and `conversationOf(events, harness)` reads it back: the conversation id, and the user messages after it, which the harness has not received yet. A prompt that never reached the harness is therefore part of the next one.

## Configuration

`graceMs` (default 5000) is the time a process has to end by itself after its turn and between the stop request and the kill. `maxErrorBytes` (default 8192) is how much of its stderr an error quotes.

## Model Experience

None: the package starts processes and carries lines. What a model sees is in [`agent-harness`](../agent-harness/README.md).

## Known Limitations and Deferred Work

- **One process per turn.** The process starts with the turn and ends with it, so each turn pays the start of the program, and nothing of a harness runs between turns.
- **A harness needs a machine interface.** Freebuff has only its terminal interface, so there is no provider for it.
- **Harnesses run on this computer.** There is no transport to a harness on another one.
- **A `.cmd` file cannot be started on Windows**, because the subprocess service uses no shell. Name the script instead, for example `command: [node, 'C:\\…\\@openai\\codex\\bin\\codex.js']`.
