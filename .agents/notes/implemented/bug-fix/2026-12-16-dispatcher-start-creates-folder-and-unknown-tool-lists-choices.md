# Dispatcher `start` creates its folder; unknown tools list the real choices

A superagent root chat asked to start a peer in `/workspace/tst/midi-adapter` failed with `not a directory`, then called `Bash` (a tool it does not have) and got a bare `unknown tool "Bash"`, leaving the model with no way forward.

- `Superagent.start` now runs `mkdir -p` when the folder does not exist and lies inside the root's cwd. The dispatcher has no shell, so a new project could never be started otherwise. A folder outside the root's cwd, or a path that is a file, still fails `NO_DIR`: creating folders elsewhere is not the dispatcher's call and stays reversible by leaving the default narrow.
- `ToolRuntime` names the tools the agent can call in `UNKNOWN_TOOL` errors raised after policy (`this chat can call: …`). Code-mode collapse errors keep their own route-back text.
- The `superagent:peers` section tells the model that `start` creates the folder.

## Harness identity says what Freddie is

The opener was `You are an AI agent powered by Freddie.`, which tells a model nothing about what Freddie is, so a name-only guess (Freddie, thebird, birdman) could land on a game or game engine. The opener now states that Freddie is a software development tool giving agents a project's files, shell and tools, and that it is not a game or a game engine. This is the one owner of the identity; the deployment personas stay as they are. The opener grows by about 30 tokens and invalidates prompt-cache prefixes once on rollout.

## Errors that say the next step

- Dispatcher errors carry the next step: `NO_PEER` lists the peers that exist, `BAD_NAME` suggests a valid name, `EXISTS` names the folder, `BUSY` points at status and journal, `NO_DIR` says whether the path is outside the working folder or a file.
- A turn with no provider or model selected read `agent "session-…" has no provider/model: set AgentOptions…`, which a user in the page cannot act on. It now opens with `No model is selected: choose a provider and model in the model settings before sending` and keeps the embedder hint in parentheses.
- gm-lib (separate PR): a 401, 403 or 404 names what to check, and an unnamed provider is called by its host instead of `custom`.

## A failed generic tool row names the tool

A failed generic row replaces its summary with the first line of the error, so `Tool call · Error: unknown tool "Bash"…` never said which call failed. `toolRowModel` now titles a failed generic row with the tool name (`Bash · Error: …`); successful rows and the named variants keep their titles.

## The catch-all error code is not shown

The turn-error row printed a `UNKNOWN` badge for every error the loop could not classify, which told the user nothing. The row now shows the code only when it names something.

## A modal focuses its autofocus control

`FreddieModal` focused the first focusable element, which is the close button, so the rename dialog's `autofocus` input never had focus and typing plus Enter closed the dialog. It now prefers an enabled `[autofocus]` element inside the dialog.

## Subagent tools refuse blank input and name the way out of an unknown id

QA found `interrupt_agent` of an id that never existed reporting `accepted: true`, `send_message` and `subagent` accepting a blank message or prompt, and an unknown id in `send_message` ending in `subagent "x" is unavailable` with no pointer to the ids that work. `interrupt_agent` now errors when neither the agent registry nor the sessions know the id (an already-settled known agent stays an accepted no-op), blank messages and prompts are errored results, and the unknown-id errors from `retire` and `coldResume` end with `list_agents shows the ids you can use`.

## A cut bash tail says so and starts on a whole line

With no spill file the bash result ended `[output truncated; full output: (unavailable)]` and began mid-line. Without a spill file the result now opens with a line saying the earlier output is not saved and how to keep all of it, and drops the cut first line; with a spill file it is unchanged.

## A deleted session's gm record is read fresh

`GmSessions.remove` asks `exists` with `fresh: true`, so a window whose in-memory copy of the sandbox file system is stale still removes the record instead of leaving the session to reappear from it.

## One malformed tool call no longer fails every later turn

A small model wrote a tool call as `{"reason": List available projects}` (unquoted). The recorder kept the raw text, and `toGmMessages` parsed it with an unguarded `JSON.parse` on every request that replayed history, so the session failed with `Unexpected token ... is not valid JSON` on every later turn, including "try again". An unparseable recorded `arguments` now replays as `{ __invalid: <raw text> }`, which gm-lib already treats as an invalid call. Checked by feeding `toGmMessages` the exact malformed text and an empty string.

## The dispatcher finishes instead of asking

A live superagent chat on a small model, told "no questions, just keep going" and "you make all decisions", kept ending turns with a menu of options, called an `instruct` error a connectivity problem, and reported a guide "in your clipboard" that no tool had made. The `superagent:peers` section now says a turn ends only when the work is done or only the user can supply something, never with a question or offer; that browser, file and shell steps are `instruct` calls to a peer; to read `status` or `journal` and resend once on an `instruct` error; and to report only what a tool result confirmed. The instruct errors in that run were the malformed-arguments replay failure fixed above.

## Rail tooltips sit by their button and the Superagent plus fits the rail

On the deployed page the collapsed rail showed "New session" clipped at the top-left corner of the window, and the Superagent "+" hung 24px past the 55px rail beside its icon. `Tooltip` measured its `display: contents` anchor, which has no box and reports 0,0; it now measures the anchor's first element child (measured live: anchors `[0,0,0,0]`, the button `[10,66,36,36]`). `SuperagentTree` gets a `rail` class when not wide that stacks the icon above a 36px "+", on the same 10px column and 36px size as the other rail buttons (measured: add `[10,142,36,36]` against New session `[10,66,36,36]`; before, `[40,116,24,24]`).

## Agents are not limited by default

`tool-subagent` capped open continuable children at 6 and closed idle ones after ten minutes. The owner's direction is not to limit agents, so `maxChildren` and `idleRetireMs` now default to `0`, meaning no cap and no idle close; a positive value still enforces it exactly as before (the admission check and timers are unchanged for non-zero bounds). The prompt section names a limit only when one is set; the advice to check `list_agents` and reuse a subagent stays, as guidance rather than enforcement. The thebird page host passes `0` for both.
