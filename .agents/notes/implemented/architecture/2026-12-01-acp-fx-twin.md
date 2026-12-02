# ACP on fx 265f779b

- fx-acp-turn.js and fx-acp-escalation.js run the ACP profile under fx freddie over stdio. Both pass against their recorded fixtures unchanged (acp-turn-fixture.json, acp-escalation-fixture.json).
- The byte writes and the stdout write callback are fixed in fx 265f779b (process.stdout and stderr are writable streams, write calls its callback, end emits finish). The stdin path needed no workaround.
- The Node witnesses acp-turn.js and acp-escalation.js are retired.
- Gate: freddie-acp-fx-265-1201, WINDOW_CHECKS 11 status 0 (fx-acp-turn, fx-acp-escalation, fx-agent-turn, fx-web-serves, fx-dumps, runtime-choice, fx-tools-turn, release verify, check:docs, manifest, bundle rows).
- MCP landed after this note: fx 7b884c4e delivers child stdout as Buffers, and the freddie stdio cwd is absent rather than empty (see 2026-12-02-mcp-fx-twin.md).
