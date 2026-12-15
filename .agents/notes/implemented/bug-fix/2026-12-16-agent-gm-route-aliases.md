# agent-gm provider routes accept aliases

The page host's Models settings became a view over the gm settings and its one route is named `gm`. Saved sessions recorded the earlier route name `page`, so every turn of such a session failed with `agent-gm: provider "page" has no route in the plugin config`.

`providers[].aliases` in the `agent-gm` config lists extra provider names that resolve to the same route. `GmRoutes` keys its overrides by the route's canonical name, so `llm-gm`'s live base URL and credential apply to a session that uses an alias. The page host's roster lists `page` as an alias of `gm`.

Verified by booting the page host's agent-gm config over a saved session whose model provider is `page` (see the thebird PR).
