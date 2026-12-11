# Agent Note: txiki removed; edge.js is the engine

Status: implemented

## Problem

freddie carried a txiki.js engine as a second runtime: its source, shims, build steps and a set of Agent Notes and ledgers that described it. The engine is edge.js now (fx runs on edge.js), and the txiki code was already gone from `packages/util/runtime/src`, leaving the references.

## Decision

- The txiki-specific Agent Notes (`2026-11-18-txiki-*` and `2026-11-19-txiki-*`) are deleted: they describe code that no longer exists.
- Notes and READMEs that mention txiki in passing are reworded to edge.js or to the fx-freddie spec.
- The ledger documents keep one line recording the removal; the sections that describe txiki behaviour are deleted.
- The parity test's dns check uses the runtime's own lookup (`look`) instead of `globalThis.tjs`.

## Witness

- `git grep -i txiki` finds only the ledger lines (one per ledger document) and this note.
- The agent-fx engine test runs on the edge.js path: `fx js --permission-mode auto engine.mjs` reports `agent-fx: 9 cases pass`.
- The runtime's `test/contract-node.js` (an import of the `fx:` scheme under Node) and `test/aliases.js` (the echo server's `node:readline`) fail on the committed tree too; they are not caused by this removal.

## Consequences

- Sections that recorded txiki gaps, probes and parity results are gone from the ledgers; the removal line says so.
