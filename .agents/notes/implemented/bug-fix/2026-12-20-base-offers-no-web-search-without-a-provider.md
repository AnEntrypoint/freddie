# Agent Note: The base composition offers no web_search without a search provider

Status: implemented

## Problem

The base bundle mounted `freddie-tool-web` with search enabled, but no package in the repository registers a web search provider any more: the DeepSeek provider was removed when a browser-automation provider replaced it, and that provider left with the gm packages. Every `web_search` call in a shipped profile therefore failed with `no usable web provider is registered`. A real headless model asked to search for documentation called `web_search`, got that error, and reported the tool as broken. The [default-search decision](../feature/2026-07-31-web-default-search.md) had rejected exactly this state: a stable schema with no registered provider makes every default call fail.

## Decision

The base `tool-web` row sets `search: false` and keeps `fetch: true`; its `searchTimeoutMs` goes with the search tool. The `web_search` schema and its prompt guidance leave every request of the base composition until a search provider ships. A profile that installs a provider enables search in its own patch layer, restating the row's config.

## Alternatives considered

**Write a new search provider.** The previous providers needed a paid API key or a driven browser; choosing one is a product decision, not a fix for a tool that cannot work.

**Keep the schema and improve the error.** The model would still spend a call, and sometimes several, on a tool that can never succeed in this composition.

## Consequences

Models in the base composition discover pages through `web_fetch` and the shell. Verified live in `freddie --profile headless`: before, the request offered `web_search` and the call returned `Error: no usable web provider is registered`; after, the request header's tools end with `wait_agent,web_fetch`, and the model, asked to find the Node.js mock timers documentation, fetched `https://nodejs.org/api/test.html` directly.
