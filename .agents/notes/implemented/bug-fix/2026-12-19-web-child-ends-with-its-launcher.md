# Agent Note: The web child ends with its launcher

Status: implemented

## Problem

`freddie --profile web` runs the server in a `--expose-internals` child that `launch.js` spawns, and the launcher only waits for that child. The launcher installs no signal handlers, so a signal sent to its pid alone (`kill <pid>`, a supervisor that stops one process, a test harness) killed the launcher and left the child running with no parent. The orphan kept the port and the session store lock, so the next `freddie web` on that `FREDDIE_HOME` answered `session.list` with HTTP 500 ("session store ... is already held by pid"). A terminal `Ctrl+C` was unaffected because it reaches the whole process group.

## Decision

The launcher spawns the child with an IPC channel. The child unreferences the channel, so it never keeps the child alive, and on its `disconnect` (the launcher exited, whatever stopped it) starts the same graceful `shutdown` as a completed command, with the profile's SIGTERM exit code. `shutdown` coalesces with a disposal that a signal already started, so a group-wide signal followed by the launcher's exit never counts as a second signal and never escalates to immediate exit.

## Alternatives considered

**Forward SIGINT and SIGTERM from the launcher.** A terminal `Ctrl+C` or a process-group SIGTERM already reaches the child, so a forwarded copy is a second signal, which the [signal shutdown](2026-08-03-cli-signal-shutdown-escalation.md) controller treats as a request to stop waiting. It also cannot cover SIGKILL of the launcher.

**Poll `process.ppid` in the child.** A timer that repeats for the life of the server, where the channel's close is an event.

## Consequences

Verified live against `freddie web` on Node 24: SIGTERM to the launcher pid, SIGKILL to the launcher pid, SIGINT to the process group and SIGTERM to the process group each leave no child (gone within 2.1 s, launcher exits 143, 137, 130 and 143). `freddie web --help` still exits at once (the unreferenced channel holds nothing open), a bad `--port` still exits 1, and `apps/cli/test/web-leak.js` passes.
