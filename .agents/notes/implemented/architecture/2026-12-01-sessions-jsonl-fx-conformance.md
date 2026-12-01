# Sessions on fx: the jsonl store runs its conformance suite on fx a32a2e75

- packages/session/session-persistence-jsonl/test/fx-conformance.mjs runs the same conformance cases as conformance.js under fx js (fx-conformance-child.mjs is the crash child). The Node conformance.js stays: the Node runtime still persists sessions through this store.
- Changes in the store, each correct on Node too:
  - readFirstLine reads with the runtime's readSync on the handle's fd and an explicit position. fx's FileHandle has no read method, so listing every session returned nothing.
  - Decodes of bytes read or sliced from fx use Buffer.from(...).toString('utf8'). fx returns a Uint8Array from readFile without an encoding, and Uint8Array.toString prints the byte list.
- fx gaps the twin works around (fx to fix):
  - fx js passes no script arguments: process.argv is the binary and the file. The crash child takes its root and payload from CONFORMANCE_ROOT and CONFORMANCE_PAYLOAD.
  - A child that kills itself with SIGKILL is reported by spawnSync as signal 9 (or status 9), where Node reports signal 'SIGKILL'. The twin accepts either.
- Repros: /workspace/tmp/freddie-item1/append-async.js (FileHandle append), readsync-probe.js (positional readSync works), handle-probe.js (FileHandle methods).
- Not covered: the fx store's own conformance is the fx side of the same suite; the freddie session-log writer on fx still runs through appendFile.
