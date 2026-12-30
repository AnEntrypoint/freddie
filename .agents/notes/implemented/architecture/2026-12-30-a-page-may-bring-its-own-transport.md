# Agent Note: a page may bring its own transport to the Host

Status: implemented

## Problem

[Telling the page that its Host is loopback](2026-12-22-host-tells-the-page-it-is-loopback.md) also removed the page hook `__FREDDIE_TRANSPORT__`, taking it to have no user left. web-xfce was one: its desktop serves the bundled Web client from a static site and relays every `/api` call by `postMessage` to the window that runs the Host. With the hook gone the client called the static server instead, got 404 on `/api/host.describe`, and never connected.

## Decision

`client-connection` reads `__FREDDIE_TRANSPORT__` again, for two members only: `createApiClient()` for the API and both event streams, and `fetch` for the plugin RPC channels. Loopback stays one rule, `__FREDDIE_HOST_IS_LOOPBACK__`, and module loading and file upload keep no hook.

## Alternatives considered

**Replace `fetch` and `WebSocket` in the embedding page.** It changes every request the page makes to reach two of them, and a private transport has no socket to imitate.

**Keep web-xfce on an older copy of the client.** Its scheduled refresh would offer the broken copy every day.

## Consequences

The hook is a contract with a consumer in another repository. web-xfce's snapshot script fails when the client it copies no longer reads it.

## Verification

web-xfce's desktop, built with a copy of this client, connects to a Host running in a page; with the copy made before this change it does not.
