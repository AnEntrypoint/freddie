# AGENTS.md — compaction

## Rationale

## Compaction contracts
- The durable `compaction/start` marker is the compaction lock until one `compaction/end`; a failed close deliberately leaves the unmatched start detectable. Ranges are surface positions, not seq order, and both edges must be tool-pairing balanced (`toolPairingBalancedBefore/After`).
- The replacement user message must use `compactCheckpointSource` with the transaction's `CompactionId`. `checkpoint.js` stays free of cordis imports so client/wire code can name the source.
- compaction-basic sends its summarization directive as the FINAL user message after the replayed system prompt, tools, and messages so the provider KV prefix cache is reused; `summarize()` is the only subclass hook.
- compaction-tool-result-pruner slices text by code point (no surrogate splits; grapheme clusters may still split).
- Rationale: .agents/notes/implemented/feature/2026-06-18-compaction-capability-seam.md
