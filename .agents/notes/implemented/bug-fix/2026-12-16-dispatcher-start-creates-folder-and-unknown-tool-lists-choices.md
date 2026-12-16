# Dispatcher `start` creates its folder; unknown tools list the real choices

A superagent root chat asked to start a peer in `/workspace/tst/midi-adapter` failed with `not a directory`, then called `Bash` (a tool it does not have) and got a bare `unknown tool "Bash"`, leaving the model with no way forward.

- `Superagent.start` now runs `mkdir -p` when the folder does not exist and lies inside the root's cwd. The dispatcher has no shell, so a new project could never be started otherwise. A folder outside the root's cwd, or a path that is a file, still fails `NO_DIR`: creating folders elsewhere is not the dispatcher's call and stays reversible by leaving the default narrow.
- `ToolRuntime` names the tools the agent can call in `UNKNOWN_TOOL` errors raised after policy (`this chat can call: …`). Code-mode collapse errors keep their own route-back text.
- The `superagent:peers` section tells the model that `start` creates the folder.
