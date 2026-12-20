# Agent Note: user bubbles keep paths as text and chips inline

Status: implemented

## Problem

A sent user bubble projects word-initial `/name` and `@path` tokens into reference chips. The `/name` pattern stopped at the first non-word character, so the first segment of an absolute path became a command chip: "the project folder /tmp/claude-0/…/proj-b" rendered a blue `/tmp` chip followed by the rest of the path as separate text. The composer never decorates such a token, so the sent bubble disagreed with what the user typed.

Every text run between chips was also its own block-level `MessageText`, so each chip sat on a line of its own ("a bare", "/plan", "word and", "a.md", "here.") although the README promises the composer's inline reference language.

## Decision

A `/name` token becomes a chip only when the next character cannot continue a path segment (`[\w/-]`). `/plan` and `/compact.` still chip; `/tmp/build` and `/foo-bar/baz` stay text. The bubble cannot tell a real command from a lone `/usr`; that word still chips, as before.

A bubble with chips renders one `MessageText` whose children are the text runs, as `span`s, and the chips, so they flow inline in its pre-wrapped block. `MessageText` takes `children` in place of `text` for that.

## Alternatives considered

**Chip only registered commands and skills.** The bubble renders from the durable log with no command registry in scope, and a resumed or foreign log must render the same way.

## Consequences

Paths in a prompt read as the user typed them. A command name written directly before a slash, such as `/plan/x`, no longer chips; nothing the composer offers produces that form.
