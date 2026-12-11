# fx split: inventory and dedup

Stage 0 inventory, and the Phase A dedup merges it proved safe. The inventory is read-only; code changed only where listed under Merged in Phase A. No build, test, push or witness ran in this stage. Each merge has a Phase B witness in [PENDING_VALIDATION.md](PENDING_VALIDATION.md).

Ledger: the txiki engine was removed; edge.js is the engine. Txiki-specific sections and lines were deleted with the removal; this line is the record.

## Counts

255 workspace packages: 237 under packages/, 10 under framework/, 8 under apps/, examples/ and native/.

| Side | Packages |
|---|---|
| agent-side | 194 |
| GUI-side | 54 |
| split (agent host half, GUI client half) | 7 |

Classification rule. GUI-side: packages/client/*, apps/web, packages/extensions/ui-cordis, packages/extensions/cordis-client-runner, packages/session-query/session-log-export, framework/webjsx. Split: packages with browser halves and agent-side host halves (packages/api/*, packages/typert/registry). Agent-side: everything else. Each package is filed under one family by its directory group. The family sets its fx-native coverage and its move.

## GUI-side packages

apps/web (web-frontend), framework/webjsx (@webjsx), p/client/connection (client-connection), p/client/css-manifest (client-css-manifest), p/client/file-upload (client-file-upload), p/client/hmr (client-hmr), p/client/locale (client-locale), p/client/modules (client-modules), p/client/runtime (client-runtime), p/client/shortcuts (client-shortcuts), p/client/ui-agent-preset (client-ui-agent-preset), p/client/ui-artifacts (client-ui-artifacts), p/client/ui-attachment (client-ui-attachment), p/client/ui-brand-official (client-ui-brand-official), p/client/ui-commands (client-ui-commands), p/client/ui-conversation (client-ui-conversation), p/client/ui-deliverables (client-ui-deliverables), p/client/ui-directory-picker-browse (client-ui-directory-picker-browse), p/client/ui-directory-picker-native (client-ui-directory-picker-native), p/client/ui-goal (client-ui-goal), p/client/ui-input-trigger (client-ui-input-trigger), p/client/ui-jobs (client-ui-jobs), p/client/ui-layout (client-ui-layout), p/client/ui-message-feedback (client-ui-message-feedback), p/client/ui-model-selection (client-ui-model-selection), p/client/ui-open-in-app (client-ui-open-in-app), p/client/ui-permission-presets (client-ui-permission-presets), p/client/ui-plan (client-ui-plan), p/client/ui-primitives (client-ui-primitives), p/client/ui-reference (client-ui-reference), p/client/ui-renderer (client-ui-renderer), p/client/ui-settings-general (client-ui-settings-general), p/client/ui-settings-models (client-ui-settings-models), p/client/ui-settings-plugin-inventory (client-ui-settings-plugin-inventory), p/client/ui-settings-plugins (client-ui-settings-plugins), p/client/ui-settings-subagent (client-ui-settings-subagent), p/client/ui-settings-web-search (client-ui-settings-web-search), p/client/ui-settings (client-ui-settings), p/client/ui-sidebar (client-ui-sidebar), p/client/ui-skill (client-ui-skill), p/client/ui-slots (client-ui-slots), p/client/ui-subagent (client-ui-subagent), p/client/ui-theme (client-ui-theme), p/client/ui-tool (client-ui-tool), p/client/ui-trajectory (client-ui-trajectory), p/client/ui-user-questions (client-ui-user-questions), p/client/ui-workflow-run (client-ui-workflow-run), p/client/ui-workspace-files (client-ui-workspace-files), p/client/ui-workspace (client-ui-workspace), p/client/vendor-modules (client-vendor-modules), p/client/web (client-web), p/extensions/cordis-client-runner (cordis-client-runner), p/extensions/ui-cordis (client-ui-cordis), p/session-query/session-log-export (session-log-export)

## Split packages (agent host half, GUI client half)

p/api/gateway (api-gateway), p/api/job-controller (job-controller), p/api/remote-stream (remote-stream), p/api/remotes (api-remotes), p/api/session-controller (session-controller), p/api/terminal-controller (terminal-controller), p/typert/registry (typert-registry)

## Not in any shipped profile's dependency closure

- examples/acp-agent (acp-agent-example)
- examples (freddie-examples)
- native/landlock-run (@node-addon-landlock-run-workspace)
- packages/examples/acp-demo (acp-demo)

These packages are candidates for removal in a later stage. Phase A did not remove them.

## Duplicates

### Merged in Phase A (local commits on main, not pushed)

| Duplicate | Files | Merge | Commit |
|---|---|---|---|
| sandbox runner-failure classifier, byte-identical | packages/shell/bash-sandbox/src/helpers.js, packages/shell/pwsh-sandbox/src/helpers.js | one copy at packages/sandbox/sandbox/src/runner-failure.js, re-exported from sandbox-policy; both sandboxes import it from there, and both already depend on sandbox-policy | 94471ada |
| typert json parameter builder, one copy per package | packages/api/remote-stream, packages/api/session-controller, packages/api/terminal-controller: host and remote-client halves | one src/typert-parameter.js per package, imported by both halves; terminal-controller json renamed to jsonParameter | de79ae6c |
| apiproxy passthrough schema stub, identical | packages/host/apiproxy/src/api/sessions.schema.js, packages/host/apiproxy/src/api/terminals.schema.js | packages/host/apiproxy/src/api/passthrough.js | f4f3664b |
| lastStep, identical | packages/client/ui-conversation/src/client/conversation-nodes/turn-error.js, turn-max-tokens.js | exported from conversation-nodes/common.js | 1e216623 |

Each change was checked by reading its diff. Each changed JS file also passed node --check, which is a parse check and not a witness. Behaviour is unverified until Phase B.

### Proposed, not merged

| Duplicate | Files | Why not merged now | Proposed merge |
|---|---|---|---|
| atomic file writers: util/atomic-write (writeFileAtomic, six importers), storage writeAtomic (same tmp, rename and fsync), eight inline rename writers | packages/storage/storage/src/atomic.js, packages/fs/fs-local/src/fsio.js, packages/host/apiproxy/src/api-proxy.js, packages/host/apiproxy/src/fetch/handler.js, packages/session/session-title/src/index.js, packages/attachment/attachment-local/src/request-image.js, packages/api/workspace-controller/src/index.js, packages/api/session-controller/src/index.js | the storage package has no edge to util/atomic-write; adding one changes the lockfile | the storage package and the inline writers call util/atomic-write; delete storage/src/atomic.js |
| tool-bash and tool-pwsh helpers: processOutcome and streamText; persistent pair: maybeTruncate, nextScrollbackOffset, retainedScrollback, renderCaptured, appendStatusMarker, renderShellExitStatus | packages/shell/tool-bash/src/background.js, tool-pwsh/src/background.js, tool-bash/src/render.js, tool-pwsh/src/render.js, tool-bash-persistent/src/index.js, tool-pwsh-persistent/src/index.js | the two shells share no owner; the persistent index.js files differ by 203 diff lines | one shell-tool core parameterised by shell, owned by packages/shell/shell |
| bash-local and pwsh-local finalOutput | packages/shell/bash-local/src/index.js, packages/shell/pwsh-local/src/index.js | same owner gap | packages/shell/shell |
| typert json parameter across packages | the three per-package typert-parameter.js files | no browser code imports typert-protocol, so a shared module would be its first browser import | a browser-safe shared module, decided with the owner |
| api-catalog helpers: referencedTypeClosure, contextProperty, queryServiceApi, queryEventApi and others; readExact; errorDetails; missingServices | packages/extensions/tool-cordis/src/api-catalog.js (366 KB), packages/extensions/cordis-client-runner/src/client/api-catalog.js (51 KB), providers.js in both, runtime.js and cordis-host-runner/src/index.js, cordis-host-runner/src/lifecycle.js and tool-cordis/src/inspect.js | both packages depend on @freddie/freddie-api-catalog (de1a739d); the catalogs differ in data, which stays apart | one owner for the shared helpers: packages/util/api-catalog |
| values helpers: hasIntrinsicConstructor, isIntrinsicObjectPrototype, hasPlainArrayPrototype, deepEqualJson | packages/util/values/src/index.js, packages/core/tools/src/json-schema.js, packages/extensions/cordis-host-runner/src/guard.js, packages/settings/settings/src/index.js | needs edges core/tools to values, host-runner to values and settings to values | util/values owns them |
| sleep(ms, signal) | packages/api/job-controller/src/wake.js, packages/client/connection/src/client/connection.js, packages/workflow/workflow-worker-thread/src/host.js | the browser copy cannot import node-side helpers; whether util/timeout loads in the browser is unverified | move the node copies into util/timeout; decide the browser copy with the owner |
| truncateUnicodeCodePoints | packages/api/session-controller/src/list.js, packages/host/apiproxy/src/api/session-search.js | no edge | one util owner |
| config reads | YAML parsed in app-boot, config-editor, credentials-local, agent-presets discovery and metadata, settings-file, skill-filesystem; .env read in app-boot and credentials-local | the two .env readers do different jobs (boot, profile credentials) and were not compared | one yaml reader and one env reader in util, after the readers are compared |
| client helpers: asRecord, firstLine, sameReferences, hasVisibleContent, hasInterruptionEvidence, locationTurn, usageOutputTokens, textField, stateStatus, escapeHtmlAttribute | client/runtime context-provenance.js and ui-conversation ContextBody.js; ui-conversation ReasoningRow.js, ui-skill SkillRow.js and ui-cordis card-model.js; client/runtime conversation-location-index.js and ui-conversation chat-snapshot-builder.js and tool.js; ui-conversation assistant.js and ui-trajectory trajectory-assistant-definition.js; ui-conversation tool.js and ui-trajectory trajectory-tool-definition.js; ui-conversation turn-metrics.js and session-stats projection.js; settings-plugins and settings-web-search card-form.js; ui-skill SkillRow.js and ui-tool ToolRow.js; css-manifest index.js and host-webserver injections.js | the ui-trajectory and session-stats edges exist, but no ui-trajectory source imports ui-conversation today (checked by grep), so browser resolution of that import is unverified | export from the owning module and import it; each needs a browser witness |
| cachedMessageIconActions | packages/client/ui-conversation/src/client/chat/MessageItem.js, chat/TurnTailNodeView.js | each copy holds its own module-level cache; one shared cache would reuse DOM elements across two render sites | keep both; review the cache design |
| dataDescriptor, defineEnumerableDataProperty, takeLast | packages/code-runtime/code-runtime-worker-thread/src/output-json.js, src/worker-json.js | both capture intrinsics at module load; moving them changes when the capture happens, which is security-relevant (docs/defensive-patterns.md) | review before any move |
| candidates, not verified: framework/hmr and client/hmr; session-telemetry-otel and host-product-telemetry-otel; packages/acp/acp and packages/examples/acp-demo | the named packages | names and descriptions only; behaviour not compared | compare in the fx stage |

### Not duplicates (kept on purpose)

- llm-deepseek and llm-pi-ai: alternative provider adapters behind one llm seam.
- tool-web and web-fetch-http: a model-facing tool over a seam, and the seam's provider.
- The passthrough stubs in rpc.schema.js, skills.schema.js and subagents.schema.js: different bodies, so they are not merged.
