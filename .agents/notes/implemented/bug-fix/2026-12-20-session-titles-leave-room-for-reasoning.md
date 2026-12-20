# Agent Note: session titles leave room for reasoning tokens

Status: implemented

## Problem

The base bundle capped the session-title side call at 64 output tokens. `llm-gm` asks for no reasoning on that call by sending DeepSeek's `thinking: { type: "disabled" }`, but an OpenAI-compatible endpoint serving the same model can ignore that field. The model then reasons first, its reasoning tokens count against `max_tokens`, and the reply ends at `finish_reason: length` with no content. `session-title-llm` reports `max-tokens`, `session-title` logs a warning, and the session keeps its first-words fallback. In a live web run against such an endpoint, 7 of 10 sessions kept titles like "Use the write tool to".

## Decision

The base bundle sets `maxOutputTokens: 1024` for `session-title-llm`. The prompt still asks for about five words, so a model that honours the switch spends the same few tokens; one that reasons gets enough room to finish.

## Alternatives considered

**Send `reasoning_effort: "none"` as well.** The endpoint accepts it but still reasoned for about 50 tokens, and DeepSeek's own API does not document it; the cap would still decide the outcome.

**Retry on `max-tokens` with a larger cap.** It doubles the request on every reasoning endpoint for the same result as a larger first cap.

## Consequences

A title call on a reasoning endpoint can bill up to 1024 output tokens once per fresh session. Deployments that want a tighter bound override the row's config.
