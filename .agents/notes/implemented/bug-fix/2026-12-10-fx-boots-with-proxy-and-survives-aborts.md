# Agent Note: fx boots with the proxy set, and a client abort no longer kills it

Status: implemented

## Problem

Under fx, with an HTTPS proxy set, the freddie web server failed at boot: `'node:dns' is not provided by fx:host`. The proxy installer installs an undici global dispatcher, and undici's dispatcher needs `node:dns`, which fx does not provide. Separately, when a client closed a response early (the readiness probe's timeout did this), fx's response write failed with `WriteFailed`; the catch path called `res.destroy()`, which fx's response object does not have, and the TypeError was fatal to the server.

## Decision

- `apps/cli/src/main.js` installs the global proxy only when `fx:host` is absent (`hasModule('fx:host')`). Under fx, freddie's own outbound fetches go direct. Accepted by the dispatcher.
- `packages/host/webserver/src/index.js`: the catch path calls `res.destroy?.()`, so a response without `destroy` ends the request without throwing.

## Witness

- Boot: the fx web server (`zig-out/bin/fx freddie --profile web`) with the proxy variables set serves `/` with 200 (log: `freddie web: http://127.0.0.1:<port>`, no fatal).
- Abort: a probe that times out early leaves the fx server alive (`ALIVE`, zero `fatal` lines).
- Node control: a live capture on the same tree still writes ALPHA, BETA, GAMMA (recorded in `/workspace/tmp/freddie-item1/p22-node/`).

## Consequences

- fx's curl route (gateway `chat_completions`) does not cover freddie's model calls: freddie's provider is passed to fx as a custom provider, which fx's SDK sends through the host `fetch` (`sdk/engine.js`), and that fails with NameServerFailure. The model call on fx therefore still needs fx.
