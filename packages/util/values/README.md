# freddie-values

Duplicate-install-safe closed-union, record/error/positive-number check, lossless-JSON, deep-freeze, and weak-map-with-values helpers shared across packages with no reason to depend on each other. `assertNever` and `deepFreeze` were independently re-implemented in over a dozen packages (`@freddie/freddie-llm`, `client/runtime`, `compaction`, `settings`, and more); `isJsonValue`/`snapshotJsonValue` existed byte-identically in both `@freddie/freddie-llm`'s dependency graph and `@freddie/freddie-session`. `@freddie/freddie-llm` and `@freddie/freddie-session` now re-export the `assertNever`/`deepFreeze`/`isJsonValue`/`snapshotJsonValue` here rather than defining their own; the other duplicates are unmigrated (see Known Limitations).

## Surface

```js
import {
  assertNever, assertPositiveFinite, assertPositiveInteger, deepEqualJson, deepFreeze, isENOENT, isJsonValue,
  isRecord, messageOf, snapshotJsonValue, WeakMapWithValues,
} from '@freddie/freddie-values'

function describe(shape) {
  switch (shape.kind) {
    case 'circle': return 'round'
    case 'square': return 'square'
    default: return assertNever(shape, 'describe')
  }
}

isJsonValue({ a: 1, b: [1, 'x', null] }) // true
isJsonValue(new Map()) // false — not lossless JSON
const detached = snapshotJsonValue({ a: { b: 1 } }) // deep copy, one read per property
deepEqualJson({ a: [1, 2] }, { a: [1, 2] }) // true
deepFreeze(request) // freezes every reachable object except AbortSignal

const owners = new WeakMapWithValues()
owners.set(session, handle)
owners.values // live Set of every currently associated handle
```

- **`assertNever(value, context?)`** always throws, with the offending value JSON-rendered (or `String()`-rendered when it isn't serializable) in the message. Use it at the default branch of a **closed** union — one that cannot gain valid unknown members from a plugin — so a new variant fails at the call site instead of silently falling through. Declaration-merged unions (session events, content blocks) must not use it; they handle known variants and fall through explicitly.
- **`isRecord(value)`** is true for a non-null object that is not an array (class instances and null-prototype objects included); `isPlainRecord` is the stricter prototype-checked form. **`messageOf(error)`** is `error.message` for an `Error` and `String(error)` otherwise. **`isENOENT(error)`** is `error?.code === 'ENOENT'`.
- **`assertPositiveInteger(owner, name, value)`** and **`assertPositiveFinite(owner, name, value)`** throw `Error("<owner>: <name> must be a positive integer")` or `"... must be a positive finite number"`; `owner` is the calling package's short name so the config error still names its source.
- **`isJsonValue`/`snapshotJsonValue`** validate the same lossless-JSON boundary: ordinary arrays, plain or null-prototype objects, and JSON scalars, iteratively (no call-stack depth cap), rejecting sparse, cyclic, exotic-prototype, negative-zero, and non-finite values. `snapshotJsonValue` reads each property exactly once so a stateful getter cannot change between validation and copying; `isJsonValue` runs getters but does not detach, so persistence boundaries use the snapshotter.
- **`deepEqualJson`** compares two JSON-compatible values structurally (recursive, not cycle-safe — only call it on values `isJsonValue` already accepted).
- **`deepFreeze`** freezes an object graph in place iteratively, guarding cycles, while deliberately leaving live `AbortSignal` objects mutable because freezing one breaks its consumer's ability to observe abort.
- **`WeakMapWithValues`** is a weak-key lookup whose associated values are also available as a strongly retained, live `Set` (`.values`) — for the common case of "look up by key, but also enumerate every currently-associated value." Each value belongs to at most one key; setting a key to a new value drops the old value from the set. The container performs no automatic cleanup — owners `delete`/`clear` at lifecycle end.

## Model Experience

None directly — this is a pure library. Indirectly, `deepFreeze` is what keeps LLM request/config objects immutable after they are built (`@freddie/freddie-llm` re-exports it for that purpose), and `isJsonValue`/`snapshotJsonValue` are what keeps session log events model-visible-only when they losslessly round-trip.

#### KV Cache effect

None; nothing here itself enters a request prefix.

## Known Limitations and Deferred Work

- **Some duplicates stay local because their behaviour differs.** `isRecord` here rejects arrays, so `core/session`'s `chunk-rows.js` (which accepts them) and `scripts/` keep their own; the `assertPositiveInteger` copies with a different message shape or minimum (`compaction-basic`, `compaction-tool-result-pruner`, `session-title/normalize`, `session-query-sqlite`, `skill`, `tool-skill`, `skill-filesystem`), `fs-local`'s `instanceof`-checked `isENOENT`, the `unknown error`/`String(error)` message variants, the message-specific `assertNever` in `command-goal`, `command-compact` and `webserver`, and the `abortError` and `formatDuration` helpers are not interchangeable. `client/runtime`, `compaction-basic`, `settings-file`, `token-meter` and several UI packages may still carry independent `deepFreeze` copies.
- **`deepEqualJson` is recursive, not iterative** — unlike the other traversal helpers here, a pathologically deep JSON value could exhaust the call stack. Ported as-is from the upstream primitive this matches; make it iterative if a caller needs unbounded depth.
