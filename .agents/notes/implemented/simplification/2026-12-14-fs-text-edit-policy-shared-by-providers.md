# Agent Note: the filesystem text-edit policy is shared by providers

Status: implemented

## Problem

`LocalFileSystem` and the page host's `ThebirdFileSystem` (thebird's `web/freddie/plugins.js`) both implement `writeText` and `editText`. The guards (not a regular file, `createIfAbsent` onto an existing file, `replaceIfVersion` against a stale or missing target, a stale edit guard), the literal-edit match rules (empty search, no match, several matches) and the line-ending handling were written twice, with the same error codes and messages. The guards, the matcher and the line-ending helpers are pure functions of an `FsInfo`, an expectation and a display path, yet they lived inside `fs-local/src/fsio.js` next to Node file handles, so a provider over another storage had to copy them.

## Decision

- `@freddie/freddie-fs` owns the policy in `src/text-edit.js`, exported from the package index: `assertWritable(existing, expected, displayPath)`, `assertEditable(existing, expected, displayPath)`, `applyLiteralEdit`, `normalizeLineEndings`, `detectLineEndings` and `restoreLineEndings`. `existing` is `{ type, version }` or absent, the shape `stat` returns.
- `LocalFileSystem` calls the two assertions and imports the helpers from the seam package; `fsio.js` keeps only I/O. Errors, codes and messages are unchanged.
- A provider over any storage composes `stat`, a text read and a write with these functions and owns nothing else about mutation policy. The per-target lock and atomic publication stay provider concerns.

## Alternatives considered

**Import `applyLiteralEdit` from `@freddie/freddie-fs-local/src/fsio.js`.** It works, but pulls the Node file-handle code and the runtime `fs` bindings into every non-local provider's bundle.

**A `PrimitiveFileSystem` base class that implements every method over a few primitives.** Locks, atomic writes and diff-basis reads differ per provider; a base class would force the local provider's shape on the others. The pure policy is the part that is genuinely identical.

**Leave the copy in thebird.** Two copies of the same refusal messages drift: the tool layer matches on codes and the model reads the messages.

## Consequences

- One definition of the guard order and messages. A line-ending detail the page copy handled differently (a mixed-ending file with a CRLF majority in its first 4096 characters) now follows the local provider.
- `freddie-fs` gains a source file, listed in `plugins.manifest.json`.

## Verification

A Node script drove `LocalFileSystem` through create, guarded replace, stale edit, directory targets, no-match, ambiguous and CRLF edits before and after the move and printed identical codes, messages and file bytes. thebird's `test/freddie-fs.test.mjs` runs the same scenarios against the bundled page provider, and a live Chromium page (web-xfce Freddie UI over thebird) wrote, read and edited files through it.
