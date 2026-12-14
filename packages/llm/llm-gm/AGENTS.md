# AGENTS.md — llm-gm

- The route table lives in `agent-gm` (`engine.routes`), not here: one route, one key and one base URL serve turns and side calls. This plugin only overrides a route through `GmRoutes.override`.
- Keep this adapter out of `agent-gm`: the web page registers its own `llm` adapter under the same provider name, so a second registration in agent-gm would collide there (`DUPLICATE_ADAPTER`). Hence a separate package that the page roster does not load.
- Side calls call `engine.call`, never gm-lib directly, so overflow classification and the `thinkingOff` transport apply.
