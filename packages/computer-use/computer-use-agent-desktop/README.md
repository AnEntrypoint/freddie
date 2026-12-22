# freddie-computer-use-agent-desktop

The computer-use provider: it reserves `ctx.computerUse` as `agent-desktop` and registers the tool `desktop`, which runs one [agent-desktop](https://github.com/vercel-labs/agent-desktop) command per call. agent-desktop reads windows through the accessibility tree of Linux, macOS or Windows and acts on elements by reference. The program is not a dependency of this package; install it (`npm i -g agent-desktop`) where the tool should work.

```yaml
- id: computer-use-agent-desktop
  name: '@freddie/freddie-computer-use-agent-desktop'
```

Configuration, approval, result format and errors are those of [`freddie-command-tool`](../../subprocess/command-tool/README.md); `command` defaults to `agent-desktop`. The program inherits the display and session-bus variables of the Freddie process.

The package owns no list of desktop commands. The program carries its own guide, matching the installed version, and the description sends the model to it.

## Model Experience

### Tool schema

#### What the model sees

The [`desktop` schema](../../../docs/tool-catalog.md#freddie-computer-use-agent-desktop). The guide enters the chat as a normal tool result when the model reads it.

#### Token effect

Fixed schema cost per request; the guide costs about 5,000 tokens once per chat that reads it.

#### KV Cache effect

Prefix-stable while the plugin stays mounted; results are append-only.

## Known Limitations and Deferred Work

- **Shared desktop.** Chats operate the same desktop and can disturb each other; nothing coordinates them.
- **Screenshots are files.** `screenshot <path>` writes a PNG; the model opens it with `read_image`, which needs an image-capable model route.
- **Every chat has the tool.** The provider slot is exclusive to the process, so the row belongs to the host composition and every agent preset sees `desktop`.
