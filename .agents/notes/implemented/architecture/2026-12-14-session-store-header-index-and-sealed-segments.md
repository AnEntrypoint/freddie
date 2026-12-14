# Agent Note: Session store header index and sealed segments

Status: implemented

## Problem

Two costs grew with the number and age of sessions in a JSONL root.

- **Discovery.** `list`, `listSnapshots`, the startup encoding check and every lookup by id walked the tree: `findLog` read every project directory and statted two paths in each, and listing opened and decoded the header frame of every log. Measured with the real backend (2,000 sessions): 1.5 s per `list`, 1.6 s per `listSnapshots`, 101 ms per lookup across 200 projects, and 50 ms per `create` there, against 4 ms with one project. Session search reconciles through `listSnapshots`, so every query paid the same scan.
- **Bytes.** Each durable append batch is its own zstd frame at the default level, so no frame sees another's bytes. A request header (up to 70 KB raw: system prompt and tool schemas) is appended on every initial, resume and change event and costs a full copy each time; tool-result text repeats across batches too. A synthetic 2,000-turn session (34 MB raw, built from real event shapes and repository files) stored as 13.3 MB in per-batch frames.

## Decision

### Header index

`<root>/.header-index.zstd` is a derived, disposable zstd-frame file of `{ k: "<project>/<session dir>", c: compression, h: header, s?: sealed size }` records, appended by the writer-lock holder. `ensureRootEncoding` loads it, reads only the directory names (one `readdir` per project) and reads headers for directories it does not know, drops entries whose directory is gone, rejects an opposite-suffix artifact and a duplicate id as before, and compacts when more than 32 frames accumulated. `findLog` and `listArtifacts` answer from memory; `materialize` registers the new session. A torn tail is truncated and an unreadable file is discarded and rebuilt from the scan, so correctness never depends on it. Headers are immutable, so a directory name keyed to its header cannot go stale except by external delete and recreate under the same id, which the next startup reconciliation repairs.

Measured after the change (same backend, 2,000 sessions over 200 projects): `list` 2 ms, `listSnapshots` 37 ms (64 concurrent stats), lookup 3 to 17 ms, `create` 10 times faster, restart plus first list 14 ms for 3,000 sessions once compacted.

### Sealed segments

After `sealIdleMs` (default 60 s, `0` disables) without an append, and in a background sweep after startup for logs the index does not mark sealed, the backend rewrites a log as the untouched header frame followed by big zstd frames (level 12, 8 MiB window, long-distance matching, checksum), grouped up to 16 MiB of plaintext. The rewrite runs inside the session's serialized operation queue, verifies a SHA-256 of the decoded plaintext against the original before an atomic rename, fsyncs the directory, and is skipped when it saves less than 5% or the tail is torn. The decoded stream is byte-identical, so `SESSION_FORMAT_VERSION` is unchanged and any reader of concatenated frames works. The first append in a process clears the index's sealed mark so a crash before the next seal is found again by the sweep. Measured on the synthetic 400-turn log (6.8 MB raw): per-batch 2,657 KB, one level-3 frame 1,115 KB, level 12 830 KB, level 19 739 KB at ten times the time.

## Rejected

- **msgpackr.** After compression it matched JSON within 0.2% (2,685 KB against 2,682 KB at 2,000 turns) and costs greppable logs and every export reader.
- **Brotli.** 28% smaller than level 12 at best (1,929 KB) but 33 s against 0.9 s for the 34 MB log, a new frame format for every decoder, and slower decode.
- **Level 19 or a larger window.** 11% smaller than level 12 for ten times the CPU.
- **Rewriting on every N batches.** Quadratic rewrite cost; idle and startup sealing touch each log once per quiet period.
- **Date-sharded session directories.** A larger layout break with no benefit once discovery no longer walks the tree.
- **Per-project indexes.** `findLog` has only an id, so it would still visit every project.

## Gave up

- A sealed log changes inode and size on rewrite, so readers' prepared-session revisions invalidate once.
- The index trusts directory names between startups; an external delete is noticed at the next start.
- Full-text session search still stores every event's text in SQLite FTS5 and indexes tool-result bodies unbounded; capping indexed text per event is open and was not verifiable here because the libsql client is unreachable.
