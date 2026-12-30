# Agent Note: the Host tells the page that it is loopback

Status: implemented

## Problem

The client judged whether its Host is local from `location.hostname`. thebird shows Freddie's web profile in a window whose address is a path on the site (`https://…github.io/…/vm/<id>/7272/`), while the server runs in the Linux machine of the same page and sees every request as `localhost`. The page judged itself remote, so settings fell back to memory and Settings > Models could not load, although the `/api` fence would have accepted the same calls.

## Decision

The Host half of `client-connection` writes `__FREDDIE_HOST_IS_LOOPBACK__` into each index it serves, from the `Host` header of that request, with the same classification that the `/api` fence uses. `ctx.connection.isLoopback` is that value. `webserver/index-inject` listeners receive the request as their second argument.

This replaces the page hooks of the in-page Host, taken to have no user left (web-xfce used two members of the first, restored by [a page may bring its own transport](2026-12-30-a-page-may-bring-its-own-transport.md)): `__FREDDIE_TRANSPORT__` (`createApiClient`, `fetch`, `importModule`, `loadBundle`, `isLoopback`) and `__FREDDIE_FILE_UPLOAD__`. The loose-module snapshot of the Web client (`scripts/snapshot-web-client.js` and its release workflow) went with them: its only consumer embedded the client in a static page and now opens the [bundled web profile](../feature/2026-12-14-single-file-sea-binary.md) instead.

## Alternatives considered

**Keep a page hook that asserts loopback.** The shell around the window would state a fact that the Host already knows, and the two could disagree.

**Ask the Host over the API (`host.describe`).** Settings plugins read the value while they start, before the first answer.

**Trust the page's own address when it is loopback, as before, and add the Host's answer.** Two rules for one fact.

## Consequences

The value grants nothing: the `/api` fence still refuses the settings plane to every request whose `Host` is not loopback, and refuses cross-site requests. A static page that embeds the client over its own transport needs a new design; the rationale of the removed one was a consumer that ran the Host in the page itself.

## Verification

The index answers `true` for `Host: 127.0.0.1:<port>` and `localhost:<port>` and `false` for a trusted LAN name, on a real server; Settings > Models loads in a window under a public host name (see the pull request).
