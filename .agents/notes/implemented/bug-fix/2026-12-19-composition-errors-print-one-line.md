# Agent Note: Composition errors print one line

Status: implemented

## Problem

`freddie --profile nosuch "task"` and `freddie --profile headless --patch missing.yml "task"` printed a Node uncaught-exception report: the source line, a caret, the stack and the Node version, around a message that was already a clear `freddie: …` sentence. Composition runs before `installFailLoud` is installed, so the throw reached Node's default handler; `--dump-config` and the `web` child behaved the same.

## Decision

`@freddie/freddie-app-boot` throws `compositionError(message)`, an `Error` with `code: 'FREDDIE_COMPOSITION'`, for user-fixable composition state: an unknown or invalid profile name, an unreadable or malformed profile manifest, an unresolvable bundle, a bundle without `freddie.bundle`, a blocked installation fallback link, and a missing, unreadable or malformed patch or overlay file. The CLI wraps profile composition and `--dump-config` in `exitOnCompositionError`, which detects that code structurally, writes the message as one stderr line and exits 1 before anything boots. Any other throw keeps its stack.

## Alternatives considered

**Install `installFailLoud` before composition.** It prints `fatal load failure:` plus the stack by design, because Loader failures need their stacks.

**Catch every error around `main`.** A programming defect in composition would lose its stack, and a later rejection could exit while a tree is mounted without disposing it.

## Consequences

Verified live on Node 24: an unknown profile and a missing overlay each print exactly one `freddie: …` line on stderr, nothing on stdout, and exit 1 under `--profile headless`, `--dump-config` and `--profile web` (the launcher forwards the child's exit); a malformed overlay prints the `failed to parse overlay` line with the YAML excerpt; `--profile headless --dump-config` still renders the tree and exits 0.
