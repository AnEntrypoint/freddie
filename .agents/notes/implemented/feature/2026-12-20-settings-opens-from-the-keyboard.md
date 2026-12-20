# Agent Note: settings opens from the keyboard

Status: implemented

## Problem

The Settings dialog opened only from the sidebar's bottom-pinned trigger, the last stop in the sidebar's Tab order after every Workspace and Session row. The shortcuts registry reserves the `settings.open` id in its core order, but nothing registered it. The dialog's open state is an instance field of the `freddie-settings-root` element, which the command, living in the plugin's `apply` closure, cannot reach.

## Decision

`ui-settings-general` registers `settings.open` (**Open settings**, primary+Comma, the platform convention for preferences) through `ctx.inject(['shortcuts'], ...)`. Its `run` increments an `openRequests` snapshot store created in `apply` and handed to the shell through the slot's `hooks` compartment (`useOpenRequests`). `SettingsRoot` remembers the value it last saw; a later change sets its open flag in the same render, so focus capture and restoration follow the trigger's path. The first value seen after mount never opens the dialog, so a remount does not replay an old request.

## Alternatives considered

**Move the open flag into a declared slot store.** The element reads and writes it in several places (trigger, close, onboarding `openSection`), and only the command needs an outside writer; a request counter adds one reader without moving the existing state.

**Dispatch a DOM event the element listens for.** Elements would then depend on a document-global event name, and the slot props kit already carries reactive facts to elements.

## Consequences

Keyboard users open Settings without walking the sidebar; the reference lists and rebinds the command. The command is blocked while any modal is open, including Settings itself.
