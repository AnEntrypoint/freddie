# Agent Note: a private transport asserts loopback, and the page settings link to the host's own

Status: implemented
Archived: 2026-12-22

## Problem

The web-xfce desktop serves the Freddie UI from `github.io` and reaches a Freddie Host that lives in the user's own browser (a postMessage tunnel to the thebird page). `ctx.connection.isLoopback` was derived from `location.hostname`, so the UI judged itself remote: `ui-settings` fell back to `'memory'` persistence, `SettingsDescribeMirror` never loaded, and Settings > Models failed with "Loading the provider directory failed: settings are unavailable in this browser". Separately, the page host kept its own settings document, so Freddie's Models page and the desktop's gm settings (Agent pane, `THEBIRD_SETTINGS`) were two unrelated configurations.

## Decision

`ClientTransportHooks` gains an optional `isLoopback: boolean`. `handle.isLoopback` is `transport.isLoopback` when set and the location rule otherwise. A shell whose transport is private to this browser asserts the Host is local; the served web app sets no hook and is unchanged. web-xfce's tunnel installer passes `isLoopback: true`.

The page host's `settings` namespaces `llm-gm` and `agent-default-model` become a live two-way view over the gm settings (`THEBIRD_GM`, `localStorage thebird.gm`). One mapping module owns both directions:

| Freddie | gm |
| --- | --- |
| `llm-gm.baseURL` | `baseUrl` |
| `llm-gm.displayName` | `provider` |
| `llm-gm.models[].id` (first, rest) | `model`, `fallbackModels` (comma-separated) |
| `llm-gm` credential `THEBIRD_GM_API_KEY` | `apiKey` |
| `agent-default-model.model` | `model` (a chosen fallback swaps with the old model) |

Model metadata beyond `id`, and every other namespace key, stay in `settings.json`; `baseURL`, `provider`, ids and the key never do. The page roster loads the real `llm-gm` plugin over a single `gm` route, so edits, catalog and display name come from the plugin that owns them. The provider's `persist` writes through to gm; gm-side changes (`applyGm`) notify the provider, which republishes the document and emits `settings/document-updated`, `credentials/reference-updated` and `llm/adapters-updated`, so an open Models page and the next turn follow without a reload. `llm-gm` now re-lists and re-registers when `displayName` changes live.

The Models editor validated its user-layer draft against the full section schema without the base layer, so any edit of a namespace whose required key lives in `base` (`llm-gm.provider`, supplied by the plugin config on a node host as well) failed with `$.provider missing required value` on the first Apply. The Host resolves `mergeLayers(base, user)`; the editor now validates `settingsSchema.compose(base, draft)`, the same rule, and the page host's user layer carries only what gm overrides (no `provider`, no `apiKeyEnv`).

## Alternatives considered

**Detecting the tunnel by origin or a global in the UI.** Hardcodes one shell into a shared package; the transport already owns the physical-channel facts, so it states this one.

**Seeding `provider` into the user layer so the draft validates.** It hides the editor's bug behind a host workaround, and a node host would still fail.

**Always treating any non-HTTP transport as loopback.** A future remote carrier would silently gain the privileged configuration plane.

**Syncing by copying gm settings into `settings.json` at boot.** Two sources drift, and the key would be at rest in a second place.

**A custom page `llm` adapter.** The previous page catalog adapter duplicated what `llm-gm` already does and could not use its editor layout.

## Consequences

The Models page on the page host shows one provider row, the gm provider, and a gm `fallbackModels` chain shows as catalog entries only: `agent-gm` does not pass fallbacks on Freddie turns. The credential is the gm API key, so `credentials.set` on any other reference is refused. Verification: `packages/client/ui-settings-models/test/compose-validation.mjs` (a real settings provider and the llm-gm schema: the user layer alone fails, the composed section passes), the freddie connection script `packages/client/connection/test/transport-loopback.mjs`, thebird `test/freddie-gm-settings.test.mjs`, web-xfce `test/freddie-tunnel.test.mjs`, and a live headed-browser run of the real UI served from a non-loopback host.
