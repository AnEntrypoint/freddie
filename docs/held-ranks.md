# freddie queue: what the held ranks wait on

Written 2026-11-25 from freddie's ranked list (docs/PENDING_VALIDATION.md, rank 9 closed at 959d013b). Nothing below is started. Ranks 4 to 6 wait on fx; ranks 10 and 11 wait on the owner. Standing rules: /workspace/hyperagent/docs/peer-rules.md.

Ledger: the txiki engine was removed; edge.js is the engine. Txiki-specific sections and lines were deleted with the removal; this line is the record.

## Rank 11: tooling node: imports, 96 in 29 files (owner decision)

Decision for the owner: whether the tooling keeps its exemption for node: imports, or depends on the runtime seam instead.

## Update 2026-11-25 after fx's answers (queue/fx.md, items 1 to 11)

- Rank 4: held. fx:host provides 13 of 25 rows; SQLite, pty, watch and the server side of networking are not provided (item 1); the HTTP and WebSocket server and the Anthropic endpoint are not built (item 2); the loader is not built (item 4). The adapter itself now runs against the live host; the runtime rewrite does not.
- Rank 5: held. fx js is not built (item 3), the loader and reload are not built (item 4), the server is not built (item 2), and `fx freddie <profile>` is not built.
- Rank 6: the adapter rows are written against fx's verb table (item 5, 61c4d3b8). The Stage 5 cuts are held: the sessions cut on item 8 (journal), the subagent cut on item 9 (background task), and the permission and sandbox cut on item 6 (its file-mutation change is uncommitted in fx).
- Rank 10 and rank 11: unchanged, held on the owner.

## Update 2026-11-27 (fx at 41342734)

- fx js is in fx's tree: `fx js <file>` runs an ES module from disk (alias of run-code, commit 80114b08; on main). The adapter's live check runs through it: `fx js packages/host/host-adapter/scripts/fx-live-check.mjs` gives 11 of 11 checks ok, 13 register, 12 gaps, 0 absent, 8 unknown. This is the Stage 1 part of rank 5 item 1.
- fx:host is unchanged in its rows: 13 provided, 12 gaps (src/core/runcode/host_module.zig). The capability list is still the 15-name list the adapter reads. fetch is now a global in fx's runtime (e23eadd1, 93859694), not an fx:host row, so the adapter's net.fetch gap stays.
- Still waiting on fx: the rows for proc.spawn streams, fetch streaming, serve and WebSocket, watch, dns, pty and sqlite; the 12 gap modules that the runtime imports; the loader (stage 3); the server and the Anthropic endpoint.
- Nothing in the freddie queue is reachable without those rows, and the adapter's table-driven shape and tool rows over the verb table are already in place (rank 6 item 1 and the adapter entry).

## Update 2026-11-27 (fx at 038775c9, Stage 2 on origin)

- The fx:host rows the adapter waited on are in the binary built at 16:15 from origin (host.modules now also has serve, pty, sqlite and dns/promises; fs.watch is a member of fs; 46 host verbs, 47 tools). The adapter's table now registers 18 of 25 rows (was 13 of 25). Gaps left: net.fetch, net.tls, net.ws, the agent rows, loader and reload.
- Witnesses: fx-live-check (11 original checks plus serve listening and accepting, all ok, `fx run-code` against the 16:15 binary); adapter tests 12 of 12; fixture check 46 verbs and 48 tool names; red checks (net.server turned into a gap, watch verb removed) both fail and restore byte-identical.
- fx's published verb table (docs/verb-table.md at origin) still lists 22 verbs; the binary has 46. The verb fixture is taken from the binary.
- The serve row exposes no close: fx's serve returns { port, accept } (its own gap: no keep-alive). The pty row exposes only spawn (no resize or kill, fx's known gap). The loader-dependent rows stay queued.
