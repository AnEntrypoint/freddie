# AGENTS.md — llm-gm

- The route table lives in `agent-gm` (`engine.routes`), not here: one route, one key and one base URL serve turns and side calls. This plugin only overrides a route through `GmRoutes.override`.
- Keep this adapter out of `agent-gm`: a host that supplies its own `llm` adapter under the same provider name would collide with a second registration there (`DUPLICATE_ADAPTER`). Hence a separate package; the page roster loads it as its only `llm` adapter, over the `gm` route, so the Models page edits the gm settings.
- Side calls call `engine.call`, never gm-lib directly, so overflow classification and the `thinkingOff` transport apply.
