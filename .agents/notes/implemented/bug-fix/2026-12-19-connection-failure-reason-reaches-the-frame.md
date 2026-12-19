# Agent Note: The connection failure reason reaches the frame

Status: implemented

## Problem

The connection loop caught every readiness failure with a bare `catch` and retried, so the reason never left the console. A host whose `host.describe` answered `ok: false` with an actionable message (Freddie already open in another tab for the same sandbox) left the page blank apart from a small `Connection: Reconnecting` line. That line was also a grid item in a frame whose only row was `100%` tall, so whenever it appeared it took the whole first row and pushed every column out of the clipped frame: any reconnect blanked an app that had been working.

## Decision

`ConnectionController` keeps the last readiness failure as a message: the `host.describe` error message when the host answers `ok: false`, otherwise the thrown transport error's message, with the two internal readiness failures (stream open timeout, streams closed during the handshake) phrased for a reader. It reports changes through an `onFailure` sink and clears the reason on the next successful handshake. `ctx.connection` exposes it as the observable `failure`, beside `state`; stop clears it. Retrying is unchanged.

`ui-layout` binds `failure` as a hook. While the link is lost the banner shows the reason as a wrapping second line; before the first successful connection the same status fills the frame as a centered panel. The frame's rows are now `auto minmax(0, 1fr)` with the columns pinned to row 2, so the banner sits above the columns instead of replacing them.

## Alternatives considered

**Widen `state` into an object carrying the reason.** Every `state` consumer compares the string; a second observable leaves them untouched.

**Show the reason only in the console warning.** The console is where the reason already was; the user who hit this had no console open. The warning now carries the reason too.

## Consequences

Verified live against `freddie web` with Playwright: a `host.describe` stubbed to `ok: false` with the sandbox message shows it centered at 1280px and 390px, and the page connects and clears the panel on the first retry after the stub is lifted; after a working connection, closing both event sockets and failing `host.describe` with HTTP 503 shows `Connection: Reconnecting` with `transport failure for /api/host.describe: HTTP 503` above the still-visible sidebar and composer, then clears on reconnect.
