# AGENTS.md — session-query-sqlite

## Rationale

- `src/index.js` `STABLE_OBSERVATION_ATTEMPTS = 2`: one transient source change gets a retry; repeated churn fails rather than monopolizing the queue. The constructor passes the resolved config into `super` in one expression because it resolves before the base constructor registers `ctx.sessionQuery`; the same value is kept afterward. A failed open already closed a partially-created handle, so disposal only waits; on a reconciliation failure the original SQLite error stays the actionable cause.
- `src/index.js` reconciliation skips work already shadowed by a live owner: `persistence.inspect()` is non-mutating, so an owner attaching after the check cannot cause crash-repair side effects; the live-membership retry makes the observation live-preferred.
- `src/schema.js`: mutating pragmas apply only after refusing foreign or canonical files; `journalMode` is a validated closed union, never caller-controlled SQL.
- The FTS5 index is a disposable derived read model: incompatible schema versions reset in place, the application id protects unrelated databases, and the file is created exclusively with owner-only permissions. Caller text is quoted as one FTS5 phrase so query syntax stays inert; highlight markers are collision-free and reserved-marker collisions are stripped before MATCH. Under `openAt: 'never'` full-text calls refuse before any normalization so no SQLite handle opens.
