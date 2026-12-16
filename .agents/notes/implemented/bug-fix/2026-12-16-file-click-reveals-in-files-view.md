# Agent Note: A file click reveals in the Files view when the host cannot open natively

Status: implemented

## Problem

A tool-row or produced-file click always called `host.openPath`. Hosts with no desktop opener (headless Linux, containers, the in-browser page host) refuse it, so the reader saw "Couldn't open file — path open failed: native path opener is unsupported on browser" on every click.

## Decision

The chat view's `openFile` inject keeps the native handoff only when the connection is loopback and `host.describe.canOpenPath` is true, the same gate `ProducedFiles` already used. Otherwise it asks the optional `workspaceFilesReveal` service, provided by `ui-workspace-files`, to reveal the cwd-relative path and switches to the Files view, which expands the ancestors and previews the file through the existing read-only `workspaceFiles` endpoints. A path outside the session cwd throws a reason naming the cwd, because those endpoints are confined to it. With no reveal service mounted the native call is made as before.

`relativeInside` lives next to `resolveWorkspacePath` in the runtime workspace path helpers so the containment rule has one owner.

## Alternatives considered

- **Hide the click target when the host cannot open.** Loses the only route from a tool row to the file content.
- **Make the page host pretend to open.** A silent success is the failure the [open-failure note](2026-08-18-tool-row-file-open-failure.md) removed.
- **Reveal in the Artifacts view.** It lists produced artifacts, not arbitrary workspace paths.

## Consequences

Native desktops are unchanged. A headless or browser-hosted Freddie shows the file inline. The reveal is a one-shot request, so a remount of the Files view does not re-select an old file.

## Testing

Booted `freddie web` headless against a scripted provider that writes `notes/handoff.md`, clicked the Write row: the Files tab opened with `notes` expanded and the file previewed, with no dialog.
