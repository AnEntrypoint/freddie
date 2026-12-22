# freddie-command-tool

Makes one model-facing tool from a command-line program that already is an agent interface: it has a guide for models, one command per call, and text or JSON answers. The browser-use provider uses it. The approval rule is an export of its own, which the computer-use provider shares.

It is a **library, not a service or plugin**: the calling plugin's `ctx` owns every registration.

## Surface

```js
import { commandConfig, registerCommandTool } from '@freddie/freddie-command-tool'

export const inject = ['sandboxPolicy', 'subprocess', 'tools']
export const Config = commandConfig('agent-browser')

export function apply(ctx, config) {
  registerCommandTool(ctx, config, { row: name, name: 'browser', description, environment: exec => ({}) })
}
```

- `commandConfig(command)` returns the Config schema below, with `command` as the default program.
- `registerCommandTool(ctx, config, { row, name, description, environment })` registers the tool `name` and its approval gate. `row` is the plugin name that the missing-program error points to. `environment(exec)` returns variables to add to the program's environment for this call.
- `askOutsideSandbox(ctx, tool, what)` registers only the approval gate for the tool named `tool`; `what` begins the sentence the user reads, for example `agent-browser acts`.

| Key | Default | Meaning |
|---|---|---|
| `command` | the caller's default | Program name looked up on `PATH`, or an absolute path. |
| `timeoutMs` | `120000` | Tool-call budget, enforced by [`freddie-timeout-guard`](../../guard/timeout-guard/README.md). |
| `maxOutputBytes` | `1048576` | Largest answer kept from stdout, and from stderr. A longer answer is an error, never a cut one. |
| `graceMs` | `3000` | Time between the stop request and the kill when a call is cancelled. |

The tool takes `args`, one command's arguments, one per item; no shell reads them. The program runs in the chat's working folder. The canonical value is `{ exitCode, output, stderr }`. A non-zero exit is an answer, not a tool error, because these programs explain a failed command in their output.

**Approval.** The program acts outside Freddie's file sandbox, so a `tools/pre-execute` listener turns an allowed call into an `ask` unless the chat's sandbox mode is `danger-full-access`. A session with no approval channel, such as a headless run in `workspace-write`, denies the call.

**Rendering.** The call and its result use the `terminal` card: the command line as the title, the answer as the output, and the exit code.

## Model Experience

### Tool result

#### What the model sees

The program's stdout. When they are not empty, a `[stderr]` section and `[exit code: <n>]` for a non-zero exit follow on their own lines; an empty answer reads `(no output)`. Errors:

```text
Error: <command> is not installed on this computer: <reason>; install it, or set `command` in the config of the <row> row
Error: <command> answered with more than <maxOutputBytes> bytes; ask for a smaller part
Error: <command> was stopped by <signal>
```

#### Token effect

Data-dependent, bounded by `maxOutputBytes` and by the deployment's spill policy.

#### KV Cache effect

Append-only; results follow the reusable request prefix.

## Known Limitations and Deferred Work

- **No streaming.** The answer appears when the command ends; these programs answer in one piece.
- **Calls of one tool never overlap.** Most commands change the screen or the page, so the scheduler runs them in order.
