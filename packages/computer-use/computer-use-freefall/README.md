# freddie-computer-use-freefall

The computer-use provider: it reserves `ctx.computerUse` as `freefall` and registers the tool `desktop`. [Freefall](https://github.com/walidboulanouar/freefall) sees the screen, operates programs and checks each action before it runs; this package talks to its owner-only control channel through the client of [`gm-lib`](https://github.com/AnEntrypoint/gm-lib), which owns the tool's operations and schema. Freefall is not a dependency of this package: install the app or the `freefall` program where the tool should work.

```yaml
- id: computer-use-freefall
  name: '@freddie/freddie-computer-use-freefall'
```

| Key | Default | Meaning |
|---|---|---|
| `model`, `provider` | `''` | The model that plans whole tasks (`run_task`) from pictures of the screen. Blank means the default selection of new chats. |
| `mode` | `''` | `dry-run`, `background` or `guide` fixes how Freefall acts. Blank leaves the mode to Freefall and the agent. |
| `decider` | `local` | Freefall's safety checker: `local` works on this computer, a hosted one such as `openai:<model>` sees each planned action. |
| `deciderKeyEnv` | `''` | Credential reference of a hosted checker's key, passed to Freefall under the same name. Without a key Freefall uses `local`. |
| `autoStart` | `true` | Start Freefall when a call needs it and it is not running. |
| `command` | `freefall` | Program name on `PATH`, or an absolute path. |
| `port` | `8765` | Port of Freefall on this computer; it also names the control channel. |
| `startMs` | `120000` | Longest wait for a started Freefall and its first picture. |
| `settleMs` | `1000` | Wait between the last command of `act` and the picture that answers it. |
| `taskWaitMs` | `60000` | Longest wait for a task within one call; the model asks again with `task_status`. |
| `timeoutMs` | `240000` | Tool-call budget, enforced by [`freddie-timeout-guard`](../../guard/timeout-guard/README.md). |
| `maxLogBytes` | `65536` | Program output kept for the error of a failed start. |
| `graceMs` | `3000` | Time between the stop request and the kill of a started Freefall. |

The namespace `computer-use` serves these values as settings; the [Computer use card](../../client/ui-settings-computer-use/README.md) edits those a user owns. `timeoutMs` keeps its composed value until the plugin is mounted again.

**The program.** A Freefall that is already open is used as it is, with its own model and checker. Otherwise `observe`, `act`, `run_task` and `set_mode` start `freefall serve` on the loopback address through `ctx.subprocess`; `stop`, `tasks` and `task_status` never start one. The key of the planning model is resolved through `ctx.agentEngine` at each start and reaches only the environment of that process, never its arguments. A started Freefall ends with Freddie, also after a crash, because it watches its standard input. A changed setting that affects it takes hold at the next call, once no task is running.

**Approval.** Freefall works outside Freddie's file sandbox and its picture goes to the model, so every call, `observe` included, asks through [`askOutsideSandbox`](../../subprocess/command-tool/README.md) unless the chat runs in `danger-full-access`. Freefall's own questions before a risky action stay in Freefall and are the user's to answer. `drive`, which moves the real pointer, is not a value of `mode`: Freefall accepts it only with the consent the user gives there.

**Pictures.** `observe` and `act` answer with a JPEG that is stored as an attachment. A chat model that does not declare image input gets an error from `observe` that names the two ways on, and from `act` the outcome of each command without the picture. When the attachment store scales a large picture down, the answer says by how much to multiply its coordinates.

## Model Experience

### Tool schema

#### What the model sees

The [`desktop` schema](../../../docs/tool-catalog.md#freddie-computer-use-freefall).

#### Token effect

Fixed schema cost per request.

#### KV Cache effect

Prefix-stable while the plugin stays mounted.

### Tool result

#### What the model sees

One line of JSON, and the picture for `observe` and `act`. Errors:

```text
Error: model "<model>" does not declare image input: switch to a model that takes images, or give the whole task to op run_task
Error: Freefall is not installed on this computer: open the Freefall app, or install the program from https://github.com/walidboulanouar/freefall, and set its path in the Computer use card of the settings when it is not on PATH (<reason>)
Error: Freefall is not running: open the Freefall app
Error: the settings of Freddie keep Freefall in mode "<mode>"
Error: Freefall: <reason>
```

#### Token effect

Each picture costs what the model charges for one image and stays in the history.

#### KV Cache effect

Append-only; results follow the reusable request prefix.

## Known Limitations and Deferred Work

- **Shared desktop.** Chats operate the same desktop and can disturb each other; nothing coordinates them, and `stop` stops the tasks of all of them.
- **An abort stops Freefall.** Interrupting a chat during `act` or `run_task` sends `stop`, which also reaches a task that another chat or the user gave to Freefall.
- **Every chat has the tool.** The provider slot is exclusive to the process, so the row belongs to the host composition and every agent preset sees `desktop`.
- **Free text for the model.** The card does not list the models of a provider or check that the named one takes images; a wrong name fails the first task.
