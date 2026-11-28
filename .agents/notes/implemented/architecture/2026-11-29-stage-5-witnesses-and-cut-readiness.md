# Agent Note: Stage 5 witnesses, and why no package is cut yet

Status: implemented

## Problem

Stage 5 deletes freddie packages in a fixed order (providers, agent loop, tools, permissions and sandbox, sessions and compaction, subagents, MCP client and ACP), each behind a parity witness recorded before the cut. The request was to write the missing witnesses, then cut providers onto fx custom providers and the agent loop onto `agent-fx`, deleting what each replaces.

## Decision

All seven witnesses now exist and run under Node and under edge.js. Each drives the real headless (or ACP) CLI against a local fake streaming model server, records behaviour as data, and was shown to fail when its property is broken:

- providers: `llm-deepseek/test/provider-parity.js` (wire request and stream translation as data) and `apps/cli/test/headless-turn.js`
- agent loop: `apps/cli/test/agent-turn.js` (session-log event sequence for a tool turn)
- tools and permissions: `apps/cli/test/tools-turn.js` (ten tool calls, results, file effects, a sandbox-denied write)
- sessions: the jsonl conformance suite (9 of 9 under Node and edge) and fx's store (9 of 9)
- compaction: `apps/cli/test/compaction-turn.js`; subagents: `apps/cli/test/subagents-turn.js` (the child's reply is delayed so \`wait_agent\` is deterministic); MCP client: `mcp-client/test/mcp-turn.js`; ACP: `apps/cli/test/acp-turn.js`

No package was deleted. Checking fx 43302a0e's in-process agent against \`agent-fx\` (\`test/fx-contract.js\`, a probe that imports no freddie package) showed the tool and event contract holds, and also two reasons neither cut can be made yet:

1. **freddie cannot run under fx's binary.** It loads \`@freddie/freddie-runtime\` twice (real path and the pnpm symlink path), so nothing freddie imports works there; the write-up went to fx. A cut deletes the freddie implementation, so the replacement must run first.
2. **the replacement is not parity-clean.** fx's provider path is one non-streaming POST per model message: no \`stream_options\` (no usage), no \`thinking\` or \`reasoning_effort\`, no \`max_tokens\` default, no reasoning replay, no temperature or stop, and one \`text_delta\` per message. Driving the loop through \`agent-fx\` makes one freddie step one fx prompt, so \`request/header\` is logged once, steering waits, and compaction pressure is only checked once per prompt. The provider and agent-turn witnesses would fail on those points, which is what they are for.

## Rejected

- Deleting \`llm-deepseek\` and \`agent-loop\` anyway and recording the witness failures as accepted changes. Neither replacement can run in this product today, so it would leave no working provider or loop.
- Making freddie's provider stream-compatible with fx's non-streaming path to get parity. The parity target is freddie's behaviour; the gap list belongs to fx.

## Gave up

Until fx loads freddie and its in-process agent streams and reports usage (or the witnesses are changed on purpose), the cuts stay open. \`resolveFrom\` now also accepts absolute paths and \`file:\` URLs, which the MCP witness needed to load the plugin from outside the profile.
