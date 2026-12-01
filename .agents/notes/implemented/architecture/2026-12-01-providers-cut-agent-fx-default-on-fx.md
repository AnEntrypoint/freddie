# The providers cut: agent-fx is the default engine on fx

- agent-fx is in the base bundle and is on only when the process is the fx binary (its executable is named fx). A profile patch with disabled: true opts out. On Node the native loop and llm-deepseek, llm-pi-ai and llm-retry are unchanged.
- Decision (user, 2026-12-01): llm-deepseek, llm-pi-ai and llm-retry stay in the packages. The Node runtime and the web provider settings still use them. A later stage moves those callers to fx before the packages are deleted.
- Retired Node model witnesses: apps/cli/test/headless-turn.js and apps/cli/test/agent-turn.js. Their fx twins are fx-headless-turn.js and fx-agent-turn.js, which share agent-turn-fixture.json.
- fx-retry-turn.js: the first tool-carrying task request is answered 429. The engine classifies fx's "provider answered 429" as RATE_LIMIT (5xx as SERVER), and when the failed attempt committed no content of its turn and step, the loop runs the agent/request-error waterfall with ctx.llm.retryPolicyOf(provider). llm-retry retries and the turn answers. Before this, fx's error was UNKNOWN and llm-retry never saw it.
- The dumps gained the agent-fx row, shown with its !!js text on both runtimes.
- Witness window: /workspace/tmp/freddie-item1/gate-providers-cut.out (WINDOW_CHECKS 14 status 0), run on fx a32a2e75.
