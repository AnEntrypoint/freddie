# Agent Note: Storage units append a journal instead of rewriting the file

Status: implemented

## Problem

Every write to a storage unit (workspace, projection cache, session artifacts, message feedback) serialized the whole unit as pretty-printed JSON, wrote a temp file, fsynced and renamed it. Cost per write grew with the unit and total cost grew quadratically: filling 6,000 records took 126 s, a single put took 45 ms at that size, and the file was 6.7 MB.

## Decision

A unit is a compact JSON snapshot plus an append-only journal of absolute operations. A write appends and fsyncs one line (0.4 ms at 6,000 records, 188 ms to fill 500). The journal compacts into a new snapshot when it outgrows the larger of 1 MiB and the snapshot, and at close from 64 KiB. Operations are absolute and ordered, so replaying a journal over a snapshot that already holds it is idempotent, which makes the compaction order (snapshot rename, then journal truncate) crash safe without a sequence number. A torn final line is dropped and truncated; the pretty snapshot format loads unchanged. Fill time for 6,000 records dropped to 1.4 s and the snapshot to 3.8 MB.

## Rejected

- **Debouncing whole-file writes.** Delays durability that callers rely on once a call resolves, and still costs O(unit) per flush.
- **SQLite or another embedded database.** The libsql client is not reachable in every environment this runs in, and the data is small records with one writer.
- **Sharding a unit into a file per record.** Turns one fsync into one directory entry per record and makes `loadAll` a directory walk.

## Gave up

- A unit is now two files; tools reading `<unit>.json` alone see the last compaction, not the latest writes.
- Pretty-printed snapshots are gone, so an operator reads them through `jq`.
