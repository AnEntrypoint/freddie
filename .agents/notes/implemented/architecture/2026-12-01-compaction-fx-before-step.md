# Compaction on fx through beforeStep

- The fx engine passes a beforeStep hook to the agent. The hook is async and returns { replace }, which fx applies to its conversation (fx db3405e3).
- Before each fx step after the first, the engine appends step/end for the finished step, then the hook runs the loop's compaction (agent/pre-step, the compaction-basic plugin) and returns the derived conversation if compaction shortened it. Step 0 is skipped: fx calls the hook before its first request.
- The next fx request carries the summary and drops the shadowed content. apps/cli/test/fx-compaction-turn.js asserts it: the compacted request is smaller than the uncompacted conversation (the first request's messages plus the assistant message and tool result fx appended).
- Event order matches the native loop: tool/result, step/end, compaction, step/start. The fx witness normalises assistant/chunk run lengths, as the subagent twin does, because fx's recorder merges SSE deltas.
- Node: compaction-turn.js is unchanged and runs the native loop; the loop's compactedConversation is only reached from the engine.
- fx gaps closed: FileHandle.read (readFirstLine reads through handle.read again).
