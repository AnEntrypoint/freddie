# Agent Note: superagent tools run in parallel, so stop can reach a busy peer

Status: implemented

## Problem

A dispatcher check reported that `stop` on a busy peer and a send to a busy peer could not be exercised: `instruct` waits for the peer's turn, and every superagent tool was exclusive, so a root could never issue `stop` while its own `instruct` was waiting. The `BUSY` and running-`stop` paths in `freddie-superagent` were reachable only when the user typed into the peer.

## Decision

`tool-superagent` marks every tool except `start` concurrency-safe (`isConcurrencySafe`). The read-only tools and `stop` touch no shared state beyond the peer table, `instruct` is guarded by the peer's own `running` status (`BUSY`), and `start` keeps the barrier so its folder check and registration cannot interleave. The alternative, a separate non-blocking `send`, was rejected: the root already has the interrupt it needs, and a second send verb duplicates `instruct`.

## Verification

`test/freddie-superagent-host.test.mjs` in thebird, "a superagent root cannot instruct a busy peer, and stop interrupts the turn that is running", boots the vendored host with a gated bash and sends `instruct`, a second `instruct` and `stop` for one peer in a single assistant message: the second answers busy, `stop` reports it stopped the running turn, and the peer is idle afterwards. Before the change the same script never finished: the first `instruct` waited alone behind the exclusive barrier.
