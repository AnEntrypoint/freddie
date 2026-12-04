# Default model from the environment

- The base bundle's agent-default-model row takes its model from DEEPSEEK_MODEL, else deepseek-v4-flash. llm-deepseek's models list and agent-fx's models list take DEEPSEEK_MODEL (named by DEEPSEEK_MODEL_NAME, else the id, with a 1,000,000-token context window), else the three DeepSeek models. The same pattern as DEEPSEEK_BASE_URL.
- The page's model label comes from the provider's model list, so it reads the configured name, not the DeepSeek name.
- The baseline dumps (apps/cli/test/dumps/web, headless, acp, sdk) record the new rows as written in the bundle; they are regenerated from Node with no model in the environment.
- Checks: default-model-1204 window, WINDOW_CHECKS 5 status 0 (bundle rows, manifest, import map, llm-deepseek parity, fx dumps against the fixed fx prefix). Live turn on an environment-configured Node server: reply "pong", model label syn:small:text, session log model syn:small:text. Result file: /workspace/tmp/freddie-item1/default-model-turn.json.
