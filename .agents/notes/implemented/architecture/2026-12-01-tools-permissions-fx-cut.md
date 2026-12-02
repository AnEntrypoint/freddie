# Tools and permissions/sandbox on fx d19f1f81

- fx-tools-turn.js runs the ten-call tools turn under fx freddie with --permission-mode auto: writes inside the workspace are approved, a write outside every writable root is denied. It compares against tools-turn-fixture.json. Its Node twin, tools-turn.js, is retired.
- fx-escalation-turn.js runs the escalation turn under --permission-mode auto. The denial and the escalation hint match the native run, and the event sequence is compared with normalised assistant/chunk runs. Its Node twin, escalation-turn.js, and its fixture are retired. acp-escalation.js stays: ACP waits on fx's close fix.
- sandbox/policy-witness.js is a package-level witness of the sandbox policy, not a CLI turn, and stays.
- The MCP client twin is landed on fx 7b884c4e: `test/fx-mcp-turn.js` passes under fx freddie against its own fixture, and the Node MCP witness is retired. Its stdin, pipe and cwd failures were fixed on the freddie side (empty cwd) and in fx (child stdout Buffers, spawn-pipe events).
- fx build for the witnesses: d19f1f81 (its runtime source; the checkout's HEAD only changes two repro witness scripts).
