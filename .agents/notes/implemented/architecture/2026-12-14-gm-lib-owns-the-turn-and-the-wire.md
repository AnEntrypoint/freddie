# Agent Note: gm-lib owns the turn engine and the wire; Freddie references it

Status: implemented

## Problem

Freddie, thebird and web-xfce each carried their own copy of code that gm-lib already owned: a chat-completions client with its own SSE parser, a model-step loop, a scripted fake provider, a JSON-RPC MCP dispatcher, POSIX path and run-event helpers. Copies drifted (three different gm-lib pins, a regex-patched Birdman client) and every behavior change had to be made in several places.

## Decision

- Direction of flow: gm-lib to consumers, never back. gm-lib and Birdman stay leaves with no dependency on the other repositories; nothing in gm-lib imports Freddie.
- gm-lib owns the portable primitives: `callModel` and the provider wire, `defineSources`, `peerEnvironment`, `gm-lib/testing`, `mcpServer`, `posix`, `runEvents`. Freddie owns Cordis services and wraps these as plugins: `agent-gm` pins one gm-lib commit and `@freddie/freddie-llm-gm` provides `ctx.llm` over it.
- One pin: Freddie's `agent-gm`, thebird and web-xfce's gm-events manifest name the same gm-lib commit; a bump moves all three together.
- Birdman owns its page client; consumers vendor it byte for byte from a Birdman commit, with no rewrite step.
- Kept separate on purpose (different contracts, no shared text): `agent-loop` session log versus gm-lib's engine (agent-gm drives gm-lib's `callModel` per step so the session log stays the model-visible truth), permissions, subagents, compaction, instruction and skill loading, file-system edit policy (`@freddie/freddie-fs`, since gm-lib may not import Freddie).

## Not done

- Birdman iframe relay (`birdman-relay.mjs` in web-xfce, `birdman-frame.js` in thebird) should become one Birdman `client/relay.js`; thebird `birdman-browser.js` should become a Birdman tool module consumed by a Freddie `browser-use-birdman` plugin.
- `llm-retry` stays: the runtime, compaction and UI packages depend on it.
- Unused `normalizeApiKey` and `isQuotaExceededError` in `@freddie/freddie-llm`, agent-gm's dead `models` and `protocol` fields, and turn images on the agent-gm path remain open.

## Alternatives considered

**Move Freddie's edit guards into gm-lib.** Rejected: gm-lib's file tools use different errors and no CRLF policy, and Freddie providers need the guards without gm-lib's engine.
**Publish gm-lib to npm instead of pinning by hash.** Reasonable later; a git hash pin needs no registry and gives the same determinism, but a squash merge of the gm-lib PR can orphan the pinned commits.
