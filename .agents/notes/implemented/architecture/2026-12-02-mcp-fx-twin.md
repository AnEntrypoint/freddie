# MCP on fx 7b884c4e

- fx-mcp-turn.js runs the MCP client profile under fx freddie over stdio against echo-server.mjs and passes against its own fixture fx-mcp-turn-fixture.json. Its event sequence keeps the fx engine's assistant chunk granularity (x5 before the tool calls, x3 after), which is deterministic across runs and differs from the Node run's x7 and x4.
- The Node witness mcp-turn.js and mcp-turn-fixture.json are retired.
- The stdio transport's cwd default was the empty string. Node's spawn accepts it, fx's rejects it with ENOENT, so every MCP child failed under fx. The field is now a plain optional string, so an absent cwd reaches spawn as undefined on both runtimes; the Node run passed with this change before the witness was removed.
- The fx child process stdout chunks are Buffers (fx 7b884c4e), so the SDK ReadBuffer finds the newline.
- Gate: mcp-land-7b884c4e-1202, WINDOW_CHECKS 2 status 0 (fx-mcp-turn, manifest sync).
- Known gap (2026-12-02): on fx 7b884c4e, `fx freddie --profile web` serves GET / with 200 to curl, but Chrome navigation (gm playwriter) gets HTTP 400, with --permission-mode auto and yolo alike. The same profile under Node serves Chrome. The fx reason is not yet identified; the server logs nothing for these requests.
