# Stage 5 providers cut: blast radius and what blocks it

Measured by scripts/stage5-providers-blast-radius.js (run it to refresh the counts).

- `@freddie/freddie-llm` (96 manifests, 98 source imports): the message and provider types the whole loop uses. It is not a provider and stays.
- `@freddie/freddie-llm-deepseek`: the model provider on the runtime-node path. The headless, web and ACP profiles reach it through `ctx.llm`. It stays until fx:host/agent serves model calls on a freddie boot.
- `@freddie/freddie-llm-pi-ai`: enabled in the base bundle with `providers: {}`, but it is not dead. Its settings namespace `llm-pi-ai` backs the web UI's provider settings (packages/client/connection/src/client/fixture.js) and the `openai-codex` credential key (packages/credentials/authorization/README.md). Removing it removes a user-facing provider, so it stays until fx providers replace it.
- `@freddie/freddie-llm-retry`: wraps the provider calls. It has no source imports, but its bundle row loads it into every profile, so it stays until fx retries are verified against the same witnesses.
- `@freddie/freddie-token-meter`: owns the context meter the browser reads for every session. It stays on the host (see packages/bundle AGENTS notes).

Blocker: the cut replaces deepseek and pi-ai with fx custom providers behind agent-fx. That needs fx:host/agent to serve a freddie boot, and fx's current binary fails freddie's CLI on the fs stat export and process.exit gaps (repros in fx-repro/fs-stat-export and fx-repro/process-exit). No package can be deleted until those pass, because the runtime-node path still calls deepseek.

Precondition for each cut: the dumps change only by the removed rows, and the headless, web and ACP witnesses pass on the runtime-node path with the cut applied.
