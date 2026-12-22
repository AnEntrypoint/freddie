# freddie-browser-use-agent-browser

The browser-use provider: it reserves `ctx.browserUse` as `agent-browser` and registers the tool `browser`, which runs one [agent-browser](https://github.com/vercel-labs/agent-browser) command per call. agent-browser drives Chromium (or a browser reached with `connect`) and answers with the page's accessibility tree and element references. The program is not a dependency of this package; install it (`npm i -g agent-browser`, then `agent-browser install` for a browser) where the tool should work.

```yaml
- id: browser-use-agent-browser
  name: '@freddie/freddie-browser-use-agent-browser'
```

Configuration, approval, result format and errors are those of [`freddie-command-tool`](../../subprocess/command-tool/README.md); `command` defaults to `agent-browser`. Browser choice and launch options come from agent-browser's own configuration file and `AGENT_BROWSER_*` variables.

Each chat gets its own browser: the tool sets `AGENT_BROWSER_SESSION` to the session id. The browser stays open between calls and closes with `close`, or by itself after agent-browser's idle time of one hour.

The package owns no list of browser commands. The program carries its own guide, matching the installed version, and the description sends the model to it.

## Model Experience

### Tool schema

#### What the model sees

The [`browser` schema](../../../docs/tool-catalog.md#freddie-browser-use-agent-browser). The guide enters the chat as a normal tool result when the model reads it.

#### Token effect

Fixed schema cost per request; the guide costs about 5,000 tokens once per chat that reads it.

#### KV Cache effect

Prefix-stable while the plugin stays mounted; results are append-only.

## Known Limitations and Deferred Work

- **The browser outlives the chat.** Closing or deleting a chat does not close its browser; agent-browser's idle time does.
- **Every chat has the tool.** The provider slot is exclusive to the process, so the row belongs to the host composition and every agent preset sees `browser`.
