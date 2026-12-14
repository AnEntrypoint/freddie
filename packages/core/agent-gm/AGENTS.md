## Rationale

- `src/recorder.js` writes the assistant message when the first custom tool of a batch is about to run, never at `tool_start`: every `tool_start` of one model message arrives before its first `execute`, and flushing earlier would drop later calls of a parallel batch from the logged message.
- `src/engine.js` duplicates the chunk and message recording of `agent-loop/src/agent.js` `step` instead of sharing it, so the native path is untouched.
- `src/sessions.js` `write`: a gm record that holds messages the Freddie log lacks is never overwritten, because a Freddie log that is behind would erase a conversation continued in the gm terminal; the cost is that a live session stays unmirrored until it reloads and `tail` catches it up. `keysOf` ignores empty assistant messages (Freddie derives none) and compares tool results by text, so a gm record round-trips without drifting.
- `src/sessions.js` `eventsOfGmMessages`: an open tool call at the end of the messages leaves the turn without `turn/end` on purpose; the persistence load closes it with the synthetic interrupted-call results.
