# Subagents on fx: the fx twin replaces the Node witness

- apps/cli/test/fx-subagents-turn.js runs the subagent turn (spawn_teammate, wait_agent, the child's closing message reaching the parent) through the default agent-fx engine on fx a32a2e75 with --permission-mode yolo, because the child writes inside the workspace. The Node subagents-turn.js is retired; subagents-turn-fixture.json is the fx twin's fixture.
- Differences the fixture records, all on the fx path:
  - The environment-supplied user message is absent under the hermetic child env (user/message x3, as in the other witnesses).
  - fx's recorder merges the SSE deltas of one message, so assistant/chunk runs are shorter. The twin compares assistant/chunk runs without their counts.
  - fx joins the parts of a tool result with blank lines, where the native loop concatenated them. The twin compares the report with newlines removed.
  - The child's report is spliced after the step/start of the engine's internal step, where the native loop splices it before the step. The report still reaches the parent's final request. The fixture records the fx order.
- Gaps left open: the ACP witness and the MCP witness. Under fx freddie the host process module has no stdin, so the ACP startup fails (process.stdin is undefined, but fx js exposes one). The MCP echo server needs Node and the MCP SDK, so it needs a dependency-free fx twin on the same stdio path.
