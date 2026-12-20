# Agent Note: the sidebar registers New session and Toggle sidebar shortcuts

Status: implemented

## Problem

The shortcuts package ships the registry, dispatcher and the primary+/ reference, and leaves every other command to the feature that owns it. No feature had registered one, so the reference listed only itself and the most frequent actions in the app (start a new session, collapse the sidebar) required the pointer or a long Tab walk through the session tree.

## Decision

ui-sidebar owns both controls, so its client half registers both commands through `ctx.inject(['shortcuts'], ...)`, which leaves the sidebar working unchanged in a composition without the shortcuts service:

- `session.new`, label **New session**, primary+Shift+O, calls `ctx.workspaces.startSession()` like the New Session button.
- `sidebar.left.toggle`, label **Toggle sidebar**, primary+Shift+S, calls `ctx.layout.toggleSidebar()` like the collapse button.

Both claim the `page` and `editable` regions so they work while the composer has focus, and declare no modals, so an open dialog blocks them. The ids are the ones the reference's `CORE_ACTION_ORDER` already reserves.

## Alternatives considered

**Register the commands in the shortcuts package.** Its README assigns each command to the feature that implements it; the shortcuts package would have to reach into the workspace and layout services it otherwise never touches.

**Use primary+Backslash for the toggle.** It is a valid Web default, but primary+Shift+O and primary+Shift+S match the bindings users know from other chat clients, and both pass the registry's Web and reservation checks on every profile.

## Consequences

Users can rebind both new commands per device. Settings got its own command in the [settings shortcut note](2026-12-20-settings-opens-from-the-keyboard.md); session search and composer focus still have none, because their owners keep that state inside elements, so a command there first needs a channel the command can drive.
