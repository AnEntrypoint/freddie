# Agent Note: Browser calls wait for a slow Host

Status: implemented

## Problem

Every unary call of the Web client was aborted 30 s after it was sent. In thebird the Host runs in an emulated machine that is tens of times slower than the computer around it, and right after a start one `session.history` takes longer than that. The page showed `Failed to load history: signal timed out (internal)` for a session that was intact, and offered no way to load it again.

## Decision

`WebApiClient` passes `null` as its unary timeout, and `AbstractApiClient` then adds no deadline. A call ends with its answer, with an error of the connection, or with the caller's signal. `ConnectionController` passes the signal of its generation to `host.describe`, so a handshake whose event streams have already closed is retried at once instead of after the old deadline.

## Alternatives considered

**A longer limit.** The next slower machine or longer session meets it again, and the Host keeps working on an abandoned call either way.

**A retry after the timeout.** It repeats the same work on a Host that is already behind.

## Consequences

The page reports a Host that is gone through its event sockets, not through a deadline on each call. `InProcessApiClient` keeps the 30 s default.

## Verification

A proxy in front of a real server held `session.history` for 35 s: before, the page showed the error above; after, the session appeared when the answer came. With `host.describe` held and both sockets closed, the page reconnected without waiting for the held call.
