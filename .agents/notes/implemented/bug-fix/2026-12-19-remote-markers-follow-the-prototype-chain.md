# Agent Note: Remote markers follow the prototype chain

Status: implemented

## Problem

The web Client's `@` menu asks `fileReferences/list` for completions, and the server answered HTTP 404, so file references never appeared. `@freddie/freddie-file-reference` marks `list` with `@Remote` on `FileReferenceService`, while the web bundle registers the `LocalFileReferenceService` subclass from `@freddie/freddie-file-reference-local`. `remoteMethods(service)` read markers only from the instance's own prototype, which carries none, so the Gateway's SRC fallback neither claimed nor resolved the endpoint. The composition was correct: the `file-reference-local` row is in the web-app bundle and `node scripts/check-bundle-rows.js` passes.

## Decision

`remoteMethods` walks the service's prototype chain and keeps the nearest marker for each method name. A provider subclass registered under a marked base's key exports the base's Remote methods without restating them.

## Alternatives considered

**Restate the marker on each provider subclass.** Every future provider of a marked Service Definition would have to remember it, and the omission fails only at request time as a 404.

**Register the generated strict descriptor.** That moves the endpoint off the SRC path for one package and leaves every other subclassed Remote Service broken.

## Consequences

Verified live against `freddie --profile web` on Node 24 with a scripted provider: before, `POST /api/fileReferences/list` answered 404; after, `fileReferences/list` with `{ agentId, query: 'hel' }` returned `[{ path: 'hello.txt', kind: 'file' }]` from the session's workspace.
