# Agent Note: a session can run its turns in another coding agent

Status: implemented

## Problem

The peers of a superagent root chat were Freddie sessions only, so the one engine behind them was gm-lib's provider client. A user who already has Claude Code, Codex or opencode on the computer, with its own sign-in and plan, could not have a root chat give work to it. The separate `hyperagent` program does that with a terminal multiplexer and a compiled binary, which no desktop build of Freddie can carry.

## Decision

**An outside agent is an engine of an ordinary session, not a second kind of peer.** The loop asks for its engine with the scoped waterfall `agent/engine`; without a listener it is `ctx.agentEngine`, gm-lib's. [`freddie-agent-harness`](../../../../packages/harness/agent-harness/README.md) answers it with an engine that runs the turn in a harness and records what the harness streams as the events of the turn. The session log is then the journal of the peer, and the transcript, approvals, stop, restart, session list, typing into the peer and the superagent tree need no code for it.

- **An engine with a `route` owns its model, prompt and tools.** The loop then assembles none of them and logs a request header with the route alone. Freddie's prompt and tools would describe an agent that is not there.
- **The seam is `ctx.harnesses`.** Its definition is [`freddie-harness`](../../../../packages/harness/harness/README.md), its providers are one package per interface, and its consumers are the engine and the superagent service. A provider talks to the interface that the harness has for programs: `stream-json` for Claude Code, `app-server` for Codex, the Agent Client Protocol for opencode and others. Nothing reads a terminal.
- **One process per turn.** A harness keeps its own conversations on disk, so continuing one costs only the start of the program. Nothing is left running between turns, and a restart of Freddie finds nothing to reconnect.
- **`harness/session` is the only new event.** It names the conversation and says that every user message before it was delivered, so a message that never arrived is sent with the next one.
- **The backend of a peer is an agent preset of the same name.** `start` takes `backend`; the shipped presets `claude`, `codex` and `opencode` each hold one row. The same presets make a direct chat with that agent.
- **`freddie` stays the default backend**, and gm-lib is only the engine of those peers. The tool changes extend gm-lib's `SUPERAGENT_TOOLS` in Freddie, so gm-lib knows nothing of harnesses.
- **`instruct` with `wait: false`** returns at once and the final reply comes as a notice to the root, so the root can have several peers at work. The loop runs the tool calls of one message one at a time, so a waiting `instruct` cannot do that.
- **Permissions follow the session.** Its permission mode goes to the harness, and what the harness asks about becomes an approval.
- **The base bundle mounts every provider.** Presence is checked when a peer is started or a turn runs; a harness that is missing is an error there and nothing at boot.

## Alternatives considered

**Drive the `hyperagent` program over MCP.** It was built first and worked. It needs a compiled binary and a terminal multiplexer on every platform, keeps a second journal beside the session log, and leaves the user with a peer they cannot open or type into.

**A peer kind of its own in the superagent service.** It would repeat the transcript, approvals, stop and resume of a session for each backend.

**The Agent Client Protocol for every harness.** Claude Code and Codex have it only through adapters that wrap the same interfaces, which would be one more program to install.

**A process that stays open for the session.** It saves the start of the program on each turn and permits steering inside one, at the cost of idle processes for every open peer and of reconnecting after a restart.

## Consequences

The provider packages follow interfaces of other makers, which change with their releases. They read only the fields they need and ignore message types they do not know.

`apps/cli/test/superagent-backends.js` runs one root chat with a Freddie peer and three outside peers in the web profile, against `support/harness-stub.mjs`, which speaks the three protocols: start, a missing program, instruct, parallel instructs with notices, status, journal, a restart, saved conversations, a peer that continues one, an approval in the browser, and a stop that ends the process. With `HARNESS_BIN=<folder>` it runs the programs in that folder in place of the stub.

Freebuff has only a terminal interface and a harness on another computer has no transport here, so the port of hyperagent's functions leaves both out.
