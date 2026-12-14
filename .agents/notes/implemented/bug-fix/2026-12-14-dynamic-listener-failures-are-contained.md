# Agent Note: dynamic package listener failures are contained and attributed

Status: implemented

## Problem

A dynamic Host half that registered a throwing `agent/pre-step` listener made every later turn in the process fail with `UNKNOWN: listener explodes`. The error named no package, the headless run exited 1, and in a long-lived session the model never got a turn in which to repair the package it had just written.

## Decision

The sandbox `ctx.on` / `ctx.once` wrap the package's listener. A synchronous throw or a rejected promise is reported through the runner's existing guard-failure steer, once per distinct message while the run is live, with the message prefixed by the event name and the original stack kept. The wrapper then swallows the failure; when the trailing argument is the waterfall continuation (a function named `next`) it calls it, so the rest of the chain still runs.

## Alternatives considered

**Let the throw propagate.** It is the framework default for every plugin, but a dynamic package is written mid-session by the same agent the throw would then disable.

**Auto-stop the package on its first listener failure.** It removes the faulty listener but also tools and prompt sections that work, and changes state the model did not ask to change; the steer lets the model choose `cordis_stop` or a corrected Package.

**Fail closed for policy waterfalls.** A failing `tools/pre-execute` listener could deny the call, but that needs a per-event contract the generic wrapper does not have, and a package that gates tools is itself dynamic code the sandbox does not treat as a boundary.

## Consequences

- One faulty listener degrades only that listener; the model is told which package, event and line.
- A throwing policy listener fails open.
- Waterfall detection rests on the `next` function name that `framework/cordis/src/events.js` gives its continuation.
