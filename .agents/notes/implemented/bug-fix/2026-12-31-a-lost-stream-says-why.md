# Agent Note: A lost connection names the stream's failure

Status: implemented

## Problem

A page that brings its own transport can refuse every request with a reason, such as a desktop whose Freddie host moved to another browser tab. The event streams fail first and end the connection generation, which aborts the pending `host.describe`. The reported failure was then that abort, `signal is aborted without reason`, so a window that could no longer reach its Host, and still drew its last turn as running with a Stop button that did nothing, never said why.

## Decision

`ConnectionController` keeps the error that ended a generation's stream, a thrown error or the message of a `stream/error` frame, and publishes it as the failure when the handshake was aborted by that stream ending. A stream that ended without an error reports that the Host closed its event streams during the handshake. A `host.describe` that fails by itself still reports its own error.

## Alternatives considered

**Abort the generation with the stream error as the reason.** It reaches the message only on a transport that rejects with the signal's reason; browser `fetch` does, a page's transport need not.

**Mark the running turn as stopped on disconnect.** The window cannot know whether the turn is still running on the Host; a local server that restarts its streams keeps the turn going.

## Consequences

The connection banner shows the transport's own sentence during reconnection. The turn still draws as running until a connection succeeds and resynchronizes.
