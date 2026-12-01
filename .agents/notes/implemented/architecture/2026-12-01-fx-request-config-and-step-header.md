# Request config reaches fx; the per-step header is not a gap

- The engine passed maxTokens and reasoningEffort to fx nowhere, so the header the loop logged (reasoning effort high, max tokens 256000) was not what fx sent. The body fx sent had no reasoning_effort, thinking or max_tokens. The engine now passes them from the request, and fx-agent-headless-turn asserts reasoning_effort high and max_tokens 256000 in the request.
- A per-step request/header is not needed. fx keeps the turn-start config, system and tools for every model call in a turn, so the header is the same on each call and the log stays complete. The web turn's native step-2 request/header comes from the native loop re-running the adapter's default bookkeeping (adapterDefaults.reasoningEffort flips off after the first call), which fx's engine path does not repeat.
- Probe of the last native web run: the step-2 header differs from step 1 only in adapterDefaults.
