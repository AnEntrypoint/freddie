# @freddie/freddie-tool-cordis

The self-referential Cordis toolset: seven model-facing tools over the live runtime in the current FREDDIE process. The registry, the vm sandbox, and the browser broadcast belong to [`@freddie/freddie-cordis-host-runner`](../cordis-host-runner/README.md) (`ctx.dynamicCordisRunner`, `ctx.cordisInspect`), which this toolset injects — a composition with these tools but no runner never activates them. Design home — sandbox semantics, dynamic-package lifecycle and composition, standing decisions: [the toolset Agent Note](../../../.agents/notes/implemented/feature/2026-07-08-self-referential-cordis-toolset.md).

## What it does

A dynamic Plugin is a stable `pluginId` holding immutable Packages (`packageId`); each Package carries a Host half and/or a browser Client half written as plain JavaScript function bodies that return a Cordis plugin.

- `cordis_inspect_list` / `cordis_inspect_query` — read-only discovery through registered inspect providers (Host: `Service`, `Event`, `Builtin`, `Tool`, `Config`; Client providers appear once a page has synchronized its manifest). `Service.listService` and `Event.listEvents` answer first with a compact directory, then one exact contract.
- `cordis_inspect_self` — this session's Plugins, then one Plugin's version pointers, then one Package's source and runtime diagnostics.
- `cordis_define` — validates parameters and syntax (a parse failure names the offending line) and records an immutable Package under a new or existing Plugin. Nothing runs.
- `cordis_run` — activates one Package. `mode:"run"` starts the first Package, restarts `currentPackageId`, or rolls back to it; `mode:"update"` switches to a different Package. A Host-only Package finishes inside the call: success reports what the Host half provides or, when its declared `inject` services are missing, that it is WAITING; a failure is a tool error naming the phase, the user-code stack frames, whether `currentPackageId` is still running, and the exact `cordis_run` call that rolls back. A Package with a Client half returns `awaiting-approval` or `starting` and settles asynchronously through steering messages.
- `cordis_stop` — retracts the current Run (tools, prompt sections and listeners it registered are removed) and keeps every Package and version pointer.
- `cordis_undefine` — stops the Plugin if needed and forgets all of its Packages.

An update stops the old Run before starting the target, and a failed update does not restart the old Run: `currentPackageId` still names it, so rollback is `cordis_run mode:"run"` on that id. A Run's registrations land on the `cordis-dynamic` group fiber, so a tool or prompt section it registers reaches the model on the next reply of the same turn.

Exact model-facing schemas: [the generated tool catalog](../../../docs/tool-catalog.md).

Dynamic Packages live only in the shared FREDDIE process memory. They remain active across later turns and may affect other sessions in that process, but disappear after `cordis_stop`/`cordis_undefine`, toolset unload, or FREDDIE restart. They create no Plugin file, install no package, change no `cordis.yml` or personal/project configuration, do not survive restart, and cannot be promoted automatically. To keep an experiment, write a normal local Plugin file and a `cordis.patch.yml` row through the regular development workflow ([Your first plugin](../../../docs/user/develop/basic/index.md)). Every verb is session-scoped: a Package is visible and controllable only in the session that defined it.

## Trust stance

The sandbox isolates globals but is not a security boundary. Node globals are absent or redirect to Cordis services such as `ctx.fs`, `ctx.web`, and `ctx.bash`, and writes to `globalThis` stay local, but host-realm helpers make escape possible. Mounted plugins receive a façade without framework internals, yet its allowed services affect the live runtime. Dynamic tool schemas and annotations cross the realm through iterative JSON cloning and schema normalization, so valid deep declarations are memory-bounded rather than call-stack-bounded; records with JSON-invisible keys and subclassed or decorated schema arrays reject before normalization. Treat this toolset like bash access; see the [design and trust stance](../../../.agents/notes/implemented/feature/2026-07-08-self-referential-cordis-toolset.md).

## Config

None. The vm evaluation bound (`vmTimeoutMs`), the host-half settle bound (`settleTimeoutMs`) and the browser acknowledgement window (`ackTimeoutMs`) belong to the runner service that owns the sandbox and the broadcast — see [`@freddie/freddie-cordis-host-runner`](../cordis-host-runner/README.md#config).

## Where the inspect data comes from

`src/api-catalog.js` is hand-maintained data describing Services and Events (signatures, JSDoc-style descriptions, dispatch modes); `src/providers.js` serves it through the `Service` and `Event` providers, `Builtin` serves the sandbox symbols the runner declares, and `Tool` returns the schemas visible to the asking Agent, and `Config` (served by the runner) lists the mounted Loader entries with their phase and the recent rejected patch-layer reloads. Update the catalog with the code it describes. A live service the catalog does not describe is not listed.

## Rendering

Every tool renders a `generic` card (`read` / `execute` / `delete`); `cordis_define` carries the submitted halves as `rawInput` and titles the card with the name and purpose. Presenters are pure functions of the args, and results keep the default text rendering. A Web client registers its own rows (`@freddie/freddie-client-ui-cordis`) and reads the Plugin and Package ids from the result metadata; the generic card is what a surface without that registration falls back to.

## Export shape

Namespace plugin: named exports `name` / `inject` / `apply`, no default export ([docs/postmortem/0001](../../../docs/postmortem/0001-acp-default-export-drops-inject.md)). It injects `tools` and `dynamicCordisRunner`.

## Model Experience

### Tool schemas

#### What the model sees

The conversation model sees the generated [`cordis_inspect_list`, `cordis_inspect_query`, `cordis_inspect_self`, `cordis_define`, `cordis_run`, `cordis_stop`, and `cordis_undefine` schemas](../../../docs/tool-catalog.md#freddie-tool-cordis) whenever this plugin is visible.

#### Token effect

Fixed schema cost on every request in that tool view.

#### KV Cache effect

Prefix-stable while this tool view is unchanged. Scoping or plugin lifecycle changes that hide these definitions may invalidate reuse from the first changed schema token.

### Tool-call history and results

#### What the model sees

Inspect results are pretty-printed JSON. `cordis_inspect_self` rows carry the id, name, run state, `currentPackageId` / `nextPackageId` and the active run; one Package adds its source, per-half status, provided and awaited services, registered host methods and the last error. The `Service` and `Event` directories list every catalogued key with its signatures; an exact `service` / `event` returns the structured contract. Define answers that the Package is defined and NOT running yet with the ids to run. A successful run reports whether the Host half applied (and what it provides) or is waiting for services; a failed Host half is a tool error with the user-code frames, the pointer state and the rollback call. Stop and undefine acknowledge in one line. Every refusal is a tool error carrying the runner's teaching text. The submitted program remains in assistant tool-call history.

#### Token effect

Inspect output and submitted package code are data-dependent and resent until compaction; lifecycle acknowledgements are small. The unfiltered `Service` directory and `Tool.listTools` are large (tens of thousands of characters), so ask for one exact key where possible.

#### KV Cache effect

Append-only; newly visible content follows the reusable request prefix and does not invalidate existing KV-cache entries.

### Later requests after cordis_run

#### What the model sees

A running package may register tools, prompt contributions, or listeners that change later requests for the scopes it targets, from the next model reply of the same turn; `cordis_stop` and `cordis_undefine` remove those contributions after quiescence.

#### Token effect

Indirect token impact equals the running package's contributions and lasts only for its process-local lifetime.

#### KV Cache effect

Running or stopping a prompt or tool contribution changes later request prefixes and may invalidate reuse from the first changed contribution; an unchanged running set remains prefix-stable.

## Known Limitations and Deferred Work

- **The sandbox is containment for honest code, not a security boundary** — host-realm helpers on the sandbox global are reachable, so package code can reach Node; load this plugin as deliberately as you would grant a bash tool (see § Trust stance).
- **The `ctx` façade exposes no `effect()`** — package code cannot register a bespoke disposer; `on`/`provide`/`tools.register` are the supported cleanup paths.
- **The vm and acknowledgement bounds belong to the runner** — see its [Known Limitations](../cordis-host-runner/README.md#known-limitations-and-deferred-work); an async host-half body escapes `vmTimeoutMs` but not `settleTimeoutMs` while it is still starting.
