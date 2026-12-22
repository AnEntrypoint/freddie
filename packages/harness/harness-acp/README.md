# @freddie/freddie-harness-acp

A harness for any agent that speaks version 1 of the [Agent Client Protocol](https://agentclientprotocol.com) over stdio. One plugin row is one harness, so a deployment can mount the package several times. The base bundle has the row `harness-opencode`, which runs `opencode acp`.

## Configuration

- `name`, `title`, `command` (required): the id, the text for people, and the program with its arguments.
- `passEnv` (default none): the credential variables that the process may inherit.
- `sandboxEnv` (default empty): variables to set for each permission mode, `read-only`, `workspace-write` and `danger-full-access`. The protocol has no permission mode, so this is how an agent hears of it. The opencode row sets `OPENCODE_PERMISSION`.

Another agent is one more row and an agent preset with the same id:

```yaml
- insert:
    - id: harness-goose
      name: '@freddie/freddie-harness-acp'
      config: { name: goose, title: Goose, command: [goose, acp] }
```

## Behavior

Freddie offers the agent no file system and no terminal, so the agent uses its own. A permission request becomes a Freddie approval and is answered with the option that allows or rejects this one call. A conversation continues through `session/resume`, or `session/load` where the agent has only that; what the agent replays while it loads is not written to the log again. `sessions` is `session/list`.

## Model Experience

None of its own: the prompt of the turn is the prompt that [`agent-harness`](../agent-harness/README.md) builds, and the agent adds its own system prompt, tools and project instructions.

## Known Limitations and Deferred Work

- **An agent without `sandboxEnv` decides by itself what it asks.** The approvals of Freddie cover only the calls that the agent asks about.
- **No token counts.** The protocol reports none for a turn.
